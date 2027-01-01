const userRepository = require("../repositories/userRepository")
const chatRepository = require("../repositories/chatRepository")
const directConversationRepository = require("../repositories/directConversationRepository")
const blockRepository = require("../repositories/blockRepository")
const { HttpError } = require("./authService")
const { validateEncryptedMessage } = require("./encryptedMessageValidation")
const { voiceMessageService } = require("./voiceMessageService")
const { toDirectMessageObject } = require("./messageViewService")
const { validateReactionEmoji } = require("./messageFeatureValidation")
const mongoose = require("mongoose")

const toId = (value) => value?.toString() || null

class ChatService {
  async getConversation(myId, peerId) {
    let conversation = await directConversationRepository.findByUsers(myId, peerId)
    const history = await chatRepository.findConversation(myId, peerId)

    if (!conversation && history.length) {
      conversation = await directConversationRepository.createAccepted(myId, peerId)
    }

    if (!conversation) return { messages: [], conversation: null }

    const metadata = {
      _id: conversation._id.toString(),
      status: conversation.status,
      requester: toId(conversation.requester),
      recipient: toId(conversation.recipient),
    }

    if (conversation.status === "pending") {
      const initialMessage = conversation.initialMessage
        ? await chatRepository.findById(conversation.initialMessage)
        : null
      return {
        messages: initialMessage ? [toDirectMessageObject(initialMessage)] : [],
        conversation: metadata,
      }
    }

    return {
      messages: conversation.status === "accepted"
        ? history.map(toDirectMessageObject)
        : [],
      conversation: metadata,
    }
  }

  async getChats(userId) {
    const acceptedConversationIds =
      await directConversationRepository.findAcceptedIds(userId)
    return (await chatRepository.findChats(userId, acceptedConversationIds))
      .map(toDirectMessageObject)
  }

  getRequests(userId) {
    return directConversationRepository.findRequestsForUser(userId)
  }

  search(text) {
    return userRepository.searchByName(text)
  }

  async deleteConversation(myId, peerId) {
    if (!peerId || !myId) throw new HttpError(400, "Missing chat id or user id")
    const conversation = await directConversationRepository.findByUsers(myId, peerId)
    if (conversation?.status === "pending") {
      throw new HttpError(409, "Resolve the message request before deleting this conversation")
    }
    const voiceUrls = await chatRepository.findVoiceUrlsForConversation(myId, peerId)
    const result = await chatRepository.deleteConversation(myId, peerId)
    await Promise.all(
      voiceUrls.map((audioUrl) => voiceMessageService.deleteAudioIfUnreferenced(audioUrl))
    )
    return result
  }

  async canSend(from, to) {
    if (!to || from.toString() === to.toString()) {
      throw new HttpError(400, "Invalid recipient")
    }
    const [sender, recipient] = await Promise.all([
      userRepository.findById(from),
      userRepository.findById(to),
    ])
    if (!sender?.encryptionDevices?.length) {
      throw new HttpError(409, "Your device must enable encrypted messaging before you can send")
    }
    if (!recipient || !recipient.isVerified) throw new HttpError(404, "Recipient not found")
    if (!recipient.encryptionDevices?.length) {
      throw new HttpError(409, "Recipient must open the app to enable encrypted messaging")
    }
    const blocks = await Promise.all([
      blockRepository.findByUsers(to, from),
      blockRepository.findByUsers(from, to),
    ])
    return blocks.every((block) => !block)
  }

  async validateMessageRecipients(from, to, data) {
    const [sender, recipient] = await Promise.all([
      userRepository.findById(from),
      userRepository.findById(to),
    ])
    if (!sender || !recipient) throw new HttpError(404, "Recipient not found")
    validateEncryptedMessage(data, [sender, recipient])
  }

  async sendMessage(data) {
    const { from, to } = data
    if (!(await this.canSend(from, to))) {
      throw new HttpError(403, "This user has blocked you")
    }

    let conversation = await directConversationRepository.findByUsers(from, to)
    if (!conversation) {
      const hasExistingHistory = await chatRepository.hasConversation(from, to)
      conversation = hasExistingHistory
        ? await directConversationRepository.createAccepted(from, to)
        : await directConversationRepository.createPending(from, to)
    }

    if (conversation.status === "rejected") {
      throw new HttpError(403, "This message request was declined")
    }
    if (conversation.status === "pending") {
      if (conversation.requester.toString() !== from.toString()) {
        throw new HttpError(403, "You cannot message until the request is accepted")
      }
      if (conversation.initialMessage) {
        throw new HttpError(409, "Your message request is still pending")
      }
    }

    const type = data.type || "text"
    if (type !== "text" && type !== "voice") {
      throw new HttpError(400, "Unsupported message type")
    }
    if (type === "voice" && !data.voiceUploadId) {
      throw new HttpError(400, "Voice upload is required")
    }

    let voiceUpload = null
    if (type === "voice") {
      voiceUpload = await voiceMessageService.findPending(data.voiceUploadId, from)
    }
    const messageData = {
      from,
      to,
      conversationId: conversation._id,
      ciphertext: data.ciphertext,
      iv: data.iv,
      type,
      audioUrl: voiceUpload?.audioUrl || null,
      durationSeconds: voiceUpload?.durationSeconds ?? null,
      replyToMessageId: data.replyToMessageId || null,
      encryptedKeys: data.encryptedKeys,
      attachment: type === "text" ? data.attachment || "" : "",
      attachmentIv: data.attachmentIv || "",
      read: false,
    }
    const [sender, recipient] = await Promise.all([
      userRepository.findById(from),
      userRepository.findById(to),
    ])
    if (!sender || !recipient) throw new HttpError(404, "Recipient not found")
    validateEncryptedMessage(messageData, [sender, recipient])
    if (messageData.replyToMessageId) {
      if (!mongoose.isValidObjectId(messageData.replyToMessageId)) {
        throw new HttpError(400, "Invalid reply target")
      }
      const parent = await chatRepository.findReplyTarget(
        messageData.replyToMessageId,
        from,
        to,
      )
      if (!parent) throw new HttpError(404, "Reply target not found in this conversation")
    }

    let claimedVoiceUpload = null
    if (type === "voice") {
      claimedVoiceUpload = await voiceMessageService.claim(data.voiceUploadId, from)
      if (
        claimedVoiceUpload.audioUrl !== messageData.audioUrl ||
        claimedVoiceUpload.durationSeconds !== messageData.durationSeconds
      ) {
        await voiceMessageService.release(data.voiceUploadId, from)
        throw new HttpError(409, "Voice upload changed before the message was sent")
      }
    }

    let message
    try {
      message = await chatRepository.create(messageData)
      if (conversation.status === "pending") {
        const claimed = await directConversationRepository.claimInitialMessage(
          conversation._id,
          from,
          message._id,
        )
        if (!claimed) {
          await chatRepository.deleteById(message._id)
          throw new HttpError(409, "A message request is already in progress")
        }
      }
    } catch (error) {
      if (claimedVoiceUpload) {
        await voiceMessageService.release(data.voiceUploadId, from)
      }
      throw error
    }

    if (claimedVoiceUpload) {
      try {
        await voiceMessageService.complete(data.voiceUploadId)
      } catch (error) {
        console.error("Message was saved but its voice upload reservation could not be cleared:", error)
      }
    }

    if (conversation.status === "pending") {
      return {
        kind: "request",
        requestId: conversation._id.toString(),
        requester: from.toString(),
        recipient: to.toString(),
        message: toDirectMessageObject(message),
      }
    }

    return { kind: "message", message: toDirectMessageObject(message) }
  }

  async resolveMessageRequest(requestId, userId, status) {
    if (status !== "accepted" && status !== "rejected") {
      throw new HttpError(400, "Invalid message request action")
    }

    const request = await directConversationRepository.findById(requestId)
    if (!request || request.status !== "pending") {
      throw new HttpError(409, "This message request is no longer pending")
    }
    if (request.recipient.toString() !== userId.toString()) {
      throw new HttpError(403, "Only the recipient can resolve this message request")
    }
    if (status === "accepted") {
      const blocks = await Promise.all([
        blockRepository.findByUsers(userId, request.requester),
        blockRepository.findByUsers(request.requester, userId),
      ])
      if (blocks.some(Boolean)) {
        throw new HttpError(403, "Unblock this user before accepting the request")
      }
    }

    const resolved = await directConversationRepository.resolveRequest(
      requestId,
      userId,
      status,
    )
    if (!resolved) throw new HttpError(409, "This message request is no longer pending")
    if (status === "rejected" && request.initialMessage) {
      const deleted = await chatRepository.deleteById(request.initialMessage)
      if (deleted?.audioUrl) {
        await voiceMessageService.deleteAudioIfUnreferenced(deleted.audioUrl)
      }
    }

    return {
      requestId: resolved._id.toString(),
      requester: resolved.requester.toString(),
      recipient: resolved.recipient.toString(),
      status: resolved.status,
    }
  }

  async deleteMessage(id, userId) {
    const message = await chatRepository.findById(id)
    if (message?.conversationId) {
      const conversation = await directConversationRepository.findById(message.conversationId)
      if (conversation && conversation.status !== "accepted") {
        throw new HttpError(409, "Messages cannot be changed before a request is accepted")
      }
    }
    const deleted = await chatRepository.deleteOwnedMessage(id, userId)
    if (!deleted) throw new HttpError(404, "Message not found")
    if (deleted.audioUrl) {
      await voiceMessageService.deleteAudioIfUnreferenced(deleted.audioUrl)
    }
    return deleted
  }

  async editMessage(id, userId, data) {
    const existing = await chatRepository.findById(id)
    if (!existing || existing.from.toString() !== userId.toString()) {
      throw new HttpError(404, "Message not found")
    }
    if (existing.type === "voice") {
      throw new HttpError(409, "Voice messages cannot be edited")
    }
    if (existing.conversationId) {
      const conversation = await directConversationRepository.findById(existing.conversationId)
      if (conversation && conversation.status !== "accepted") {
        throw new HttpError(409, "Messages cannot be changed before a request is accepted")
      }
    }
    const sender = await userRepository.findById(userId)
    const recipient = await userRepository.findById(existing.to)
    if (!sender || !recipient) throw new HttpError(404, "Message not found")
    const existingKeyEnvelopes = existing.encryptedKeys.map(({ userId: recipientId, deviceId, encryptedKey }) => ({
      userId: recipientId.toString(),
      deviceId,
      encryptedKey,
    }))
    validateEncryptedMessage(
      {
        ...data,
        encryptedKeys: existingKeyEnvelopes,
        attachment: existing.attachment,
        attachmentIv: existing.attachmentIv,
      },
      [sender, recipient],
      existingKeyEnvelopes.map(({ userId, deviceId }) => ({
        userId,
        deviceId,
      })),
    )
    const message = await chatRepository.updateById(id, userId, {
      ciphertext: data.ciphertext,
      iv: data.iv,
    })
    if (!message) throw new HttpError(404, "Message not found")
    return toDirectMessageObject(message)
  }

  async toggleReaction(messageId, userId, emoji) {
    validateReactionEmoji(emoji)
    if (!mongoose.isValidObjectId(messageId)) throw new HttpError(400, "Invalid message id")
    const message = await chatRepository.findById(messageId)
    if (!message) throw new HttpError(404, "Message not found")
    const from = message.from.toString()
    const to = message.to.toString()
    if (userId.toString() !== from && userId.toString() !== to) {
      throw new HttpError(404, "Message not found")
    }
    const conversation = await directConversationRepository.findByUsers(from, to)
    if (conversation && conversation.status !== "accepted") {
      throw new HttpError(409, "Reactions are unavailable until the request is accepted")
    }
    const updated = await chatRepository.toggleReaction(
      messageId,
      from,
      to,
      userId,
      emoji,
    )
    if (!updated) throw new HttpError(404, "Message not found")
    return {
      messageId: updated._id.toString(),
      reactions: updated.reactions || [],
      from,
      to,
    }
  }

  async getReactionUpdate(messageId, userId) {
    if (!mongoose.isValidObjectId(messageId)) throw new HttpError(400, "Invalid message id")
    const message = await chatRepository.findById(messageId)
    if (!message) throw new HttpError(404, "Message not found")
    const from = message.from.toString()
    const to = message.to.toString()
    if (userId.toString() !== from && userId.toString() !== to) {
      throw new HttpError(404, "Message not found")
    }
    const conversation = await directConversationRepository.findByUsers(from, to)
    if (conversation && conversation.status !== "accepted") {
      throw new HttpError(409, "Reactions are unavailable until the request is accepted")
    }
    return {
      messageId: message._id.toString(),
      reactions: message.reactions || [],
      from,
      to,
    }
  }

  async markRead(messageIds, userId) {
    if (!Array.isArray(messageIds)) throw new HttpError(400, "Invalid message IDs")
    const acceptedConversationIds =
      await directConversationRepository.findAcceptedIds(userId)
    return chatRepository.markRead(messageIds, userId, acceptedConversationIds)
  }
}

module.exports = new ChatService()

const userRepository = require("../repositories/userRepository")
const chatRepository = require("../repositories/chatRepository")
const directConversationRepository = require("../repositories/directConversationRepository")
const blockRepository = require("../repositories/blockRepository")
const { HttpError } = require("./authService")
const { validateEncryptedMessage } = require("./encryptedMessageValidation")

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
      return { messages: initialMessage ? [initialMessage] : [], conversation: metadata }
    }

    return {
      messages: conversation.status === "accepted" ? history : [],
      conversation: metadata,
    }
  }

  async getChats(userId) {
    const acceptedConversationIds =
      await directConversationRepository.findAcceptedIds(userId)
    return chatRepository.findChats(userId, acceptedConversationIds)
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
    return chatRepository.deleteConversation(myId, peerId)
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
    await this.validateMessageRecipients(from, to, data)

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

      const message = await chatRepository.create({
        from,
        to,
        conversationId: conversation._id,
        ciphertext: data.ciphertext,
        iv: data.iv,
        encryptedKeys: data.encryptedKeys,
        attachment: data.attachment || "",
        attachmentIv: data.attachmentIv || "",
        read: false,
      })
      const claimed = await directConversationRepository.claimInitialMessage(
        conversation._id,
        from,
        message._id,
      )
      if (!claimed) {
        await chatRepository.deleteById(message._id)
        throw new HttpError(409, "A message request is already in progress")
      }

      return {
        kind: "request",
        requestId: conversation._id.toString(),
        requester: from.toString(),
        recipient: to.toString(),
        message,
      }
    }

    const message = await chatRepository.create({
      from,
      to,
      conversationId: conversation._id,
      ciphertext: data.ciphertext,
      iv: data.iv,
      encryptedKeys: data.encryptedKeys,
      attachment: data.attachment || "",
      attachmentIv: data.attachmentIv || "",
      read: false,
    })
    return { kind: "message", message }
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
      await chatRepository.deleteById(request.initialMessage)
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
    return deleted
  }

  async editMessage(id, userId, data) {
    const existing = await chatRepository.findById(id)
    if (!existing || existing.from.toString() !== userId.toString()) {
      throw new HttpError(404, "Message not found")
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
    validateEncryptedMessage(
      {
        ...data,
        encryptedKeys: existing.encryptedKeys,
        attachment: existing.attachment,
        attachmentIv: existing.attachmentIv,
      },
      [sender, recipient],
      existing.encryptedKeys.map(({ userId: recipientId, deviceId }) => ({
        userId: recipientId.toString(),
        deviceId,
      })),
    )
    const message = await chatRepository.updateById(id, userId, {
      ciphertext: data.ciphertext,
      iv: data.iv,
    })
    if (!message) throw new HttpError(404, "Message not found")
    return message
  }

  async markRead(messageIds, userId) {
    if (!Array.isArray(messageIds)) throw new HttpError(400, "Invalid message IDs")
    const acceptedConversationIds =
      await directConversationRepository.findAcceptedIds(userId)
    return chatRepository.markRead(messageIds, userId, acceptedConversationIds)
  }
}

module.exports = new ChatService()

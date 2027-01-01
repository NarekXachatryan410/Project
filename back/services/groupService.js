const groupRepository = require("../repositories/groupRepository")
const userRepository = require("../repositories/userRepository")
const { HttpError } = require("./authService")
const { validateEncryptedMessage } = require("./encryptedMessageValidation")
const { voiceMessageService } = require("./voiceMessageService")
const { toGroupMessageObject } = require("./messageViewService")
const { validateReactionEmoji } = require("./messageFeatureValidation")
const mongoose = require("mongoose")

class GroupService {
  getGroups(userId) {
    return groupRepository.findForUser(userId)
  }

  async create(name, members, userId) {
    if (!name) throw new HttpError(400, "Group name is required")
    if (!Array.isArray(members)) throw new HttpError(400, "Group members must be a list")
    const admin = await userRepository.findById(userId)
    if (!admin) throw new HttpError(404, "User not found")
    const memberIds = [...new Set(members.map((memberId) => memberId.toString()))]
      .filter((memberId) => memberId !== userId.toString())
    return groupRepository.create({
      name,
      admin: admin._id,
      members: [admin._id, ...memberIds],
    })
  }

  async isMember(groupId, userId) {
    return Boolean(await groupRepository.findMembership(groupId, userId))
  }

  async getById(id, userId) {
    const group = await groupRepository.findById(id)
    if (!group || !group.members.some((member) => member._id.toString() === userId.toString())) {
      throw new HttpError(404, "Group not found")
    }
    return group
  }

  async getMessages(id, userId) {
    if (!(await this.isMember(id, userId))) throw new HttpError(404, "Group not found")
    return (await groupRepository.findMessages(id)).map(toGroupMessageObject)
  }

  async exit(groupId, userId) {
    if (!(await this.isMember(groupId, userId))) throw new HttpError(404, "Group not found")
    const group = await groupRepository.removeMember(groupId, userId)
    if (!group) throw new HttpError(404, "Group not found")

    if (group.admin && group.admin.toString() === userId.toString()) {
      group.admin = undefined
      await group.save()
    }

    if (group.members.length === 0 && !group.admin) {
      const voiceUrls = await groupRepository.findVoiceUrlsByGroup(groupId)
      await groupRepository.deleteById(groupId)
      await groupRepository.deleteMessagesByGroup(groupId)
      await Promise.all(
        voiceUrls.map((audioUrl) => voiceMessageService.deleteAudioIfUnreferenced(audioUrl))
      )
      return { deleted: true }
    }
    return { group }
  }

  async sendMessage(userId, data) {
    const group = await groupRepository.findById(data.groupId)
    if (!group || !group.members.some((member) => member._id.toString() === userId.toString())) {
      throw new HttpError(403, "You are not a member of this group")
    }
    const type = data.type || "text"
    if (type !== "text" && type !== "voice") {
      throw new HttpError(400, "Unsupported message type")
    }
    if (type === "voice" && !data.voiceUploadId) {
      throw new HttpError(400, "Voice upload is required")
    }
    const voiceUpload = type === "voice"
      ? await voiceMessageService.findPending(data.voiceUploadId, userId)
      : null
    const messageData = {
      sender: userId,
      groupId: data.groupId,
      ciphertext: data.ciphertext,
      iv: data.iv,
      type,
      audioUrl: voiceUpload?.audioUrl || null,
      durationSeconds: voiceUpload?.durationSeconds ?? null,
      replyToMessageId: data.replyToMessageId || null,
      encryptedKeys: data.encryptedKeys,
      attachment: type === "text" ? data.attachment || "" : "",
      attachmentIv: data.attachmentIv || "",
    }
    validateEncryptedMessage(messageData, group.members)
    if (messageData.replyToMessageId) {
      if (!mongoose.isValidObjectId(messageData.replyToMessageId)) {
        throw new HttpError(400, "Invalid reply target")
      }
      if (!await groupRepository.findReplyTarget(messageData.replyToMessageId, data.groupId)) {
        throw new HttpError(404, "Reply target not found in this group")
      }
    }

    let claimedVoiceUpload = null
    if (type === "voice") {
      claimedVoiceUpload = await voiceMessageService.claim(data.voiceUploadId, userId)
      if (
        claimedVoiceUpload.audioUrl !== messageData.audioUrl ||
        claimedVoiceUpload.durationSeconds !== messageData.durationSeconds
      ) {
        await voiceMessageService.release(data.voiceUploadId, userId)
        throw new HttpError(409, "Voice upload changed before the message was sent")
      }
    }

    let message
    try {
      message = await groupRepository.createMessage(messageData)
    } catch (error) {
      if (claimedVoiceUpload) {
        await voiceMessageService.release(data.voiceUploadId, userId)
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
    return toGroupMessageObject(message)
  }

  async deleteMessage(id, groupId, userId) {
    if (!(await this.isMember(groupId, userId))) {
      throw new HttpError(403, "You are not a member of this group")
    }
    const message = await groupRepository.deleteMessage(id, groupId, userId)
    if (!message) throw new HttpError(404, "Message not found")
    if (message.audioUrl) {
      await voiceMessageService.deleteAudioIfUnreferenced(message.audioUrl)
    }
    return message
  }

  async editMessage(id, groupId, userId, data) {
    const group = await groupRepository.findById(groupId)
    if (!group || !group.members.some((member) => member._id.toString() === userId.toString())) {
      throw new HttpError(403, "You are not a member of this group")
    }
    const existing = await groupRepository.findMessageById(id, groupId, userId)
    if (!existing) throw new HttpError(404, "Message not found")
    if (existing.type === "voice") {
      throw new HttpError(409, "Voice messages cannot be edited")
    }
    const existingKeyEnvelopes = existing.encryptedKeys.map(({ userId, deviceId, encryptedKey }) => ({
      userId: userId.toString(),
      deviceId,
      encryptedKey,
    }))
    validateEncryptedMessage(
      {
        ...data,
        type: existing.type,
        audioUrl: existing.audioUrl,
        durationSeconds: existing.durationSeconds,
        encryptedKeys: existingKeyEnvelopes,
        attachment: existing.attachment,
        attachmentIv: existing.attachmentIv,
      },
      group.members,
      existingKeyEnvelopes.map(({ userId, deviceId }) => ({
        userId,
        deviceId,
      }))
    )
    const message = await groupRepository.editMessage(id, groupId, userId, {
      ciphertext: data.ciphertext,
      iv: data.iv,
    })
    if (!message) throw new HttpError(404, "Message not found")
    return toGroupMessageObject(message)
  }

  async toggleReaction(messageId, groupId, userId, emoji) {
    validateReactionEmoji(emoji)
    if (
      !mongoose.isValidObjectId(messageId) ||
      !mongoose.isValidObjectId(groupId)
    ) {
      throw new HttpError(400, "Invalid group or message id")
    }
    if (!(await this.isMember(groupId, userId))) {
      throw new HttpError(404, "Group not found")
    }
    const updated = await groupRepository.toggleReaction(messageId, groupId, userId, emoji)
    if (!updated) throw new HttpError(404, "Message not found")
    return {
      messageId: updated._id.toString(),
      groupId: groupId.toString(),
      reactions: updated.reactions || [],
    }
  }

  async getReactionUpdate(messageId, groupId, userId) {
    if (
      !mongoose.isValidObjectId(messageId) ||
      !mongoose.isValidObjectId(groupId)
    ) {
      throw new HttpError(400, "Invalid group or message id")
    }
    if (!(await this.isMember(groupId, userId))) {
      throw new HttpError(404, "Group not found")
    }
    const message = await groupRepository.findReplyTarget(messageId, groupId)
    if (!message) throw new HttpError(404, "Message not found")
    return {
      messageId: message._id.toString(),
      groupId: groupId.toString(),
      reactions: message.reactions || [],
    }
  }
}

module.exports = new GroupService()

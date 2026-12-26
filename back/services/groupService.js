const groupRepository = require("../repositories/groupRepository")
const userRepository = require("../repositories/userRepository")
const { HttpError } = require("./authService")
const { validateEncryptedMessage } = require("./encryptedMessageValidation")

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
    return groupRepository.findMessages(id)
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
      await groupRepository.deleteById(groupId)
      await groupRepository.deleteMessagesByGroup(groupId)
      return { deleted: true }
    }
    return { group }
  }

  async sendMessage(userId, data) {
    const group = await groupRepository.findById(data.groupId)
    if (!group || !group.members.some((member) => member._id.toString() === userId.toString())) {
      throw new HttpError(403, "You are not a member of this group")
    }
    validateEncryptedMessage(data, group.members)
    return groupRepository.createMessage({
      sender: userId,
      groupId: data.groupId,
      ciphertext: data.ciphertext,
      iv: data.iv,
      encryptedKeys: data.encryptedKeys,
      attachment: data.attachment || "",
      attachmentIv: data.attachmentIv || "",
    })
  }

  async deleteMessage(id, groupId, userId) {
    if (!(await this.isMember(groupId, userId))) {
      throw new HttpError(403, "You are not a member of this group")
    }
    const message = await groupRepository.deleteMessage(id, groupId, userId)
    if (!message) throw new HttpError(404, "Message not found")
    return message
  }

  async editMessage(id, groupId, userId, data) {
    const group = await groupRepository.findById(groupId)
    if (!group || !group.members.some((member) => member._id.toString() === userId.toString())) {
      throw new HttpError(403, "You are not a member of this group")
    }
    const existing = await groupRepository.findMessageById(id, groupId, userId)
    if (!existing) throw new HttpError(404, "Message not found")
    validateEncryptedMessage(
      { ...data, encryptedKeys: existing.encryptedKeys, attachment: existing.attachment, attachmentIv: existing.attachmentIv },
      group.members,
      existing.encryptedKeys.map(({ userId, deviceId }) => ({
        userId: userId.toString(),
        deviceId,
      }))
    )
    const message = await groupRepository.editMessage(id, groupId, userId, {
      ciphertext: data.ciphertext,
      iv: data.iv,
    })
    if (!message) throw new HttpError(404, "Message not found")
    return message
  }
}

module.exports = new GroupService()

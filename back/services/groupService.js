const groupRepository = require("../repositories/groupRepository")
const userRepository = require("../repositories/userRepository")
const { HttpError } = require("./authService")

class GroupService {
  getGroups(userId) {
    return groupRepository.findForUser(userId)
  }

  async create(name, members, userId) {
    if (!name) throw new HttpError(400, "Group name is required")
    const admin = await userRepository.findById(userId)
    if (!admin) throw new HttpError(404, "User not found")
    return groupRepository.create({ name, admin: admin._id, members: [admin._id, ...(members || [])] })
  }

  getById(id) {
    return groupRepository.findById(id)
  }

  getMessages(id) {
    return groupRepository.findMessages(id)
  }

  async exit(groupId, userId) {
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

  sendMessage(data) {
    return groupRepository.createMessage({
      sender: data.sender._id,
      groupId: data.groupId,
      text: data.text,
      attachment: data.attachment || "",
    })
  }

  deleteMessage(id) {
    return groupRepository.deleteMessage(id)
  }

  async editMessage(id, text) {
    const message = await groupRepository.findMessageById(id)
    if (!message) throw new HttpError(404, "Message not found")
    message.text = text
    await groupRepository.saveMessage(message)
    return message
  }
}

module.exports = new GroupService()

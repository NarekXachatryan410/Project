const { Group, GroupMessage } = require("../schemas/schema")

class GroupRepository {
  findForUser(userId) {
    return Group.find({ members: userId }).populate("members", "name surname picture")
  }

  findById(id) {
    return Group.findById(id)
  }

  create(data) {
    return Group.create(data)
  }

  removeMember(groupId, userId) {
    return Group.findOneAndUpdate(
      { _id: groupId },
      { $pull: { members: userId } },
      { new: true }
    )
  }

  deleteById(id) {
    return Group.findByIdAndDelete(id)
  }

  findMessages(groupId) {
    return GroupMessage.find({ groupId }).populate("sender", "name surname login picture")
  }

  createMessage(data) {
    return GroupMessage.create(data)
  }

  deleteMessage(id) {
    return GroupMessage.findByIdAndDelete(id)
  }

  deleteMessagesByGroup(groupId) {
    return GroupMessage.deleteMany({ groupId })
  }

  findMessageById(id) {
    return GroupMessage.findById(id)
  }

  saveMessage(message) {
    return message.save()
  }
}

module.exports = new GroupRepository()

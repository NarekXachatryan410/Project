const { Group, GroupMessage } = require("../schemas/schema")

class GroupRepository {
  findForUser(userId) {
    return Group.find({ members: userId }).populate("members", "name surname picture")
  }

  findById(id) {
    return Group.findById(id).populate(
      "members",
      "name surname login picture encryptionDevices"
    )
  }

  findMembership(groupId, userId) {
    return Group.exists({ _id: groupId, members: userId })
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
    return GroupMessage.find({ groupId })
      .populate("sender", "name surname login picture")
  }

  createMessage(data) {
    return GroupMessage.create(data).then((message) =>
      message.populate("sender", "name surname login picture")
    )
  }

  deleteMessage(id, groupId, senderId) {
    return GroupMessage.findOneAndDelete({ _id: id, groupId, sender: senderId })
  }

  deleteMessagesByGroup(groupId) {
    return GroupMessage.deleteMany({ groupId })
  }

  findMessageById(id, groupId, senderId) {
    return GroupMessage.findOne({ _id: id, groupId, sender: senderId })
  }

  editMessage(id, groupId, senderId, update) {
    return GroupMessage.findOneAndUpdate(
      { _id: id, groupId, sender: senderId },
      update,
      { new: true }
    ).populate("sender", "name surname login picture")
  }
}

module.exports = new GroupRepository()

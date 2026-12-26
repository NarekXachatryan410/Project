const { Group, GroupMessage } = require("../schemas/schema")

const replyPreviewPopulate = {
  path: "replyToMessageId",
  select: "sender type durationSeconds",
  populate: { path: "sender", select: "name surname" },
}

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
      .populate(replyPreviewPopulate)
  }

  createMessage(data) {
    return GroupMessage.create(data).then((message) =>
      message.populate([
        { path: "sender", select: "name surname login picture" },
        replyPreviewPopulate,
      ])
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

  findReplyTarget(id, groupId) {
    return GroupMessage.findOne({ _id: id, groupId })
  }

  findMessageByAudioUrl(audioUrl) {
    return GroupMessage.findOne({ audioUrl }).select("groupId")
  }

  findVoiceUrlsByGroup(groupId) {
    return GroupMessage.distinct("audioUrl", { groupId, audioUrl: { $ne: null } })
  }

  async toggleReaction(id, groupId, userId, emoji) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const removed = await GroupMessage.findOneAndUpdate(
        {
          _id: id,
          groupId,
          reactions: { $elemMatch: { userId, emoji } },
        },
        { $pull: { reactions: { userId, emoji } } },
        { new: true },
      ).populate([
        { path: "sender", select: "name surname login picture" },
        replyPreviewPopulate,
      ])
      if (removed) return removed

      const added = await GroupMessage.findOneAndUpdate(
        {
          _id: id,
          groupId,
          reactions: { $not: { $elemMatch: { userId, emoji } } },
        },
        { $push: { reactions: { userId, emoji, createdAt: new Date() } } },
        { new: true },
      ).populate([
        { path: "sender", select: "name surname login picture" },
        replyPreviewPopulate,
      ])
      if (added) return added
    }
    return null
  }

  editMessage(id, groupId, senderId, update) {
    return GroupMessage.findOneAndUpdate(
      { _id: id, groupId, sender: senderId },
      update,
      { new: true }
    ).populate("sender", "name surname login picture")
      .populate(replyPreviewPopulate)
  }
}

module.exports = new GroupRepository()

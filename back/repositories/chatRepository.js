const mongoose = require("mongoose")
const { Message } = require("../schemas/schema")

const replyPreviewPopulate = {
  path: "replyToMessageId",
  select: "from type durationSeconds",
  populate: { path: "from", select: "name surname" },
}

class ChatRepository {
  findConversation(myId, peerId) {
    return Message.find({
      $or: [{ from: myId, to: peerId }, { from: peerId, to: myId }],
    })
      .populate(replyPreviewPopulate)
      .sort({ createdAt: 1, _id: 1 })
  }

  async findChats(userId, acceptedConversationIds = []) {
    const userObjectId = new mongoose.Types.ObjectId(userId)
    const chats = await Message.aggregate([
      {
        $match: {
          $and: [
            { $or: [{ from: userObjectId }, { to: userObjectId }] },
            {
              $or: [
                { conversationId: { $exists: false } },
                { conversationId: { $in: acceptedConversationIds } },
              ],
            },
          ],
        },
      },
      { $sort: { createdAt: -1, _id: -1 } },
      {
        $group: {
          _id: {
            participants: {
              $cond: {
                if: { $gt: ["$from", "$to"] },
                then: ["$from", "$to"],
                else: ["$to", "$from"],
              },
            },
          },
          lastMessage: { $first: "$$ROOT" },
        },
      },
      { $replaceWith: "$lastMessage" },
    ])

    await Message.populate(chats, [
      { path: "from", select: "name surname login picture" },
      { path: "to", select: "name surname login picture" },
      replyPreviewPopulate,
    ])
    return chats
  }

  hasConversation(firstId, secondId) {
    return Message.exists({
      $or: [
        { from: firstId, to: secondId },
        { from: secondId, to: firstId },
      ],
    })
  }

  create(data) {
    return Message.create(data).then((message) => message.populate(replyPreviewPopulate))
  }

  findById(id) {
    return Message.findById(id).populate(replyPreviewPopulate)
  }

  findReplyTarget(id, firstId, secondId) {
    return Message.findOne({
      _id: id,
      $or: [
        { from: firstId, to: secondId },
        { from: secondId, to: firstId },
      ],
    })
  }

  findByAudioUrl(audioUrl) {
    return Message.findOne({ audioUrl }).select("from to")
  }

  findVoiceUrlsForConversation(firstId, secondId) {
    return Message.distinct("audioUrl", {
      audioUrl: { $ne: null },
      $or: [
        { from: firstId, to: secondId },
        { from: secondId, to: firstId },
      ],
    })
  }

  async toggleReaction(id, firstId, secondId, userId, emoji) {
    const conversation = {
      $or: [
        { from: firstId, to: secondId },
        { from: secondId, to: firstId },
      ],
    }
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const removed = await Message.findOneAndUpdate(
        {
          _id: id,
          ...conversation,
          reactions: { $elemMatch: { userId, emoji } },
        },
        { $pull: { reactions: { userId, emoji } } },
        { new: true },
      ).populate(replyPreviewPopulate)
      if (removed) return removed

      const added = await Message.findOneAndUpdate(
        {
          _id: id,
          ...conversation,
          reactions: { $not: { $elemMatch: { userId, emoji } } },
        },
        { $push: { reactions: { userId, emoji, createdAt: new Date() } } },
        { new: true },
      ).populate(replyPreviewPopulate)
      if (added) return added
    }
    return null
  }

  deleteById(id) {
    return Message.findByIdAndDelete(id)
  }

  updateById(id, from, update) {
    return Message.findOneAndUpdate({ _id: id, from }, update, { new: true })
      .populate(replyPreviewPopulate)
  }

  async deleteOwnedMessage(id, from) {
    return Message.findOneAndDelete({ _id: id, from })
  }

  async markRead(messageIds, recipientId, acceptedConversationIds = []) {
    const visibleConversation = {
      $or: [
        { conversationId: { $exists: false } },
        { conversationId: { $in: acceptedConversationIds } },
      ],
    }
    const messages = await Message.find({
      _id: { $in: messageIds },
      to: recipientId,
      read: false,
      ...visibleConversation,
    }).select("_id from")
    if (messages.length) {
      await Message.updateMany(
        {
          _id: { $in: messages.map((message) => message._id) },
          to: recipientId,
          ...visibleConversation,
        },
        { read: true }
      )
    }
    return messages
  }

  deleteConversation(myId, peerId) {
    const fromUserId = new mongoose.Types.ObjectId(myId)
    const toUserId = new mongoose.Types.ObjectId(peerId)
    return Message.deleteMany({
      $or: [{ from: fromUserId, to: toUserId }, { from: toUserId, to: fromUserId }],
    })
  }
}

module.exports = new ChatRepository()

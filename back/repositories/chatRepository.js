const mongoose = require("mongoose")
const { Message } = require("../schemas/schema")

class ChatRepository {
  findConversation(myId, peerId) {
    return Message.find({
      $or: [{ from: myId, to: peerId }, { from: peerId, to: myId }],
    }).sort({ createdAt: 1 })
  }

  markConversationRead(myId, peerId) {
    return Message.updateMany({ to: myId, from: peerId, read: false }, { read: true })
  }

  async findChats(userId) {
    const chats = await Message.aggregate([
      { $match: { $or: [{ from: userId }, { to: userId }] } },
      { $sort: { createdAt: -1 } },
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
    ])
    return chats
  }

  create(data) {
    return Message.create(data)
  }

  findById(id) {
    return Message.findById(id)
  }

  deleteById(id) {
    return Message.findByIdAndDelete(id)
  }

  updateById(id, update) {
    return Message.findByIdAndUpdate(id, update, { new: true })
  }

  updateMany(filter, update) {
    return Message.updateMany(filter, update)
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

const { DirectConversation } = require("../schemas/schema")

const orderedParticipants = (firstId, secondId) =>
  [firstId.toString(), secondId.toString()].sort()

const conversationKey = (firstId, secondId) =>
  orderedParticipants(firstId, secondId).join(":")

class DirectConversationRepository {
  findByUsers(firstId, secondId) {
    return DirectConversation.findOne({ pairKey: conversationKey(firstId, secondId) })
  }

  async getOrCreate(firstId, secondId, status) {
    await DirectConversation.init()
    const pairKey = conversationKey(firstId, secondId)
    const participants = orderedParticipants(firstId, secondId)
    const fields = {
      pairKey,
      participants,
      status,
      ...(status === "pending"
        ? { requester: firstId, recipient: secondId }
        : {}),
    }

    try {
      return await DirectConversation.findOneAndUpdate(
        { pairKey },
        { $setOnInsert: fields },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      )
    } catch (error) {
      if (error.code !== 11000) throw error
      return this.findByUsers(firstId, secondId)
    }
  }

  createPending(firstId, secondId) {
    return this.getOrCreate(firstId, secondId, "pending")
  }

  createAccepted(firstId, secondId) {
    return this.getOrCreate(firstId, secondId, "accepted")
  }

  findAcceptedIds(userId) {
    return DirectConversation.distinct("_id", {
      participants: userId,
      status: "accepted",
    })
  }

  findRequestsForUser(userId) {
    return DirectConversation.find({
      $or: [
        { recipient: userId, status: "pending" },
        { requester: userId, status: { $in: ["pending", "rejected"] } },
      ],
    })
      .populate("requester", "name surname login picture")
      .populate("recipient", "name surname login picture")
      .populate("initialMessage")
      .sort({ updatedAt: -1 })
  }

  findById(id) {
    return DirectConversation.findById(id)
  }

  claimInitialMessage(conversationId, requesterId, messageId) {
    return DirectConversation.findOneAndUpdate(
      {
        _id: conversationId,
        requester: requesterId,
        status: "pending",
        initialMessage: { $exists: false },
      },
      { $set: { initialMessage: messageId } },
      { new: true },
    )
  }

  resolveRequest(requestId, recipientId, status) {
    const update = { $set: { status } }
    if (status === "rejected") update.$unset = { initialMessage: 1 }
    return DirectConversation.findOneAndUpdate(
      { _id: requestId, recipient: recipientId, status: "pending" },
      update,
      { new: true },
    )
  }
}

module.exports = new DirectConversationRepository()

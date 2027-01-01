const test = require("node:test")
const assert = require("node:assert/strict")
const chatService = require("../services/chatService")
const userRepository = require("../repositories/userRepository")
const chatRepository = require("../repositories/chatRepository")
const directConversationRepository = require("../repositories/directConversationRepository")
const blockRepository = require("../repositories/blockRepository")

const originalMethods = {
  userFindById: userRepository.findById,
  blockFindByUsers: blockRepository.findByUsers,
  findConversation: chatRepository.findConversation,
  hasConversation: chatRepository.hasConversation,
  createMessage: chatRepository.create,
  deleteMessage: chatRepository.deleteById,
  findMessage: chatRepository.findById,
  updateMessage: chatRepository.updateById,
  toggleReaction: chatRepository.toggleReaction,
  findConversationState: directConversationRepository.findByUsers,
  createPending: directConversationRepository.createPending,
  claimInitialMessage: directConversationRepository.claimInitialMessage,
  findRequest: directConversationRepository.findById,
  resolveRequest: directConversationRepository.resolveRequest,
}

const users = {
  alice: {
    _id: "alice",
    isVerified: true,
    encryptionDevices: [{ deviceId: "alice-device-0001" }],
  },
  bob: {
    _id: "bob",
    isVerified: true,
    encryptionDevices: [{ deviceId: "bob-device-00001" }],
  },
}

const encryptedPayload = (from, to) => ({
  to,
  ciphertext: Buffer.from("encrypted").toString("base64"),
  iv: Buffer.alloc(12, 1).toString("base64"),
  encryptedKeys: [
    {
      userId: from,
      deviceId: users[from].encryptionDevices[0].deviceId,
      encryptedKey: Buffer.alloc(256, 2).toString("base64"),
    },
    {
      userId: to,
      deviceId: users[to].encryptionDevices[0].deviceId,
      encryptedKey: Buffer.alloc(256, 3).toString("base64"),
    },
  ],
})

const restoreRepositories = () => {
  userRepository.findById = originalMethods.userFindById
  blockRepository.findByUsers = originalMethods.blockFindByUsers
  chatRepository.findConversation = originalMethods.findConversation
  chatRepository.hasConversation = originalMethods.hasConversation
  chatRepository.create = originalMethods.createMessage
  chatRepository.deleteById = originalMethods.deleteMessage
  chatRepository.findById = originalMethods.findMessage
  chatRepository.updateById = originalMethods.updateMessage
  chatRepository.toggleReaction = originalMethods.toggleReaction
  directConversationRepository.findByUsers = originalMethods.findConversationState
  directConversationRepository.createPending = originalMethods.createPending
  directConversationRepository.claimInitialMessage = originalMethods.claimInitialMessage
  directConversationRepository.findById = originalMethods.findRequest
  directConversationRepository.resolveRequest = originalMethods.resolveRequest
}

test("initial message creates one pending request and blocks further messages until acceptance", async () => {
  const conversation = {
    _id: "request-1",
    requester: "alice",
    recipient: "bob",
    status: "pending",
  }
  let messageNumber = 0
  userRepository.findById = async (id) => users[id]
  blockRepository.findByUsers = async () => null
  chatRepository.findConversation = async () => []
  chatRepository.hasConversation = async () => false
  chatRepository.create = async (message) => ({ ...message, _id: `message-${++messageNumber}` })
  chatRepository.deleteById = async () => {}
  directConversationRepository.findByUsers = async () => conversation
  directConversationRepository.createPending = async () => conversation
  directConversationRepository.claimInitialMessage = async (_id, _requester, messageId) => {
    conversation.initialMessage = messageId
    return conversation
  }

  try {
    const request = await chatService.sendMessage({
      ...encryptedPayload("alice", "bob"),
      from: "alice",
    })
    assert.equal(request.kind, "request")
    assert.equal(request.requestId, "request-1")
    assert.equal(conversation.initialMessage, "message-1")

    await assert.rejects(
      chatService.sendMessage({
        ...encryptedPayload("alice", "bob"),
        from: "alice",
      }),
      { status: 409 },
    )
    await assert.rejects(
      chatService.sendMessage({
        ...encryptedPayload("bob", "alice"),
        from: "bob",
      }),
      { status: 403 },
    )

    conversation.status = "accepted"
    const acceptedMessage = await chatService.sendMessage({
      ...encryptedPayload("bob", "alice"),
      from: "bob",
    })
    assert.equal(acceptedMessage.kind, "message")
    assert.equal(acceptedMessage.message.conversationId, "request-1")
  } finally {
    restoreRepositories()
  }
})

test("direct message edits validate stored ObjectId key envelopes", async () => {
  const storedKeyEnvelopes = [
    {
      userId: { toString: () => "alice" },
      deviceId: users.alice.encryptionDevices[0].deviceId,
      encryptedKey: Buffer.alloc(256, 2).toString("base64"),
    },
    {
      userId: { toString: () => "bob" },
      deviceId: users.bob.encryptionDevices[0].deviceId,
      encryptedKey: Buffer.alloc(256, 3).toString("base64"),
    },
  ]
  const message = {
    _id: "message-1",
    from: "alice",
    to: "bob",
    type: "text",
    encryptedKeys: storedKeyEnvelopes,
  }
  userRepository.findById = async (id) => users[id]
  chatRepository.findById = async () => message
  chatRepository.updateById = async (_id, _userId, update) => Object.assign(message, update)

  try {
    const edited = await chatService.editMessage("message-1", "alice", {
      ciphertext: Buffer.from("updated").toString("base64"),
      iv: Buffer.alloc(12, 4).toString("base64"),
    })
    assert.equal(edited.ciphertext, Buffer.from("updated").toString("base64"))
  } finally {
    restoreRepositories()
  }
})

test("only the recipient can resolve a pending request and rejection removes its first message", async () => {
  const request = {
    _id: "request-2",
    requester: "alice",
    recipient: "bob",
    initialMessage: "message-2",
    status: "pending",
  }
  let removedMessageId
  userRepository.findById = async (id) => users[id]
  blockRepository.findByUsers = async () => null
  directConversationRepository.findById = async () => request
  directConversationRepository.resolveRequest = async (_id, recipient, status) => {
    if (recipient !== request.recipient || request.status !== "pending") return null
    request.status = status
    return request
  }
  chatRepository.deleteById = async (messageId) => {
    removedMessageId = messageId
  }

  try {
    await assert.rejects(
      chatService.resolveMessageRequest("request-2", "alice", "accepted"),
      { status: 403 },
    )
    assert.equal(request.status, "pending")

    const result = await chatService.resolveMessageRequest("request-2", "bob", "rejected")
    assert.equal(result.status, "rejected")
    assert.equal(removedMessageId, "message-2")
  } finally {
    restoreRepositories()
  }
})

test("direct message reactions are restricted to participants in accepted conversations", async () => {
  const messageId = "cccccccccccccccccccccccc"
  let toggleCount = 0
  chatRepository.findById = async () => ({
    _id: messageId,
    from: "alice",
    to: "bob",
    reactions: [],
  })
  chatRepository.toggleReaction = async (_id, from, to, userId, emoji) => {
    toggleCount += 1
    return {
      _id,
      from,
      to,
      reactions: [{ userId, emoji }],
    }
  }
  directConversationRepository.findByUsers = async () => ({ status: "accepted" })

  try {
    const result = await chatService.toggleReaction(messageId, "bob", "❤️")
    assert.equal(result.reactions[0].emoji, "❤️")
    await assert.rejects(chatService.toggleReaction(messageId, "mallory", "❤️"), {
      status: 404,
    })
    assert.equal(toggleCount, 1)

    directConversationRepository.findByUsers = async () => ({ status: "pending" })
    await assert.rejects(chatService.toggleReaction(messageId, "alice", "👍"), {
      status: 409,
    })
    assert.equal(toggleCount, 1)
  } finally {
    restoreRepositories()
  }
})

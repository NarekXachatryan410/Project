const test = require("node:test")
const assert = require("node:assert/strict")
const groupService = require("../services/groupService")
const groupRepository = require("../repositories/groupRepository")

const originalMembership = groupRepository.findMembership
const originalToggleReaction = groupRepository.toggleReaction
const originalFindGroup = groupRepository.findById
const originalFindReplyTarget = groupRepository.findReplyTarget
const originalCreateMessage = groupRepository.createMessage
const originalFindGroupMessage = groupRepository.findMessageById
const originalEditGroupMessage = groupRepository.editMessage

test("group message edits validate stored ObjectId key envelopes", async () => {
  const groupId = "aaaaaaaaaaaaaaaaaaaaaaaa"
  const memberId = "bbbbbbbbbbbbbbbbbbbbbbbb"
  const message = {
    _id: "cccccccccccccccccccccccc",
    sender: memberId,
    groupId,
    type: "text",
    encryptedKeys: [{
      userId: { toString: () => memberId },
      deviceId: "group-device-0001",
      encryptedKey: Buffer.alloc(256, 2).toString("base64"),
    }],
  }
  groupRepository.findById = async () => ({
    members: [{
      _id: memberId,
      encryptionDevices: [{ deviceId: "group-device-0001" }],
    }],
  })
  groupRepository.findMessageById = async () => message
  groupRepository.editMessage = async (_id, _groupId, _userId, update) =>
    Object.assign(message, update)

  try {
    const edited = await groupService.editMessage(
      message._id,
      groupId,
      memberId,
      {
        ciphertext: Buffer.from("updated").toString("base64"),
        iv: Buffer.alloc(12, 4).toString("base64"),
      },
    )
    assert.equal(edited.ciphertext, Buffer.from("updated").toString("base64"))
  } finally {
    groupRepository.findById = originalFindGroup
    groupRepository.findMessageById = originalFindGroupMessage
    groupRepository.editMessage = originalEditGroupMessage
  }
})

test("group reactions require membership", async () => {
  const messageId = "cccccccccccccccccccccccc"
  const groupId = "dddddddddddddddddddddddd"
  let toggleCount = 0
  groupRepository.findMembership = async (_groupId, userId) => userId === "member"
  groupRepository.toggleReaction = async (messageId, groupId, userId, emoji) => {
    toggleCount += 1
    return {
      _id: messageId,
      reactions: [{ userId, emoji }],
      groupId,
    }
  }

  try {
    const result = await groupService.toggleReaction(messageId, groupId, "member", "👍")
    assert.equal(result.reactions[0].emoji, "👍")
    await assert.rejects(
      groupService.toggleReaction(messageId, groupId, "outsider", "👍"),
      { status: 404 },
    )
    assert.equal(toggleCount, 1)
  } finally {
    groupRepository.findMembership = originalMembership
    groupRepository.toggleReaction = originalToggleReaction
  }
})

test("group replies cannot target messages from a different group", async () => {
  const groupId = "aaaaaaaaaaaaaaaaaaaaaaaa"
  const memberId = "bbbbbbbbbbbbbbbbbbbbbbbb"
  groupRepository.findById = async () => ({
    members: [{
      _id: memberId,
      encryptionDevices: [{ deviceId: "group-device-0001" }],
    }],
  })
  groupRepository.findReplyTarget = async (_messageId, requestedGroupId) =>
    requestedGroupId === groupId ? null : { _id: "unexpected" }
  groupRepository.createMessage = async () => {
    throw new Error("Message must not be created for a missing reply target")
  }

  try {
    await assert.rejects(
      groupService.sendMessage(memberId, {
        groupId,
        ciphertext: Buffer.from("encrypted").toString("base64"),
        iv: Buffer.alloc(12, 1).toString("base64"),
        encryptedKeys: [{
          userId: memberId,
          deviceId: "group-device-0001",
          encryptedKey: Buffer.alloc(256, 2).toString("base64"),
        }],
        replyToMessageId: "cccccccccccccccccccccccc",
      }),
      { status: 404 },
    )
  } finally {
    groupRepository.findMembership = originalMembership
    groupRepository.toggleReaction = originalToggleReaction
    groupRepository.findById = originalFindGroup
    groupRepository.findReplyTarget = originalFindReplyTarget
    groupRepository.createMessage = originalCreateMessage
  }
})

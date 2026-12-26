const test = require("node:test")
const assert = require("node:assert/strict")
const { validateEncryptedMessage } = require("../services/encryptedMessageValidation")

const sender = {
  _id: "sender-id",
  encryptionDevices: [{ deviceId: "sender-device-0001" }],
}
const recipient = {
  _id: "recipient-id",
  encryptionDevices: [{ deviceId: "recipient-device-1" }],
}

const validMessage = () => ({
  ciphertext: Buffer.from("encrypted content").toString("base64"),
  iv: Buffer.alloc(12, 1).toString("base64"),
  encryptedKeys: [
    {
      userId: sender._id,
      deviceId: sender.encryptionDevices[0].deviceId,
      encryptedKey: Buffer.alloc(256, 2).toString("base64"),
    },
    {
      userId: recipient._id,
      deviceId: recipient.encryptionDevices[0].deviceId,
      encryptedKey: Buffer.alloc(256, 3).toString("base64"),
    },
  ],
  attachment: "",
  attachmentIv: "",
})

test("accepts ciphertext encrypted for every device in a conversation", () => {
  assert.doesNotThrow(() => validateEncryptedMessage(validMessage(), [sender, recipient]))
})

test("rejects plaintext payloads and missing recipient key envelopes", () => {
  assert.throws(
    () => validateEncryptedMessage({ text: "plaintext" }, [sender, recipient]),
    { status: 400 },
  )

  const message = validMessage()
  message.encryptedKeys.pop()
  assert.throws(() => validateEncryptedMessage(message, [sender, recipient]), {
    status: 400,
  })
})

test("rejects key envelopes addressed to users outside the conversation", () => {
  const message = validMessage()
  message.encryptedKeys[1].userId = "unrelated-user"
  assert.throws(() => validateEncryptedMessage(message, [sender, recipient]), {
    status: 400,
  })
})

test("accepts only opaque encrypted attachment paths", () => {
  const message = validMessage()
  message.attachment = "/uploads/encrypted-attachment-550e8400-e29b-41d4-a716-446655440000.bin"
  message.attachmentIv = Buffer.alloc(12, 4).toString("base64")
  assert.doesNotThrow(() => validateEncryptedMessage(message, [sender, recipient]))

  message.attachment = "/uploads/attachment-photo.jpg"
  assert.throws(() => validateEncryptedMessage(message, [sender, recipient]), {
    status: 400,
  })
})

test("accepts encrypted voice metadata and rejects malformed voice payloads", () => {
  const message = {
    ...validMessage(),
    type: "voice",
    audioUrl: "/api/messages/voice/550e8400-e29b-41d4-a716-446655440000.bin",
    durationSeconds: 12.5,
    attachmentIv: Buffer.alloc(12, 5).toString("base64"),
  }
  assert.doesNotThrow(() => validateEncryptedMessage(message, [sender, recipient]))

  assert.throws(
    () => validateEncryptedMessage({ ...message, audioUrl: "/uploads/voice/raw.mp4" }, [sender, recipient]),
    { status: 400 },
  )
  assert.throws(
    () => validateEncryptedMessage({ ...message, attachmentIv: "" }, [sender, recipient]),
    { status: 400 },
  )
  assert.throws(
    () => validateEncryptedMessage({ ...message, durationSeconds: 301 }, [sender, recipient]),
    { status: 400 },
  )
})

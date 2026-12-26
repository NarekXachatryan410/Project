const test = require("node:test")
const assert = require("node:assert/strict")
const { validateVoiceUpload } = require("../services/voiceMessageService")
const { validateReactionEmoji } = require("../services/messageFeatureValidation")

const encryptedAudio = (size = 128) => ({
  mimetype: "application/octet-stream",
  buffer: Buffer.alloc(size),
})

test("accepts supported encrypted Chrome and Safari voice uploads", () => {
  assert.equal(
    validateVoiceUpload(encryptedAudio(), "audio/webm;codecs=opus", "12.5").durationSeconds,
    12.5,
  )
  assert.equal(
    validateVoiceUpload(encryptedAudio(), "audio/mp4", "12").audioMimeType,
    "audio/mp4",
  )
})

test("rejects oversized, raw, unsupported, and invalid-duration voice uploads", () => {
  assert.throws(
    () => validateVoiceUpload(encryptedAudio(5 * 1024 * 1024 + 1), "audio/webm", 10),
    { status: 413 },
  )
  assert.throws(
    () => validateVoiceUpload({ ...encryptedAudio(), mimetype: "audio/webm" }, "audio/webm", 10),
    { status: 415 },
  )
  assert.throws(
    () => validateVoiceUpload(encryptedAudio(), "audio/unknown", 10),
    { status: 415 },
  )
  assert.throws(() => validateVoiceUpload(encryptedAudio(), "audio/mp4", 301), {
    status: 400,
  })
})

test("allows only the supported quick reaction emojis", () => {
  assert.doesNotThrow(() => validateReactionEmoji("👍"))
  assert.doesNotThrow(() => validateReactionEmoji("❤️"))
  assert.throws(() => validateReactionEmoji("<script>"), { status: 400 })
})

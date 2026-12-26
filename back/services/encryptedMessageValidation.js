const { HttpError } = require("./authService")

const isBase64 = (value) =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length % 4 === 0 &&
  /^[A-Za-z0-9+/]+={0,2}$/.test(value)

const isIv = (value) => {
  if (!isBase64(value)) return false
  return Buffer.from(value, "base64").length === 12
}

const expectedDevices = (users) =>
  users.flatMap((user) =>
    (user.encryptionDevices || []).map((device) => ({
      userId: user._id.toString(),
      deviceId: device.deviceId,
    }))
  )

const validateEncryptedMessage = (data, users, allowedRecipients) => {
  if (
    !data ||
    typeof data.ciphertext !== "string" ||
    !data.ciphertext.length ||
    data.ciphertext.length > 100000 ||
    !isIv(data.iv) ||
    !Array.isArray(data.encryptedKeys) ||
    data.encryptedKeys.length === 0 ||
    data.encryptedKeys.length > 200
  ) {
    throw new HttpError(400, "Invalid encrypted message payload")
  }

  if (!allowedRecipients && users.some((user) => !user.encryptionDevices?.length)) {
    throw new HttpError(409, "Every conversation member must register an encryption device")
  }

  const expectedRecipients = allowedRecipients || expectedDevices(users)
  const seen = new Set()
  for (const envelope of data.encryptedKeys) {
    if (
      !envelope ||
      typeof envelope.userId !== "string" ||
      typeof envelope.deviceId !== "string" ||
      typeof envelope.encryptedKey !== "string" ||
      envelope.encryptedKey.length > 1024 ||
      !isBase64(envelope.encryptedKey)
    ) {
      throw new HttpError(400, "Invalid message key envelope")
    }
    const id = `${envelope.userId}:${envelope.deviceId}`
    if (seen.has(id)) throw new HttpError(400, "Duplicate message key envelope")
    seen.add(id)
  }

  if (
    expectedRecipients.length !== seen.size ||
    expectedRecipients.some(({ userId, deviceId }) => !seen.has(`${userId}:${deviceId}`))
  ) {
    throw new HttpError(400, "Message must be encrypted for every conversation device")
  }

  const type = data.type || "text"
  if (type !== "text" && type !== "voice") {
    throw new HttpError(400, "Unsupported message type")
  }

  if (type === "voice") {
    if (
      data.attachment ||
      typeof data.audioUrl !== "string" ||
      !/^\/api\/messages\/voice\/[0-9a-f-]{36}\.bin$/.test(data.audioUrl) ||
      !Number.isFinite(data.durationSeconds) ||
      data.durationSeconds <= 0 ||
      data.durationSeconds > 300 ||
      !isIv(data.attachmentIv)
    ) {
      throw new HttpError(400, "Invalid encrypted voice message")
    }
    return
  }

  if (data.audioUrl != null || data.durationSeconds != null) {
    throw new HttpError(400, "Voice metadata provided for a text message")
  }

  if (data.attachment) {
    if (
      typeof data.attachment !== "string" ||
      !/^\/uploads\/encrypted-attachment-[A-Za-z0-9-]+\.bin$/.test(data.attachment) ||
      !isIv(data.attachmentIv)
    ) {
      throw new HttpError(400, "Invalid encrypted attachment")
    }
  } else if (data.attachmentIv) {
    throw new HttpError(400, "Attachment IV provided without an attachment")
  }
}

module.exports = { validateEncryptedMessage }

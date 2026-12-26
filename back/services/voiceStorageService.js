const fs = require("fs/promises")
const path = require("path")
const { randomUUID } = require("crypto")
const { HttpError } = require("./authService")

const voiceDirectory = path.resolve(__dirname, "../uploads/voice")
const storageKeyPattern = /^[0-9a-f-]{36}\.bin$/

const assertDevelopmentStorage = () => {
  if (process.env.NODE_ENV !== "development") {
    throw new HttpError(503, "Voice storage is available only in development until a provider is configured")
  }
}

const filePathFor = (storageKey) => {
  if (typeof storageKey !== "string" || !storageKeyPattern.test(storageKey)) {
    throw new HttpError(404, "Voice message not found")
  }
  return path.join(voiceDirectory, storageKey)
}

class VoiceStorageService {
  createStorageKey() {
    return `${randomUUID()}.bin`
  }

  async store(storageKey, buffer) {
    assertDevelopmentStorage()
    await fs.mkdir(voiceDirectory, { recursive: true })
    await fs.writeFile(filePathFor(storageKey), buffer, { flag: "wx", mode: 0o600 })
  }

  read(storageKey) {
    assertDevelopmentStorage()
    return fs.readFile(filePathFor(storageKey))
  }

  async remove(storageKey) {
    const filePath = filePathFor(storageKey)
    try {
      await fs.unlink(filePath)
    } catch (error) {
      if (error.code !== "ENOENT") throw error
    }
  }

  audioUrl(storageKey) {
    if (typeof storageKey !== "string" || !storageKeyPattern.test(storageKey)) {
      throw new HttpError(400, "Invalid voice storage key")
    }
    return `/api/messages/voice/${storageKey}`
  }

  storageKeyFromAudioUrl(audioUrl) {
    const match =
      typeof audioUrl === "string" &&
      /^\/api\/messages\/voice\/([0-9a-f-]{36}\.bin)$/.exec(audioUrl)
    if (!match) throw new HttpError(400, "Invalid voice URL")
    return match[1]
  }

  async listKeys() {
    if (process.env.NODE_ENV !== "development") return []
    try {
      return (await fs.readdir(voiceDirectory)).filter((key) => storageKeyPattern.test(key))
    } catch (error) {
      if (error.code === "ENOENT") return []
      throw error
    }
  }
}

module.exports = new VoiceStorageService()

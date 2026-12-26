const mongoose = require("mongoose")
const voiceUploadRepository = require("../repositories/voiceUploadRepository")
const chatRepository = require("../repositories/chatRepository")
const groupRepository = require("../repositories/groupRepository")
const voiceStorageService = require("./voiceStorageService")
const { HttpError } = require("./authService")

const MAX_FILE_BYTES = 5 * 1024 * 1024
const MAX_DURATION_SECONDS = 300
const allowedAudioTypes = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/ogg",
  "audio/wav",
  "audio/mpeg",
  "audio/aac",
])
const mimeTypePattern =
  /^audio\/(?:webm|mp4|ogg|wav|mpeg|aac)(?:\s*;\s*codecs=[a-z0-9.,_-]+)?$/i
const UPLOAD_TTL_MS = 60 * 60 * 1000

const validateVoiceUpload = (file, audioMimeType, durationValue) => {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    throw new HttpError(400, "Voice audio is required")
  }
  if (file.buffer.length > MAX_FILE_BYTES) {
    throw new HttpError(413, "Voice messages must be 5 MB or smaller")
  }
  if (file.mimetype !== "application/octet-stream") {
    throw new HttpError(415, "Voice uploads must contain encrypted audio")
  }
  if (
    typeof audioMimeType !== "string" ||
    audioMimeType.length > 100 ||
    !mimeTypePattern.test(audioMimeType) ||
    !allowedAudioTypes.has(audioMimeType.split(";")[0].trim().toLowerCase())
  ) {
    throw new HttpError(415, "Unsupported voice recording format")
  }
  const durationSeconds = Number(durationValue)
  if (
    !Number.isFinite(durationSeconds) ||
    durationSeconds <= 0 ||
    durationSeconds > MAX_DURATION_SECONDS
  ) {
    throw new HttpError(400, "Voice duration must be between 0 and 300 seconds")
  }
  return { durationSeconds, audioMimeType: audioMimeType.toLowerCase() }
}

class VoiceMessageService {
  async upload(ownerId, file, audioMimeType, durationValue) {
    const metadata = validateVoiceUpload(file, audioMimeType, durationValue)
    const storageKey = voiceStorageService.createStorageKey()
    let upload
    try {
      upload = await voiceUploadRepository.create({
        ownerId,
        storageKey,
        ...metadata,
        expiresAt: new Date(Date.now() + UPLOAD_TTL_MS),
      })
      await voiceStorageService.store(storageKey, file.buffer)
      return {
        uploadId: upload._id.toString(),
        audioUrl: voiceStorageService.audioUrl(storageKey),
        durationSeconds: upload.durationSeconds,
      }
    } catch (error) {
      if (upload) await voiceUploadRepository.deleteById(upload._id)
      await voiceStorageService.remove(storageKey)
      throw error
    }
  }

  async findPending(uploadId, ownerId) {
    if (!mongoose.isValidObjectId(uploadId)) throw new HttpError(400, "Invalid voice upload")
    const upload = await voiceUploadRepository.findPending(uploadId, ownerId)
    if (!upload) throw new HttpError(409, "Voice upload expired or is no longer available")
    return {
      audioUrl: voiceStorageService.audioUrl(upload.storageKey),
      durationSeconds: upload.durationSeconds,
    }
  }

  async claim(uploadId, ownerId) {
    const upload = await voiceUploadRepository.claim(uploadId, ownerId)
    if (!upload) throw new HttpError(409, "Voice upload expired or is no longer available")
    return {
      audioUrl: voiceStorageService.audioUrl(upload.storageKey),
      durationSeconds: upload.durationSeconds,
      storageKey: upload.storageKey,
    }
  }

  release(uploadId, ownerId) {
    return voiceUploadRepository.release(uploadId, ownerId)
  }

  async complete(uploadId) {
    await voiceUploadRepository.deleteById(uploadId)
  }

  async cancel(uploadId, ownerId) {
    if (!mongoose.isValidObjectId(uploadId)) throw new HttpError(400, "Invalid voice upload")
    const upload = await voiceUploadRepository.cancelPending(uploadId, ownerId)
    if (!upload) throw new HttpError(404, "Pending voice upload not found")
    await voiceStorageService.remove(upload.storageKey)
  }

  async getAudioForUser(storageKey, userId) {
    const audioUrl = voiceStorageService.audioUrl(storageKey)
    const [directMessage, groupMessage] = await Promise.all([
      chatRepository.findByAudioUrl(audioUrl),
      groupRepository.findMessageByAudioUrl(audioUrl),
    ])
    if (directMessage) {
      const user = userId.toString()
      const from = directMessage.from.toString()
      const to = directMessage.to.toString()
      if (user === from || user === to) return voiceStorageService.read(storageKey)
    }
    if (groupMessage && await groupRepository.findMembership(groupMessage.groupId, userId)) {
      return voiceStorageService.read(storageKey)
    }
    throw new HttpError(404, "Voice message not found")
  }

  async deleteAudioIfUnreferenced(audioUrl) {
    const storageKey = voiceStorageService.storageKeyFromAudioUrl(audioUrl)
    const [directMessage, groupMessage] = await Promise.all([
      chatRepository.findByAudioUrl(audioUrl),
      groupRepository.findMessageByAudioUrl(audioUrl),
    ])
    if (!directMessage && !groupMessage) {
      await voiceStorageService.remove(storageKey)
    }
  }

  async cleanupExpiredUploads() {
    const uploads = await voiceUploadRepository.findExpired()
    for (const upload of uploads) {
      const audioUrl = voiceStorageService.audioUrl(upload.storageKey)
      const [directMessage, groupMessage] = await Promise.all([
        chatRepository.findByAudioUrl(audioUrl),
        groupRepository.findMessageByAudioUrl(audioUrl),
      ])
      if (!directMessage && !groupMessage) {
        await voiceStorageService.remove(upload.storageKey)
      }
      await voiceUploadRepository.deleteById(upload._id)
    }
  }

  async cleanupOrphanedFiles() {
    const storageKeys = await voiceStorageService.listKeys()
    for (const storageKey of storageKeys) {
      const audioUrl = voiceStorageService.audioUrl(storageKey)
      const [directMessage, groupMessage, upload] = await Promise.all([
        chatRepository.findByAudioUrl(audioUrl),
        groupRepository.findMessageByAudioUrl(audioUrl),
        voiceUploadRepository.existsByStorageKey(storageKey),
      ])
      if (!directMessage && !groupMessage && !upload) {
        await voiceStorageService.remove(storageKey)
      }
    }
  }
}

module.exports = { voiceMessageService: new VoiceMessageService(), validateVoiceUpload }

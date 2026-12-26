const express = require("express")
const multer = require("multer")
const { authMiddlware } = require("../middlewares/authMiddlware")
const { HttpError } = require("../services/authService")
const { voiceMessageService } = require("../services/voiceMessageService")
const chatService = require("../services/chatService")
const { broadcastMessageReaction } = require("../services/socketBroadcastService")

const router = express.Router()
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    if (file.mimetype !== "application/octet-stream") {
      callback(new HttpError(415, "Voice uploads must contain encrypted audio"))
      return
    }
    callback(null, true)
  },
})

const handle = (handler) => async (req, res, next) => {
  try {
    await handler(req, res)
  } catch (error) {
    if (error instanceof HttpError) {
      res.status(error.status).send({ error: error.message })
      return
    }
    next(error)
  }
}

router.post(
  "/voice",
  authMiddlware,
  (req, res, next) => upload.single("audio")(req, res, (error) => {
    if (!error) return next()
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      return next(new HttpError(413, "Voice messages must be 5 MB or smaller"))
    }
    next(error)
  }),
  handle(async (req, res) => {
    const result = await voiceMessageService.upload(
      req.user.id,
      req.file,
      req.body?.audioMimeType,
      req.body?.durationSeconds,
    )
    res.status(201).send(result)
  }),
)

router.get("/voice/:storageKey", authMiddlware, handle(async (req, res) => {
  const audio = await voiceMessageService.getAudioForUser(
    req.params.storageKey,
    req.user.id,
  )
  res
    .status(200)
    .set("Content-Type", "application/octet-stream")
    .set("Cache-Control", "private, no-store")
    .set("X-Content-Type-Options", "nosniff")
    .send(audio)
}))

router.delete("/voice/:uploadId", authMiddlware, handle(async (req, res) => {
  await voiceMessageService.cancel(req.params.uploadId, req.user.id)
  res.status(204).end()
}))

router.post("/:messageId/reactions", authMiddlware, handle(async (req, res) => {
  const result = await chatService.toggleReaction(
    req.params.messageId,
    req.user.id,
    req.body?.emoji,
  )
  try {
    await broadcastMessageReaction(req.params.messageId, req.user.id)
  } catch (error) {
    console.error("Reaction was saved but its realtime broadcast failed:", error)
  }
  res.status(200).send(result)
}))

module.exports = { messageRouter: router }

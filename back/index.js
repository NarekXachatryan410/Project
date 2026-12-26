require("dotenv").config()

const express = require("express")
const cors = require("cors")
const path = require("path")
const { connect } = require("./db/db")
const { purgePlaintextMessageHistory } = require("./db/encryptionMigration")
const { userRouter, accountRouter, chatRouter, groupsRouter, messageRouter } = require("./routes/routes")
const { voiceMessageService } = require("./services/voiceMessageService")

const app = express()
const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())

app.use(cors({ origin: allowedOrigins, credentials: true }))
app.use("/uploads/voice", (req, res) => res.status(404).send({ error: "Not found" }))
app.use("/uploads", express.static(path.join(__dirname, "uploads")))
app.use(express.json())
app.use(express.urlencoded({ extended: true }))

app.get("/health", (req, res) => res.status(200).send({ status: "ok" }))
app.use("/", userRouter)
app.use("/account", accountRouter)
app.use("/chats", chatRouter)
app.use("/groups", groupsRouter)
app.use("/api/messages", messageRouter)

app.use((error, req, res, next) => {
  const status = error.status || error.statusCode || 500
  if (status >= 500) console.error(error)
  res.status(status).send({
    error: status >= 500 ? "Internal server error" : error.message,
  })
})

const start = async () => {
  await connect()
  await purgePlaintextMessageHistory()
  await voiceMessageService.cleanupExpiredUploads()
  await voiceMessageService.cleanupOrphanedFiles()
  const cleanupTimer = setInterval(() => {
    Promise.all([
      voiceMessageService.cleanupExpiredUploads(),
      voiceMessageService.cleanupOrphanedFiles(),
    ]).catch((error) => console.error("Voice upload cleanup failed:", error))
  }, 5 * 60 * 1000)
  cleanupTimer.unref()
  const port = Number(process.env.API_PORT || 4002)
  app.listen(port, "0.0.0.0", () => {
    console.log(`API server running on port ${port}`)
  })
}

if (require.main === module) {
  start().catch((error) => {
    console.error("Failed to start API server:", error)
    process.exit(1)
  })
}

module.exports = { app, start }

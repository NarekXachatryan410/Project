require("dotenv").config()

const express = require("express")
const cors = require("cors")
const path = require("path")
const { connect } = require("./db/db")
const { purgePlaintextMessageHistory } = require("./db/encryptionMigration")
const { userRouter, accountRouter, chatRouter, groupsRouter } = require("./routes/routes")

const app = express()
const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())

app.use(cors({ origin: allowedOrigins, credentials: true }))
app.use("/uploads", express.static(path.join(__dirname, "uploads")))
app.use(express.json())
app.use(express.urlencoded({ extended: true }))

app.get("/health", (req, res) => res.status(200).send({ status: "ok" }))
app.use("/", userRouter)
app.use("/account", accountRouter)
app.use("/chats", chatRouter)
app.use("/groups", groupsRouter)

app.use((error, req, res, next) => {
  console.error(error)
  res.status(error.status || 500).send({ error: "Internal server error" })
})

const start = async () => {
  await connect()
  await purgePlaintextMessageHistory()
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

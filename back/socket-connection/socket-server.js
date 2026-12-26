require("dotenv").config({ path: require("path").resolve(__dirname, "../.env") })

const express = require("express")
const { createServer } = require("http")
const { Server } = require("socket.io")
const { connect } = require("../db/db")
const chatService = require("../services/chatService")
const groupService = require("../services/groupService")

const app = express()
const server = createServer(app)
const allowedOrigins = (process.env.SOCKET_ORIGIN || process.env.CORS_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())

const io = new Server(server, {
  cors: { origin: allowedOrigins, credentials: true },
})

app.get("/health", (req, res) => res.status(200).send({ status: "ok" }))

io.on("connection", (socket) => {
  socket.on("join", (userId) => socket.join(userId))
  socket.on("join_group", (groupId) => socket.join(groupId))

  socket.on("send_message", async (data) => {
    try {
      if (!(await chatService.canSend(data.from, data.to))) {
        io.in(data.from).emit("receive_message_error", { error: "this user has blocked you" })
        return
      }
      const message = await chatService.sendMessage(data)
      io.in(data.from).emit("message_sent", message)
      io.in(data.to).emit("receive_message", message)
    } catch (error) {
      console.error("Error sending message:", error)
    }
  })

  socket.on("delete_message", async (id) => {
    await chatService.deleteMessage(id)
    io.emit("message_deleted", id)
  })

  socket.on("edit_message", async (data) => {
    const updated = await chatService.editMessage(data._id, data.text)
    io.emit("message_edited", { id: data._id, text: updated.text })
  })

  socket.on("message_read", async ({ messageIds, to }) => {
    await chatService.markRead(messageIds)
    io.to(to).emit("message_read", { messageIds })
  })

  socket.on("send_group_message", async (data) => {
    const message = await groupService.sendMessage(data)
    socket.to(data.groupId).emit("receive_group_message", message)
  })

  socket.on("delete_group_message", async (data) => {
    await groupService.deleteMessage(data.id)
    socket.to(data.groupId).emit("group_message_deleted", data)
  })

  socket.on("edit_group_message", async (data) => {
    const message = await groupService.editMessage(data._id, data.text)
    socket.emit("group_message_edited", message)
  })
})

const start = async () => {
  await connect()
  const port = Number(process.env.SOCKET_PORT || 4010)
  server.listen(port, "0.0.0.0", () => console.log(`Socket server running on port ${port}`))
}

if (require.main === module) {
  start().catch((error) => {
    console.error("Failed to start socket server:", error)
    process.exit(1)
  })
}

module.exports = { app, server, io, start }

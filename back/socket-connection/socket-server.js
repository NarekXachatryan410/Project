require("dotenv").config({ path: require("path").resolve(__dirname, "../.env") })

const express = require("express")
const { createServer } = require("http")
const { Server } = require("socket.io")
const { verify } = require("jsonwebtoken")
const { connect } = require("../db/db")
const userRepository = require("../repositories/userRepository")
const chatService = require("../services/chatService")
const groupService = require("../services/groupService")
const { HttpError } = require("../services/authService")

const app = express()
app.use(express.json({ limit: "8kb" }))
const server = createServer(app)
const allowedOrigins = (process.env.SOCKET_ORIGIN || process.env.CORS_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())

const io = new Server(server, {
  cors: { origin: allowedOrigins, credentials: true },
})

app.get("/health", (req, res) => res.status(200).send({ status: "ok" }))

app.post("/internal/message-reactions", async (req, res) => {
  const token = req.headers.authorization?.startsWith("Bearer ")
    ? req.headers.authorization.slice(7)
    : ""
  let decoded
  try {
    decoded = verify(token, process.env.JWT_SECRET)
  } catch {
    return res.status(401).send({ error: "Authentication required" })
  }
  if (
    typeof decoded === "string" ||
    decoded.service !== "api" ||
    typeof decoded.userId !== "string"
  ) {
    return res.status(401).send({ error: "Authentication required" })
  }

  try {
    if (req.body.groupId) {
      const update = await groupService.getReactionUpdate(
        req.body.messageId,
        req.body.groupId,
        decoded.userId,
      )
      io.to(update.groupId).emit("message:reaction_updated", update)
    } else {
      const update = await chatService.getReactionUpdate(
        req.body.messageId,
        decoded.userId,
      )
      io.to(update.from).to(update.to).emit("message:reaction_updated", {
        messageId: update.messageId,
        reactions: update.reactions,
      })
    }
    res.status(204).end()
  } catch (error) {
    if (error instanceof HttpError) {
      res.status(error.status).send({ error: error.message })
      return
    }
    console.error("Internal reaction broadcast failed:", error)
    res.status(500).send({ error: "Unable to broadcast reaction" })
  }
})

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token
    if (typeof token !== "string") throw new Error("Missing token")
    const decoded = verify(token, process.env.JWT_SECRET)
    const user = await userRepository.findById(decoded.id)
    if (!user || !user.isVerified) throw new Error("Invalid user")
    socket.data.userId = user._id.toString()
    socket.data.userName = [user.name, user.surname].filter(Boolean).join(" ").trim() || user.login
    next()
  } catch {
    next(new Error("Authentication required"))
  }
})

const onProtectedEvent = (socket, event, handler) => {
  socket.on(event, async (data, acknowledge) => {
    try {
      const result = await handler(data)
      if (typeof acknowledge === "function") acknowledge({ ok: true, result })
    } catch (error) {
      console.error(`Socket ${event} failed:`, error)
      const message = error instanceof HttpError
        ? error.message
        : "Unable to complete the request"
      if (typeof acknowledge === "function") acknowledge({ ok: false, error: message })
      socket.emit("socket_error", {
        event,
        error: message,
      })
    }
  })
}

io.on("connection", (socket) => {
  const userId = socket.data.userId
  socket.join(userId)

  socket.on("direct_typing", (data = {}) => {
    if (typeof data.to !== "string" || typeof data.typing !== "boolean") return
    io.to(data.to).emit("direct_typing", {
      from: userId,
      name: socket.data.userName,
      typing: data.typing,
    })
  })

  onProtectedEvent(socket, "group_typing", async (data = {}) => {
    if (typeof data.groupId !== "string" || typeof data.typing !== "boolean") return
    if (!(await groupService.isMember(data.groupId, userId))) {
      throw new HttpError(403, "You are not a member of this group")
    }
    socket.to(data.groupId).emit("group_typing", {
      groupId: data.groupId,
      from: userId,
      name: socket.data.userName,
      typing: data.typing,
    })
  })

  onProtectedEvent(socket, "join_group", async (groupId) => {
    if (!(await groupService.isMember(groupId, userId))) {
      throw new HttpError(403, "You are not a member of this group")
    }
    await socket.join(groupId)
  })

  onProtectedEvent(socket, "send_message", async (data = {}) => {
    const result = await chatService.sendMessage({ ...data, from: userId })
    if (result.kind === "request") {
      const request = {
        requestId: result.requestId,
        requester: result.requester,
        recipient: result.recipient,
        status: "pending",
        message: result.message,
      }
      io.to(userId).emit("message_request_sent", request)
      io.to(result.recipient).emit("message_request_received", request)
      return result
    }
    const message = result.message
    io.to(userId).emit("message_sent", message)
    io.to(data.to).emit("receive_message", message)
    return result
  })

  onProtectedEvent(socket, "accept_message_request", async (data = {}) => {
    const result = await chatService.resolveMessageRequest(
      data.requestId,
      userId,
      "accepted",
    )
    io.to(result.requester).emit("message_request_resolved", result)
    io.to(result.recipient).emit("message_request_resolved", result)
  })

  onProtectedEvent(socket, "reject_message_request", async (data = {}) => {
    const result = await chatService.resolveMessageRequest(
      data.requestId,
      userId,
      "rejected",
    )
    io.to(result.requester).emit("message_request_resolved", result)
    io.to(result.recipient).emit("message_request_resolved", result)
  })

  onProtectedEvent(socket, "delete_message", async (id) => {
    const message = await chatService.deleteMessage(id, userId)
    io.to(message.from.toString()).emit("message_deleted", id)
    io.to(message.to.toString()).emit("message_deleted", id)
  })

  onProtectedEvent(socket, "edit_message", async (data = {}) => {
    const updated = await chatService.editMessage(data._id, userId, data)
    io.to(updated.from.toString()).emit("message_edited", updated)
    io.to(updated.to.toString()).emit("message_edited", updated)
  })

  onProtectedEvent(socket, "message_read", async (data = {}) => {
    const updatedMessages = await chatService.markRead(data.messageIds, userId)
    const messageIds = updatedMessages.map((message) => message._id.toString())
    io.to(userId).emit("message_read", { messageIds })
    for (const senderId of new Set(updatedMessages.map((message) => message.from.toString()))) {
      io.to(senderId).emit("message_read", { messageIds })
    }
  })

  onProtectedEvent(socket, "send_group_message", async (data = {}) => {
    const message = await groupService.sendMessage(userId, data)
    io.to(data.groupId).emit("receive_group_message", message)
    if (!socket.rooms.has(data.groupId.toString())) {
      io.to(userId).emit("receive_group_message", message)
    }
    return message
  })

  onProtectedEvent(socket, "delete_group_message", async (data = {}) => {
    await groupService.deleteMessage(data.id, data.groupId, userId)
    io.to(data.groupId).emit("group_message_deleted", data)
  })

  onProtectedEvent(socket, "edit_group_message", async (data = {}) => {
    const message = await groupService.editMessage(
      data._id,
      data.groupId,
      userId,
      data
    )
    io.to(data.groupId).emit("group_message_edited", message)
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

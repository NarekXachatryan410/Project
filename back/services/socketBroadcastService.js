const { sign } = require("jsonwebtoken")

const socketServerUrl = () =>
  (process.env.SOCKET_SERVER_URL || `http://localhost:${process.env.SOCKET_PORT || 4010}`)
    .replace(/\/$/, "")

const broadcastMessageReaction = async (messageId, userId, groupId) => {
  const token = sign(
    { service: "api", userId: userId.toString() },
    process.env.JWT_SECRET,
    { expiresIn: "30s" },
  )
  const response = await fetch(`${socketServerUrl()}/internal/message-reactions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ messageId, groupId: groupId || null }),
    signal: AbortSignal.timeout(3000),
  })
  if (!response.ok) {
    throw new Error(`Socket server rejected the reaction broadcast (${response.status})`)
  }
}

module.exports = { broadcastMessageReaction }

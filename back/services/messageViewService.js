const idOf = (value) => value?._id?.toString() || value?.toString() || null

const toMessageObject = (message, senderField) => {
  const result = typeof message.toObject === "function" ? message.toObject() : { ...message }
  const parent = result.replyToMessageId
  const parentSender = parent?.[senderField]
  result.replyToMessageId = idOf(parent)
  result.replyTo = parent
    ? {
        id: idOf(parent),
        senderId: idOf(parentSender),
        senderName: parentSender
          ? [parentSender.name, parentSender.surname].filter(Boolean).join(" ")
          : "Unknown",
        type: parent.type || "text",
        textSnippet: null,
        durationSeconds: parent.durationSeconds ?? null,
      }
    : null
  return result
}

const toDirectMessageObject = (message) => toMessageObject(message, "from")
const toGroupMessageObject = (message) => toMessageObject(message, "sender")

module.exports = { toDirectMessageObject, toGroupMessageObject }

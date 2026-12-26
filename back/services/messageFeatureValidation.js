const { HttpError } = require("./authService")

const supportedReactionEmojis = new Set(["👍", "❤️", "😂", "😮", "😢", "🙏"])

const validateReactionEmoji = (emoji) => {
  if (typeof emoji !== "string" || !supportedReactionEmojis.has(emoji)) {
    throw new HttpError(400, "Unsupported reaction")
  }
}

module.exports = { validateReactionEmoji, supportedReactionEmojis }

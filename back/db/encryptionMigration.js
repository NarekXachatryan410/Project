const fs = require("fs/promises")
const path = require("path")
const { Message, GroupMessage } = require("../schemas/schema")

const purgePlaintextMessageHistory = async () => {
  const [directMessages, groupMessages] = await Promise.all([
    Message.deleteMany({ ciphertext: { $exists: false } }),
    GroupMessage.deleteMany({ ciphertext: { $exists: false } }),
  ])

  const uploadsDirectory = path.resolve(__dirname, "../uploads")
  let uploadNames = []
  try {
    uploadNames = await fs.readdir(uploadsDirectory)
  } catch (error) {
    if (error.code !== "ENOENT") throw error
  }

  const legacyAttachments = uploadNames.filter((name) => name.startsWith("attachment-"))
  await Promise.all(
    legacyAttachments.map((name) => fs.unlink(path.join(uploadsDirectory, name))),
  )

  const deletedMessages = directMessages.deletedCount + groupMessages.deletedCount
  if (deletedMessages || legacyAttachments.length) {
    console.log(
      `Removed ${deletedMessages} plaintext messages and ${legacyAttachments.length} legacy attachments`,
    )
  }
}

module.exports = { purgePlaintextMessageHistory }

const userRepository = require("../repositories/userRepository")
const chatRepository = require("../repositories/chatRepository")
const blockRepository = require("../repositories/blockRepository")
const { HttpError } = require("./authService")

class ChatService {
  async getConversation(myId, peerId) {
    const messages = await chatRepository.findConversation(myId, peerId)
    await chatRepository.markConversationRead(myId, peerId)
    return messages
  }

  async getChats(userId) {
    return chatRepository.findChats(userId)
  }

  search(text) {
    return userRepository.searchByName(text)
  }

  deleteConversation(myId, peerId) {
    if (!peerId || !myId) throw new HttpError(400, "Missing chat id or user id")
    return chatRepository.deleteConversation(myId, peerId)
  }

  async canSend(from, to) {
    return !(await blockRepository.findByUsers(to, from))
  }

  sendMessage(data) {
    return chatRepository.create({
      from: data.from,
      to: data.to,
      text: data.text,
      attachment: data.attachment || "",
    })
  }

  deleteMessage(id) {
    return chatRepository.deleteById(id)
  }

  editMessage(id, text) {
    return chatRepository.updateById(id, { text })
  }

  markRead(messageIds) {
    return chatRepository.updateMany({ _id: { $in: messageIds } }, { read: true })
  }
}

module.exports = new ChatService()

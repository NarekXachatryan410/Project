const chatService = require("../services/chatService")
const { HttpError } = require("../services/authService")

const handle = (handler) => async (req, res, next) => {
  try {
    await handler(req, res)
  } catch (error) {
    if (error instanceof HttpError) return res.status(error.status).send({ error: error.message })
    next(error)
  }
}

class ChatController {
  getChatWithUser = handle(async (req, res) => {
    const conversation = await chatService.getConversation(req.user.id, req.params.id)
    res.status(200).send(conversation)
  })

  getChats = handle(async (req, res) => {
    const chats = await chatService.getChats(req.user.id)
    res.status(200).send({ chats, currentUserId: req.user.id })
  })

  getRequests = handle(async (req, res) => {
    const requests = await chatService.getRequests(req.user.id)
    res.status(200).send({ requests, currentUserId: req.user.id })
  })

  upload(req, res) {
    res.json({ url: req.file ? `/uploads/${req.file.filename}` : "" })
  }

  searchByText = handle(async (req, res) => {
    res.status(200).send({ users: await chatService.search(req.params.text) })
  })

  deleteChatById = handle(async (req, res) => {
    const result = await chatService.deleteConversation(req.user.id, req.params.id)
    res.status(200).send({ message: "Chat deleted", deletedCount: result.deletedCount })
  })

}

module.exports = new ChatController()

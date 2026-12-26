const groupService = require("../services/groupService")
const { HttpError } = require("../services/authService")
const { broadcastMessageReaction } = require("../services/socketBroadcastService")

const handle = (handler) => async (req, res, next) => {
  try {
    await handler(req, res)
  } catch (error) {
    if (error instanceof HttpError) return res.status(error.status).send({ error: error.message })
    next(error)
  }
}

class GroupController {
  getGroups = handle(async (req, res) => {
    res.status(200).send({ groups: await groupService.getGroups(req.user.id) })
  })

  createGroup = handle(async (req, res) => {
    const group = await groupService.create(req.body.name, req.body.members, req.user.id)
    res.status(201).send({ group })
  })

  getGroupById = handle(async (req, res) => {
    res.status(200).send({ group: await groupService.getById(req.params.id, req.user.id) })
  })

  upload(req, res) {
    res.json({ url: req.file ? `/uploads/${req.file.filename}` : "" })
  }

  getGroupMessagesById = handle(async (req, res) => {
    res.status(200).send({ messages: await groupService.getMessages(req.params.id, req.user.id) })
  })

  exit = handle(async (req, res) => {
    res.status(200).send(await groupService.exit(req.params.id, req.user.id))
  })

  toggleReaction = handle(async (req, res) => {
    const result = await groupService.toggleReaction(
      req.params.messageId,
      req.params.id,
      req.user.id,
      req.body?.emoji,
    )
    try {
      await broadcastMessageReaction(req.params.messageId, req.user.id, req.params.id)
    } catch (error) {
      console.error("Reaction was saved but its realtime broadcast failed:", error)
    }
    res.status(200).send(result)
  })
}

module.exports = new GroupController()

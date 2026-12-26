const multer = require("multer")
const path = require("path")
const fs = require("fs")
const { randomUUID } = require("crypto")
const accountService = require("../services/accountService")
const { HttpError } = require("../services/authService")

const uploadDirectory = path.resolve(process.cwd(), "uploads")
if (!fs.existsSync(uploadDirectory)) fs.mkdirSync(uploadDirectory, { recursive: true })

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDirectory),
    filename: (req, file, cb) => {
      const filename = file.fieldname === "attachment"
        ? `encrypted-attachment-${randomUUID()}.bin`
        : `${file.fieldname}-${Date.now()}${path.extname(file.originalname)}`
      cb(null, filename)
    },
  }),
  limits: { fileSize: 25 * 1024 * 1024 },
})

const handle = (handler) => async (req, res, next) => {
  try {
    await handler(req, res)
  } catch (error) {
    if (error instanceof HttpError) return res.status(error.status).send({ error: error.message })
    next(error)
  }
}

class AccountController {
  uploadPic = handle(async (req, res) => {
    const url = await accountService.updatePicture(req.user.id, req.file?.filename)
    res.json({ url })
  })

  searchText = handle(async (req, res) => {
    res.status(200).send({ users: await accountService.search(req.params.text) })
  })

  getAccountById = handle(async (req, res) => {
    res.status(200).send({ user: await accountService.getById(req.params.id) })
  })

  getMyAccount = handle(async (req, res) => {
    res.status(200).send({ user: await accountService.getMe(req.user.id) })
  })

  registerEncryptionDevice = handle(async (req, res) => {
    await accountService.registerEncryptionDevice(
      req.user.id,
      req.body.deviceId,
      req.body.publicKey
    )
    res.status(201).send({ message: "Encryption device registered" })
  })

  removeEncryptionDevice = handle(async (req, res) => {
    await accountService.removeEncryptionDevice(req.user.id, req.params.deviceId)
    res.status(200).send({ message: "Encryption device revoked" })
  })

  updatePassword = handle(async (req, res) => {
    await accountService.updatePassword(req.user.id, req.body.currentPassword, req.body.newPassword)
    res.status(200).send({ message: "Password updated successfully" })
  })

  updateLogin = handle(async (req, res) => {
    await accountService.updateLogin(req.user.id, req.body.login)
    res.status(200).send({ message: "Login updated successfully" })
  })

  updateNameSurname = handle(async (req, res) => {
    await accountService.updateNameSurname(req.user.id, req.body.name, req.body.surname)
    res.status(200).send({ message: "User name/surname updated successfully" })
  })

  deletePic = handle(async (req, res) => {
    await accountService.deletePicture(req.user.id)
    res.status(200).send({ message: "Picture is removed" })
  })

  blockUserById = handle(async (req, res) => {
    await accountService.block(req.user.id, req.params.id)
    res.status(200).send({ message: "successfully blocked" })
  })

  checkBlocked = handle(async (req, res) => {
    const blocked = await accountService.isBlocked(req.user.id, req.params.id)
    res.status(200).send({ blocked })
  })

  unBlockUserById = handle(async (req, res) => {
    await accountService.unblock(req.user.id, req.params.id)
    res.status(200).send({ message: "success" })
  })
}

module.exports = { accountController: new AccountController(), upload }

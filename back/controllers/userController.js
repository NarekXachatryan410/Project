const { AuthService, HttpError } = require("../services/authService")

const handle = (handler) => async (req, res, next) => {
  try {
    await handler(req, res)
  } catch (error) {
    if (error instanceof HttpError) {
      return res.status(error.status).send({ error: error.message })
    }
    next(error)
  }
}

class UserController {
  signup = handle(async (req, res) => {
    await AuthService.signup(req.body)
    res.status(201).send({ message: "User created, please verify your email", status: "ok" })
  })

  login = handle(async (req, res) => {
    const token = await AuthService.login(req.body.login, req.body.password)
    res.status(200).send({ message: "user found", status: "ok", token })
  })

  verify(req, res) {
    res.json({ status: "ok", payload: req.user })
  }

  logout(req, res) {
    res.status(200).send({ message: "Logged out successfully" })
  }

  passwordResetByEmail = handle(async (req, res) => {
    await AuthService.passwordResetByEmail(req.body.email)
    res.status(200).send({ message: "Verification code sent" })
  })

  verifyResetCode = handle(async (req, res) => {
    const token = await AuthService.verifyResetCode(req.body.code)
    res.status(200).send({ message: "Code verified, logged in", token })
  })

  resetPassword = handle(async (req, res) => {
    await AuthService.resetPassword(req.user.id, req.body.password)
    res.status(200).send({ message: "Password updated successfully", success: "ok" })
  })

  getUsers = handle(async (req, res) => {
    const users = await AuthService.getUsers()
    res.status(200).send({ users })
  })

  verifyEmail = handle(async (req, res) => {
    await AuthService.verifyEmail(req.body.email, req.body.code)
    res.status(200).send({ message: "Email verified successfully", status: "ok" })
  })

  resendCode = handle(async (req, res) => {
    await AuthService.resendCode(req.body.email)
    res.status(200).send({ message: "New code sent successfully!" })
  })
}

module.exports = new UserController()

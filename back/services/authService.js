const bcrypt = require("bcrypt")
const jwt = require("jsonwebtoken")
const crypto = require("crypto")
const userRepository = require("../repositories/userRepository")
const emailService = require("./emailService")

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

class AuthService {
  createToken(user) {
    return jwt.sign(
      { id: user._id, name: user.name, surname: user.surname, login: user.login, picture: user.picture },
      process.env.JWT_SECRET,
      { expiresIn: "2h" }
    )
  }

  async signup(data) {
    const { name, surname, login, email, password } = data
    if (!name || !surname || !login || !password || !email) {
      throw new HttpError(400, "Please fill all fields")
    }
    if (!email.includes("@")) throw new HttpError(403, "Invalid email format")

    const existing = await userRepository.findByCredentialsIdentity(login, email)
    if (existing) throw new HttpError(403, "Username or email already exists")

    const resetCode = Math.floor(100000 + Math.random() * 900000).toString()
    const resetCodeExpiry = new Date(Date.now() + 10 * 60 * 1000)
    const user = await userRepository.create({
      name,
      surname,
      login,
      email,
      password: await bcrypt.hash(password, 10),
      isVerified: false,
      resetCode,
      resetCodeExpiry,
    })

    await emailService.send(
      email,
      "Verify your account",
      `<h2>Welcome, ${name}!</h2><p>Verification code:</p><h1>${resetCode}</h1><p>Expires in 10 minutes.</p>`
    )
    return user
  }

  async login(login, password) {
    if (!login || !password) throw new HttpError(400, "Please fill all fields")
    const user = await userRepository.findByLoginOrEmail(login)
    if (!user || !(await bcrypt.compare(password, user.password))) {
      throw new HttpError(400, "Incorrect credentials")
    }
    if (!user.isVerified) throw new HttpError(403, "Email is not verified")
    return this.createToken(user)
  }

  async resendCode(email) {
    if (!email) throw new HttpError(400, "Email is required")
    const user = await userRepository.findByEmail(email)
    if (!user) throw new HttpError(404, "User not found")
    const resetCode = crypto.randomBytes(3).toString("hex").toUpperCase()
    const resetCodeExpiry = new Date(Date.now() + 10 * 60 * 1000)
    await userRepository.updateByEmail(email, { $set: { resetCode, resetCodeExpiry } })
    await emailService.send(email, "Your New Verification Code", `<h1>${resetCode}</h1>`)
  }

  async verifyEmail(email, code) {
    if (!email || !code) throw new HttpError(400, "Email and code required")
    const user = await userRepository.findByEmail(email)
    if (!user) throw new HttpError(404, "User not found")
    if (user.isVerified) throw new HttpError(400, "User already verified")
    if (user.resetCode !== code) throw new HttpError(400, "Invalid verification code")
    if (!user.resetCodeExpiry || Date.now() > user.resetCodeExpiry.getTime()) {
      await userRepository.deleteByEmail(email)
      throw new HttpError(400, "Code has expired, please sign up again")
    }
    user.isVerified = true
    await userRepository.save(user)
    await userRepository.updateByEmail(email, { $unset: { resetCode: "", resetCodeExpiry: "" } })
  }

  async passwordResetByEmail(email) {
    if (!email || !email.trim()) throw new HttpError(400, "Please provide your email")
    if (!email.includes("@")) throw new HttpError(403, "Invalid email format")
    const user = await userRepository.findByEmail(email)
    if (!user) throw new HttpError(404, "User not found")
    const resetCode = crypto.randomBytes(4).toString("hex").toUpperCase()
    const resetCodeExpiry = new Date(Date.now() + 10 * 60 * 1000)
    await userRepository.updateByEmail(email, { $set: { resetCode, resetCodeExpiry } })
    await emailService.send(email, "Your One-Time Login Code", `<h1>${resetCode}</h1><p>Expires in 10 minutes.</p>`)
  }

  async verifyResetCode(code) {
    if (!code || !code.trim()) throw new HttpError(400, "Please provide the code")
    const user = await userRepository.findByResetCode(code)
    if (!user) throw new HttpError(404, "Invalid code")
    if (!user.resetCodeExpiry || Date.now() > user.resetCodeExpiry.getTime()) {
      throw new HttpError(400, "Code has expired")
    }
    await userRepository.updateByEmail(user.email, { $unset: { resetCode: "", resetCodeExpiry: "" } })
    return this.createToken(user)
  }

  async resetPassword(id, password) {
    if (!password) throw new HttpError(400, "Please fill the field")
    await userRepository.updateById(id, { $set: { password: await bcrypt.hash(password, 10) } })
  }

  getUsers() {
    return userRepository.findAll()
  }
}

module.exports = { AuthService: new AuthService(), HttpError }

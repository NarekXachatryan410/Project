const bcrypt = require("bcrypt")
const userRepository = require("../repositories/userRepository")
const blockRepository = require("../repositories/blockRepository")
const { HttpError } = require("./authService")

class AccountService {
  async updatePicture(id, filename) {
    if (!filename) throw new HttpError(400, "No file uploaded")
    const user = await userRepository.updateById(id, { picture: `/uploads/${filename}` })
    if (!user) throw new HttpError(404, "User not found")
    return user.picture
  }

  search(text) {
    return userRepository.searchByName(text)
  }

  async getById(id) {
    const user = await userRepository.findById(id)
    if (!user) throw new HttpError(404, "User not found")
    return user
  }

  getMe(id) {
    return userRepository.findById(id)
  }

  async updatePassword(id, currentPassword, newPassword) {
    if (!currentPassword || !newPassword) throw new HttpError(400, "Please fill all the fields")
    const user = await userRepository.findById(id)
    if (!user || !(await bcrypt.compare(currentPassword, user.password))) {
      throw new HttpError(400, "Incorrect password")
    }
    await userRepository.updateById(id, { $set: { password: await bcrypt.hash(newPassword, 10) } })
  }

  updateLogin(id, login) {
    if (!login) throw new HttpError(400, "Login is required")
    return userRepository.updateById(id, { $set: { login } })
  }

  async updateNameSurname(id, name, surname) {
    const user = await userRepository.findById(id)
    if (!user) throw new HttpError(404, "User not found")
    if (name) user.name = name
    if (surname) user.surname = surname
    await userRepository.save(user)
  }

  async deletePicture(id) {
    const user = await userRepository.findById(id)
    if (!user) throw new HttpError(404, "User not found")
    user.picture = ""
    await userRepository.save(user)
  }

  async block(blockedBy, blockedTo) {
    if (await blockRepository.findByUsers(blockedBy, blockedTo)) {
      throw new HttpError(403, "You already blocked this user")
    }
    await blockRepository.create(blockedBy, blockedTo)
  }

  async isBlocked(blockedBy, blockedTo) {
    return Boolean(await blockRepository.findByUsers(blockedBy, blockedTo))
  }

  unblock(blockedBy, blockedTo) {
    return blockRepository.delete(blockedBy, blockedTo)
  }
}

module.exports = new AccountService()

const bcrypt = require("bcrypt")
const { createPublicKey } = require("crypto")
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

  async registerEncryptionDevice(userId, deviceId, publicKey) {
    if (
      typeof deviceId !== "string" ||
      !/^[A-Za-z0-9_-]{16,64}$/.test(deviceId) ||
      typeof publicKey !== "string" ||
      publicKey.length > 4096
    ) {
      throw new HttpError(400, "Invalid encryption device")
    }

    let importedKey
    try {
      importedKey = createPublicKey({
        key: Buffer.from(publicKey, "base64"),
        format: "der",
        type: "spki",
      })
    } catch {
      throw new HttpError(400, "Invalid encryption public key")
    }

    if (
      importedKey.asymmetricKeyType !== "rsa" ||
      (importedKey.asymmetricKeyDetails?.modulusLength || 0) < 2048
    ) {
      throw new HttpError(400, "Encryption keys must be RSA 2048-bit or stronger")
    }

    const result = await userRepository.registerEncryptionDevice(
      userId,
      deviceId,
      publicKey,
      5
    )
    if (result.missingUser) throw new HttpError(404, "User not found")
    if (result.keyConflict) throw new HttpError(409, "Encryption device key conflict")
    if (result.limitReached) throw new HttpError(409, "Maximum number of encryption devices reached")
  }

  async removeEncryptionDevice(userId, deviceId) {
    if (typeof deviceId !== "string" || !/^[A-Za-z0-9_-]{16,64}$/.test(deviceId)) {
      throw new HttpError(400, "Invalid encryption device")
    }
    await userRepository.removeEncryptionDevice(userId, deviceId)
  }

  async updatePassword(id, currentPassword, newPassword) {
    if (!currentPassword || !newPassword) throw new HttpError(400, "Please fill all the fields")
    const user = await userRepository.findByIdWithPassword(id)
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

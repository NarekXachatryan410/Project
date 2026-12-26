const { User } = require("../schemas/schema")

class UserRepository {
  findById(id) {
    return User.findById(id).select("name surname login picture isVerified encryptionDevices")
  }

  findByIdWithPassword(id) {
    return User.findById(id).select("+password")
  }

  findByEmail(email) {
    return User.findOne({ email })
  }

  findByLogin(login) {
    return User.findOne({ login })
  }

  findByLoginOrEmail(login) {
    return User.findOne(login.includes("@") ? { email: login } : { login }).select("+password")
  }

  findByCredentialsIdentity(login, email) {
    return User.findOne({ $or: [{ login }, { email }] })
  }

  findByResetCode(code) {
    return User.findOne({ resetCode: code })
  }

  findAll() {
    return User.find({}).select("name surname login picture encryptionDevices")
  }

  searchByName(text) {
    return User.find({ name: { $regex: new RegExp(`^${text}`, "i") } })
      .select("name surname login picture encryptionDevices")
  }

  create(data) {
    return User.create(data)
  }

  updateById(id, update) {
    return User.findByIdAndUpdate(id, update, { new: true })
  }

  updateByEmail(email, update) {
    return User.updateOne({ email }, update)
  }

  registerEncryptionDevice(userId, deviceId, publicKey, maximumDevices) {
    return this._registerEncryptionDevice(userId, deviceId, publicKey, maximumDevices)
  }

  removeEncryptionDevice(userId, deviceId) {
    return User.updateOne(
      { _id: userId },
      { $pull: { encryptionDevices: { deviceId } } }
    )
  }

  async _registerEncryptionDevice(userId, deviceId, publicKey, maximumDevices) {
    const user = await User.findById(userId).select("encryptionDevices")
    if (!user) return { missingUser: true }

    const existingIndex = user.encryptionDevices.findIndex((device) => device.deviceId === deviceId)
    if (existingIndex >= 0) {
      const existing = user.encryptionDevices[existingIndex]
      if (existing.publicKey !== publicKey) return { keyConflict: true }
      return { registered: true }
    }

    const updated = await User.findOneAndUpdate(
      {
        _id: userId,
        "encryptionDevices.deviceId": { $ne: deviceId },
        $expr: {
          $lt: [
            { $size: { $ifNull: ["$encryptionDevices", []] } },
            maximumDevices,
          ],
        },
      },
      { $push: { encryptionDevices: { deviceId, publicKey } } }
    )
    if (updated) return { registered: true }

    const current = await User.findById(userId).select("encryptionDevices")
    const currentDevice = current?.encryptionDevices.find((device) => device.deviceId === deviceId)
    if (currentDevice) {
      return currentDevice.publicKey === publicKey
        ? { registered: true }
        : { keyConflict: true }
    }
    return { limitReached: true }
  }

  deleteByEmail(email) {
    return User.deleteOne({ email })
  }

  save(user) {
    return user.save()
  }
}

module.exports = new UserRepository()

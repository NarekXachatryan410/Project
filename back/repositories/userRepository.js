const { User } = require("../schemas/schema")

class UserRepository {
  findById(id) {
    return User.findById(id)
  }

  findByEmail(email) {
    return User.findOne({ email })
  }

  findByLogin(login) {
    return User.findOne({ login })
  }

  findByLoginOrEmail(login) {
    return User.findOne(login.includes("@") ? { email: login } : { login })
  }

  findByCredentialsIdentity(login, email) {
    return User.findOne({ $or: [{ login }, { email }] })
  }

  findByResetCode(code) {
    return User.findOne({ resetCode: code })
  }

  findAll() {
    return User.find({})
  }

  searchByName(text) {
    return User.find({ name: { $regex: new RegExp(`^${text}`, "i") } }).select("-password")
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

  deleteByEmail(email) {
    return User.deleteOne({ email })
  }

  save(user) {
    return user.save()
  }
}

module.exports = new UserRepository()

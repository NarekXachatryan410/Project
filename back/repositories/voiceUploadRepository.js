const { VoiceUpload } = require("../schemas/schema")

class VoiceUploadRepository {
  create(data) {
    return VoiceUpload.create(data)
  }

  findPending(id, ownerId) {
    return VoiceUpload.findOne({
      _id: id,
      ownerId,
      status: "pending",
      expiresAt: { $gt: new Date() },
    })
  }

  claim(id, ownerId) {
    return VoiceUpload.findOneAndUpdate(
      {
        _id: id,
        ownerId,
        status: "pending",
        expiresAt: { $gt: new Date() },
      },
      { $set: { status: "claimed" } },
      { new: true },
    )
  }

  release(id, ownerId) {
    return VoiceUpload.findOneAndUpdate(
      { _id: id, ownerId, status: "claimed" },
      { $set: { status: "pending" } },
      { new: true },
    )
  }

  cancelPending(id, ownerId) {
    return VoiceUpload.findOneAndDelete({
      _id: id,
      ownerId,
      status: "pending",
      expiresAt: { $gt: new Date() },
    })
  }

  deleteById(id) {
    return VoiceUpload.findByIdAndDelete(id)
  }

  findExpired(now = new Date()) {
    return VoiceUpload.find({ expiresAt: { $lte: now } })
  }

  existsByStorageKey(storageKey) {
    return VoiceUpload.exists({ storageKey })
  }
}

module.exports = new VoiceUploadRepository()

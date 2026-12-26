const { Blocks } = require("../schemas/schema")

class BlockRepository {
  findByUsers(blockedBy, blockedTo) {
    return Blocks.findOne({ blockedBy, blockedTo })
  }

  create(blockedBy, blockedTo) {
    return Blocks.create({ blockedBy, blockedTo })
  }

  delete(blockedBy, blockedTo) {
    return Blocks.deleteOne({ blockedBy, blockedTo })
  }
}

module.exports = new BlockRepository()

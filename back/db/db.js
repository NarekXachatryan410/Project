const mongoose = require("mongoose")

const connect = async (uri = process.env.DATABASE) => {
  if (!uri) throw new Error("DATABASE is not configured")

  await mongoose.connect(uri)
  console.log("DB CONNECTED")
  return mongoose.connection
}

const disconnect = () => mongoose.disconnect()

module.exports = { connect, disconnect }
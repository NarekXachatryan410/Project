const { Schema, model } = require("mongoose");

const userSchema = new Schema({
  name: String,
  surname: String,
  login: String,
  password: { type: String, select: false },
  picture: { type: String, default: "" },
  email: { type: String, default: "" },
  isVerified: { type: Boolean, default: false },
  resetCode: String,
  resetCodeExpiry: Date,
  encryptionDevices: [{
    deviceId: { type: String, required: true },
    publicKey: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
  }],
});

userSchema.index({login: 1, email: -1 })

const messageSchema = new Schema(
  {
    from: { type: Schema.Types.ObjectId, ref: "User" },
    to: { type: Schema.Types.ObjectId, ref: "User" },
    conversationId: { type: Schema.Types.ObjectId, ref: "DirectConversation", index: true },
    ciphertext: { type: String, required: true },
    iv: { type: String, required: true },
    encryptedKeys: [{
      userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
      deviceId: { type: String, required: true },
      encryptedKey: { type: String, required: true },
    }],
    attachment: String,
    attachmentIv: String,
    read: Boolean,
  },
  { timestamps: true }
);

const directConversationSchema = new Schema(
  {
    pairKey: { type: String, required: true, unique: true },
    participants: [{ type: Schema.Types.ObjectId, ref: "User", required: true }],
    requester: { type: Schema.Types.ObjectId, ref: "User" },
    recipient: { type: Schema.Types.ObjectId, ref: "User" },
    initialMessage: { type: Schema.Types.ObjectId, ref: "Message" },
    status: {
      type: String,
      enum: ["pending", "accepted", "rejected"],
      required: true,
    },
  },
  { timestamps: true }
);
directConversationSchema.index({ participants: 1, status: 1 });
directConversationSchema.index({ recipient: 1, status: 1 });
directConversationSchema.index({ requester: 1, status: 1 });

const groupSchema = new Schema({
  name: { type: String, required: true },
  image: {
    type: String,
    default: "https://default-group-image-url.com/default.png",
  },
  admin: { type: Schema.Types.ObjectId, ref: "User" },
  members: [{ type: Schema.Types.ObjectId, ref: "User" }],
});

const groupMessagesSchema = new Schema(
  {
    sender: { type: Schema.Types.ObjectId, ref: "User" },
    groupId: { type: Schema.Types.ObjectId, ref: "Group" },
    ciphertext: { type: String, required: true },
    iv: { type: String, required: true },
    encryptedKeys: [{
      userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
      deviceId: { type: String, required: true },
      encryptedKey: { type: String, required: true },
    }],
    attachment: String,
    attachmentIv: String,
    readBy: [{ type: Schema.Types.ObjectId, ref: "User" }],
  },
  { timestamps: true }
);

const blocksSchema = new Schema({
    blockedTo: { type: Schema.Types.ObjectId, ref: "User" },
    blockedBy: { type: Schema.Types.ObjectId, ref: "User" }
})

const User = model("User", userSchema);
const Message = model("Message", messageSchema);
const DirectConversation = model("DirectConversation", directConversationSchema);
const Group = model("Group", groupSchema);
const GroupMessage = model("GroupMessages", groupMessagesSchema);
const Blocks = model("Blocks", blocksSchema)
module.exports = { User, Message, DirectConversation, Group, GroupMessage, Blocks };

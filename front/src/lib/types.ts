export interface IMessage {
    _id: string
    from: string
    to: string
    ciphertext: string
    iv: string
    encryptedKeys: IEncryptedKeyEnvelope[]
    text?: string
    attachment?: string
    attachmentIv?: string
    attachmentName?: string
    attachmentType?: string
    type?: "text" | "voice"
    audioUrl?: string | null
    durationSeconds?: number | null
    replyToMessageId?: string | null
    replyTo?: IMessageReplyPreview | null
    reactions?: IMessageReaction[]
    decryptionError?: string
    createdAt: string
    read: boolean
    error?: string
}

export interface IMessageReaction {
    userId: string
    emoji: string
    createdAt?: string
}

export interface IMessageReplyPreview {
    id: string
    senderId: string | null
    senderName: string
    type: "text" | "voice"
    textSnippet: string | null
    durationSeconds: number | null
}

export interface IEncryptionDevice {
    deviceId: string
    publicKey: string
    createdAt?: string
}

export interface IEncryptedKeyEnvelope {
    userId: string
    deviceId: string
    encryptedKey: string
}

export interface IGroup {
    _id: string
    name: string
    description: string
    members: IUser[]
    image: string    
}

export interface IGroupMessage {
    _id?: string
    sender: IUser
    groupId: string
    ciphertext: string
    iv: string
    encryptedKeys: IEncryptedKeyEnvelope[]
    text?: string
    attachment?: string
    attachmentIv?: string
    attachmentName?: string
    attachmentType?: string
    type?: "text" | "voice"
    audioUrl?: string | null
    durationSeconds?: number | null
    replyToMessageId?: string | null
    replyTo?: IMessageReplyPreview | null
    reactions?: IMessageReaction[]
    decryptionError?: string
    readBy?: IUser[],
    createdAt?: string
}

export interface IUser {
    _id: string
    name: string
    surname: string
    login: string
    password?: string
    picture: string
    encryptionDevices?: IEncryptionDevice[]
}

export interface IOutletContext {
    user: IUser
    setUser: (user: IUser) => void
}

export interface IChatPreview {
  _id: string;
  from: IUser;
  to: IUser;
  ciphertext: string;
  iv: string;
  encryptedKeys: IEncryptedKeyEnvelope[];
  attachment?: string;
  attachmentIv?: string;
  createdAt: string;
  read: boolean;
}

export type DirectConversationStatus = "pending" | "accepted" | "rejected";

export interface IDirectConversation {
  _id: string;
  status: DirectConversationStatus;
  requester: string | null;
  recipient: string | null;
}

export interface IMessageRequest extends Omit<IDirectConversation, "requester" | "recipient"> {
  requester: IUser;
  recipient: IUser;
  initialMessage: IMessage | null;
}
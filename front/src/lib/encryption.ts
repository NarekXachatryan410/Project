import { Axios } from "../api/api";

export interface EncryptionDevice {
  deviceId: string;
  publicKey: string;
}

export interface EncryptedKeyEnvelope {
  userId: string;
  deviceId: string;
  encryptedKey: string;
}

export interface EncryptionIdentity {
  userId: string;
  deviceId: string;
  privateKey: CryptoKey;
}

export function getCurrentEncryptionDeviceId(userId: string) {
  return localStorage.getItem(`convo:encryption-device:${userId}`);
}

export interface EncryptedMessageFields {
  ciphertext: string;
  iv: string;
  encryptedKeys: EncryptedKeyEnvelope[];
  attachment?: string;
  attachmentIv?: string;
  audioUrl?: string | null;
  durationSeconds?: number | null;
  type?: "text" | "voice";
}

export interface MessageReplyPreview {
  id: string;
  senderId: string;
  senderName: string;
  type: "text" | "voice";
  textSnippet: string;
  durationSeconds: number | null;
}

export interface MessageContent {
  text: string;
  attachmentName?: string;
  attachmentType?: string;
  replyTo?: MessageReplyPreview;
}

export class MissingMessageKeyError extends Error {
  constructor() {
    super("This message has no encryption key for the current browser.");
    this.name = "MissingMessageKeyError";
  }
}

interface StoredDeviceKey {
  deviceId: string;
  keyPair: CryptoKeyPair;
}

const databaseName = "convo-encryption";
const storeName = "device-keys";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const openKeyDatabase = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open local key storage"));
  });

const readStoredKey = async (key: string): Promise<StoredDeviceKey | undefined> => {
  const database = await openKeyDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, "readonly");
    const request = transaction.objectStore(storeName).get(key);
    request.onsuccess = () => resolve(request.result as StoredDeviceKey | undefined);
    request.onerror = () => reject(request.error || new Error("Could not read local encryption key"));
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => database.close();
  });
};

const storeKey = async (key: string, record: StoredDeviceKey) => {
  const database = await openKeyDatabase();
  return new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(storeName, "readwrite");
    transaction.objectStore(storeName).put(record, key);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error || new Error("Could not save local encryption key"));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error || new Error("Saving local encryption key was aborted"));
    };
  });
};

const encodeBase64 = (value: ArrayBuffer | Uint8Array) => {
  const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
};

const decodeBase64 = (value: string) => {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
};

const toArrayBuffer = (value: Uint8Array): ArrayBuffer => {
  const buffer = new ArrayBuffer(value.byteLength);
  new Uint8Array(buffer).set(value);
  return buffer;
};

const generateDeviceKeyPair = () =>
  crypto.subtle.generateKey(
    {
      name: "RSA-OAEP",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    false,
    ["encrypt", "decrypt"],
  );

export async function initializeEncryptionDevice(userId: string): Promise<EncryptionIdentity> {
  if (typeof crypto === "undefined" || !crypto.subtle || typeof indexedDB === "undefined") {
    throw new Error("This browser does not support secure message encryption");
  }

  const localStorageKey = `convo:encryption-device:${userId}`;
  let deviceId = localStorage.getItem(localStorageKey);
  let record: StoredDeviceKey | undefined;

  if (deviceId) {
    record = await readStoredKey(`${userId}:${deviceId}`);
    if (!record) {
      throw new Error("This device's encryption key is missing. Encrypted history cannot be recovered.");
    }
  } else {
    deviceId = crypto.randomUUID();
    record = { deviceId, keyPair: await generateDeviceKeyPair() };
    await storeKey(`${userId}:${deviceId}`, record);
    localStorage.setItem(localStorageKey, deviceId);
  }

  const publicKey = encodeBase64(await crypto.subtle.exportKey("spki", record.keyPair.publicKey));
  await Axios.post("/account/encryption-devices", { deviceId, publicKey });

  return { userId, deviceId, privateKey: record.keyPair.privateKey };
}

const importEncryptionPublicKey = (publicKey: string) =>
  crypto.subtle.importKey(
    "spki",
    toArrayBuffer(decodeBase64(publicKey)),
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["encrypt"],
  );

const importMessageKey = (rawKey: Uint8Array) =>
  crypto.subtle.importKey("raw", toArrayBuffer(rawKey), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);

const wrapMessageKey = async (rawKey: ArrayBuffer, device: EncryptionDevice) => {
  const publicKey = await importEncryptionPublicKey(device.publicKey);
  return encodeBase64(await crypto.subtle.encrypt({ name: "RSA-OAEP" }, publicKey, rawKey));
};

const encryptContent = async (
  key: CryptoKey,
  content: MessageContent,
  associatedData: string,
) => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(associatedData) },
    key,
    encoder.encode(JSON.stringify(content)),
  );
  return { ciphertext: encodeBase64(ciphertext), iv: encodeBase64(iv) };
};

export async function encryptMessage(
  text: string,
  file: File | null,
  recipients: Array<{ userId: string; devices: EncryptionDevice[] }>,
  identity: EncryptionIdentity,
  associatedData: string,
  replyTo?: MessageReplyPreview | null,
) {
  const uniqueDevices = new Map<string, { userId: string; device: EncryptionDevice }>();
  for (const recipient of recipients) {
    if (!recipient.devices.length) {
      throw new Error("Every chat member must open the app once to enable encrypted messaging.");
    }
    for (const device of recipient.devices) {
      uniqueDevices.set(`${recipient.userId}:${device.deviceId}`, {
        userId: recipient.userId,
        device,
      });
    }
  }
  if (!uniqueDevices.size || uniqueDevices.size > 200) {
    throw new Error("This conversation has an unsupported number of encryption devices.");
  }
  if (!uniqueDevices.has(`${identity.userId}:${identity.deviceId}`)) {
    throw new Error("This device is not included in the conversation's encryption keys.");
  }

  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
    "encrypt",
    "decrypt",
  ]);
  const { ciphertext, iv } = await encryptContent(
    key,
    {
      text,
      attachmentName: file?.name,
      attachmentType: file?.type,
      ...(replyTo ? { replyTo } : {}),
    },
    associatedData,
  );
  const encryptedKeys = await Promise.all(
    Array.from(uniqueDevices.values()).map(async ({ userId, device }) => ({
      userId,
      deviceId: device.deviceId,
      encryptedKey: await wrapMessageKey(await crypto.subtle.exportKey("raw", key), device),
    })),
  );

  let encryptedAttachment: ArrayBuffer | undefined;
  let attachmentIv: string | undefined;
  if (file) {
    const ivBytes = crypto.getRandomValues(new Uint8Array(12));
    encryptedAttachment = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: ivBytes, additionalData: encoder.encode(`${associatedData}:attachment`) },
      key,
      await file.arrayBuffer(),
    );
    attachmentIv = encodeBase64(ivBytes);
  }

  return { ciphertext, iv, encryptedKeys, encryptedAttachment, attachmentIv };
}

const unwrapMessageKey = async (
  message: EncryptedMessageFields,
  userId: string,
  identity: EncryptionIdentity,
) => {
  const envelope = message.encryptedKeys.find(
    (item) => item.userId === userId && item.deviceId === identity.deviceId,
  );
  if (!envelope) {
    throw new MissingMessageKeyError();
  }
  const rawKey = await crypto.subtle.decrypt(
    { name: "RSA-OAEP" },
    identity.privateKey,
    toArrayBuffer(decodeBase64(envelope.encryptedKey)),
  );
  return importMessageKey(new Uint8Array(rawKey));
};

export async function decryptMessageContent(
  message: EncryptedMessageFields,
  userId: string,
  identity: EncryptionIdentity,
  associatedData: string,
): Promise<MessageContent> {
  const key = await unwrapMessageKey(message, userId, identity);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: toArrayBuffer(decodeBase64(message.iv)), additionalData: encoder.encode(associatedData) },
    key,
    toArrayBuffer(decodeBase64(message.ciphertext)),
  );
  return JSON.parse(decoder.decode(plaintext)) as MessageContent;
}

export async function decryptAttachment(
  message: EncryptedMessageFields,
  key: CryptoKey,
  associatedData: string,
  contentType: string,
) {
  const attachmentUrl = message.attachment || message.audioUrl;
  if (!attachmentUrl || !message.attachmentIv) return undefined;
  const baseUrl = import.meta.env.VITE_BASE || "http://localhost:4002";
  const token = localStorage.getItem("token");
  const response = await fetch(`${baseUrl}${attachmentUrl}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) throw new Error("Could not download encrypted attachment");
  const encryptedFile = await response.arrayBuffer();
  const plaintext = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: toArrayBuffer(decodeBase64(message.attachmentIv)),
      additionalData: encoder.encode(`${associatedData}:attachment`),
    },
    key,
    encryptedFile,
  );
  return URL.createObjectURL(new Blob([plaintext], { type: contentType || "application/octet-stream" }));
}

export async function decryptMessage(
  message: EncryptedMessageFields,
  userId: string,
  identity: EncryptionIdentity,
  associatedData: string,
) {
  const key = await unwrapMessageKey(message, userId, identity);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: toArrayBuffer(decodeBase64(message.iv)), additionalData: encoder.encode(associatedData) },
    key,
    toArrayBuffer(decodeBase64(message.ciphertext)),
  );
  const content = JSON.parse(decoder.decode(plaintext)) as MessageContent;
  const attachment = await decryptAttachment(message, key, associatedData, content.attachmentType || "");
  return { ...content, attachment };
}

export async function reencryptMessageText(
  message: EncryptedMessageFields,
  userId: string,
  identity: EncryptionIdentity,
  text: string,
  associatedData: string,
) {
  const key = await unwrapMessageKey(message, userId, identity);
  const oldContent = await decryptMessageContent(message, userId, identity, associatedData);
  const encrypted = await encryptContent(
    key,
    { ...oldContent, text },
    associatedData,
  );
  return { ciphertext: encrypted.ciphertext, iv: encrypted.iv };
}

export function directMessageContext(userId: string, peerId: string) {
  return `convo-v1:direct:${[userId, peerId].sort().join(":")}`;
}

export function groupMessageContext(groupId: string) {
  return `convo-v1:group:${groupId}`;
}

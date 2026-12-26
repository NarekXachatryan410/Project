import { useEffect, useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Axios } from "../api/api";
import { Send, Image as ImageIcon, ArrowLeft, LockKeyhole } from "lucide-react";
import type { IUser, IGroupMessage, IGroup } from "../lib/types";
import { useParams, useNavigate } from "react-router-dom";
import { io, type Socket } from "socket.io-client";
import {
  decryptMessage,
  encryptMessage,
  groupMessageContext,
  initializeEncryptionDevice,
  reencryptMessageText,
  type EncryptionIdentity,
} from "../lib/encryption";

export default function GroupPage() {
  const { id: groupId } = useParams<{ id: string }>();
  const [messages, setMessages] = useState<IGroupMessage[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [group, setGroup] = useState<IGroup | null>(null);
  const [currentUser, setCurrentUser] = useState<IUser | null>(null);
  const [identity, setIdentity] = useState<EncryptionIdentity | null>(null);
  const [attachment, setAttachment] = useState<File | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    messageId: string | null;
  } | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const socketRef = useRef<Socket | null>(null);
  const navigate = useNavigate();
  const [toast, setToast] = useState<string | null>(null);
  const attachmentUrlsRef = useRef<string[]>([]);

  // Initialize keys, load the encrypted conversation, and connect an authenticated socket.
  useEffect(() => {
    if (!groupId) return;
    let cancelled = false;
    let socket: Socket | null = null;
    const initialize = async () => {
      try {
        const [meRes, groupRes, messagesRes] = await Promise.all([
          Axios.get("/account/me"),
          Axios.get(`/groups/${groupId}`),
          Axios.get(`/groups/${groupId}/messages`),
        ]);
        const me = meRes.data.user as IUser;
        const loadedGroup = groupRes.data.group as IGroup;
        const deviceIdentity = await initializeEncryptionDevice(me._id);
        const context = groupMessageContext(groupId);
        const decryptedMessages = await Promise.all(
          (messagesRes.data.messages as IGroupMessage[]).map(async (message) => {
            try {
              const content = await decryptMessage(
                message,
                me._id,
                deviceIdentity,
                context,
              );
              if (content.attachment) attachmentUrlsRef.current.push(content.attachment);
              return { ...message, ...content };
            } catch (error) {
              console.error("Could not decrypt group message:", error);
              return {
                ...message,
                text: "Unable to decrypt this message on this device.",
                decryptionError: "No valid encryption key is available on this device.",
              };
            }
          }),
        );
        if (cancelled) {
          decryptedMessages.forEach((message) => {
            if (message.attachment?.startsWith("blob:")) URL.revokeObjectURL(message.attachment);
          });
          return;
        }
        setCurrentUser(me);
        setGroup(loadedGroup);
        setIdentity(deviceIdentity);
        setMessages(decryptedMessages);

        const token = localStorage.getItem("token");
        const activeSocket = io(import.meta.env.VITE_SOCKET_URL || "http://localhost:4010", {
          withCredentials: true,
          transports: ["websocket"],
          auth: { token },
        });
        socket = activeSocket;
        socketRef.current = activeSocket;
        activeSocket.on("connect", () => {
          activeSocket.emit("join_group", groupId);
        });
        const decryptIncoming = async (message: IGroupMessage) => {
          if (message.groupId.toString() !== groupId) return;
          try {
            const content = await decryptMessage(message, me._id, deviceIdentity, context);
            if (content.attachment) attachmentUrlsRef.current.push(content.attachment);
            setMessages((previous) =>
              previous.some((item) => item._id === message._id)
                ? previous.map((item) =>
                    item._id === message._id ? { ...message, ...content } : item,
                  )
                : [...previous, { ...message, ...content }],
            );
          } catch (error) {
            console.error("Could not decrypt realtime group message:", error);
            setMessages((previous) => [
              ...previous,
              {
                ...message,
                text: "Unable to decrypt this message on this device.",
                decryptionError: "No valid encryption key is available on this device.",
              },
            ]);
          }
        };
        activeSocket.on("receive_group_message", (message: IGroupMessage) => void decryptIncoming(message));
        activeSocket.on("group_message_edited", (message: IGroupMessage) => void decryptIncoming(message));
        activeSocket.on("group_message_deleted", ({ id: messageId }) => {
          setMessages((previous) => previous.filter((message) => message._id !== messageId));
        });
        activeSocket.on("socket_error", (data: { error: string }) => setToast(data.error));
        activeSocket.on("connect_error", (error) => setToast(error.message));
      } catch (err) {
        console.error(err);
        setToast(err instanceof Error ? err.message : "Could not load encrypted group");
      }
    };

    void initialize();
    return () => {
      cancelled = true;
      socket?.disconnect();
      socketRef.current = null;
      attachmentUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      attachmentUrlsRef.current = [];
    };
  }, [groupId]);

  // ---------------- AUTO SCROLL ----------------
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // ---------------- ATTACHMENT UPLOAD ----------------
  const uploadAttachment = async (file: Blob) => {
    const formData = new FormData();
    formData.append("attachment", file, "encrypted-attachment.bin");
    try {
      const res = await Axios.patch("/groups/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      return res.data.url;
    } catch (err) {
      console.error(err);
      return null;
    }
  };

  const isMine = (msg: IGroupMessage) => msg.sender._id === currentUser?._id;

  // ---------------- SEND / EDIT MESSAGE ----------------
  const handleSendMessage = async () => {
    if (!newMessage.trim() && !attachment) return;
    if (!currentUser || !groupId || !identity || !group) return;
    try {
      const encrypted = await encryptMessage(
        newMessage.trim(),
        attachment,
        group.members.map((member) => ({
          userId: member._id,
          devices: member.encryptionDevices || [],
        })),
        identity,
        groupMessageContext(groupId),
      );
      let attachmentPath = "";
      if (encrypted.encryptedAttachment) {
        const uploadedPath = await uploadAttachment(
          new Blob([encrypted.encryptedAttachment], { type: "application/octet-stream" }),
        );
        if (!uploadedPath) return;
        attachmentPath = uploadedPath;
      }
      socketRef.current?.emit("send_group_message", {
        groupId,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        encryptedKeys: encrypted.encryptedKeys,
        attachment: attachmentPath,
        attachmentIv: encrypted.attachmentIv || "",
      });
      setNewMessage("");
      setAttachment(null);
    } catch (error) {
      console.error("Could not encrypt or send group message:", error);
      setToast(error instanceof Error ? error.message : "Could not send encrypted message");
    }
  };

  // ---------------- DELETE MESSAGE ----------------
  const handleDelete = (id: string) => {
    if (!groupId) return;
    socketRef.current?.emit("delete_group_message", { id, groupId });
    setMessages((prev) => prev.filter((msg) => msg._id !== id));
    setContextMenu(null);
  };

  // ---------------- START EDITING ----------------
  const handleEdit = (id: string) => {
    const msg = messages.find((message) => message._id === id);
    if (!msg?.text || msg.decryptionError) return;
    setEditingMsgId(id);
    setNewMessage(msg.text);
  };

  const saveEdit = async () => {
    if (!editingMsgId) return;
    const msg = messages.find((m) => m._id === editingMsgId);
    if (!msg || !currentUser || !identity || !groupId) return;
    try {
      const encrypted = await reencryptMessageText(
        msg,
        currentUser._id,
        identity,
        newMessage,
        groupMessageContext(groupId),
      );
      socketRef.current?.emit("edit_group_message", {
        _id: msg._id,
        groupId,
        ...encrypted,
      });
      setEditingMsgId(null);
      setNewMessage("");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Could not edit encrypted message");
    }
  };

  const handleCopyMessage = async (msgId: string) => {
    const msg = messages.find((message) => message._id == msgId);
    if (!msg?.text || msg.decryptionError) return;
    await navigator.clipboard.writeText(msg.text);
    setToast("Copied To Clipboard");
    setTimeout(() => {
      setToast(null);
    }, 1900);
    setContextMenu(null);
  };

  const handleAttachmentClick = () => fileInputRef.current?.click();
  const handleAttachmentChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) setAttachment(e.target.files[0]);
  };
  const removeAttachment = () => setAttachment(null);

  return (
    <div className="flex flex-col h-screen bg-[#ECE5DD]">
      {/* Header */}
      <header className="bg-green-600 text-white px-6 py-4 shadow-md flex flex-col gap-1 sticky top-0 z-10">
        <button
          onClick={() => navigate(-1)}
          className="p-2 rounded-full hover:bg-green-700 transition shadow-md w-9"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h2 className="text-xl font-bold">{group?.name || "Loading..."}</h2>
        <span className="flex items-center gap-1 text-sm opacity-90">
          <LockKeyhole size={13} /> End-to-end encrypted · {group?.members?.length || 0} members
        </span>
      </header>
      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-6 space-y-4 bg-[#F8F8F8]">
        {messages.map((msg) => {
          const mine = isMine(msg);
          return (
            <motion.div
              key={msg._id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className={`flex flex-col max-w-[70%] ${
                mine ? "ml-auto items-end" : "mr-auto items-start"
              }`}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (mine && msg._id) {
                  setContextMenu({ x: e.pageX, y: e.pageY, messageId: msg._id });
                }
              }}
            >
              {/* Sender info */}
              {!mine && (
                <div className="flex items-center gap-2 mb-1">
                  <img
                    src={
                      msg.sender.picture
                        ? import.meta.env.VITE_BASE + msg.sender.picture
                        : import.meta.env.VITE_DEFAULT_PIC
                    }
                    className="w-6 h-6 rounded-full object-cover cursor-pointer"
                    onClick={() =>
                      navigate("/profile/account/" + msg.sender._id)
                    }
                  />
                  <span className="text-xs text-gray-500">
                    {msg.sender.name} {msg.sender.surname}
                  </span>
                </div>
              )}

              {/* Message bubble */}
              <div
                className={`rounded-2xl p-4 shadow-md break-words ${
                  mine
                    ? "bg-green-500 text-white rounded-br-none"
                    : "bg-white text-gray-800 rounded-bl-none"
                }`}
              >
                <p>{msg.decryptionError || msg.text}</p>
                {msg.attachment && !msg.decryptionError && msg.attachmentType?.startsWith("image/") && (
                  <img
                    src={msg.attachment}
                    alt={msg.attachmentName || "Encrypted attachment"}
                    className="cursor-pointer mt-2 w-56 h-56 object-cover rounded-lg shadow-sm"
                  />
                )}
                {msg.attachment && !msg.decryptionError && !msg.attachmentType?.startsWith("image/") && (
                  <a
                    href={msg.attachment}
                    download={msg.attachmentName || "attachment"}
                    className="mt-2 block text-sm underline"
                  >
                    Download {msg.attachmentName || "attachment"}
                  </a>
                )}
              </div>

              {/* Message meta */}
              <div className="flex items-center gap-2 mt-1 text-xs">
                <span className="text-gray-400">
                  {new Date(msg.createdAt || "").toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
            </motion.div>
          );
        })}
        <div ref={messagesEndRef}></div>
      </div>
      {/* Input */}
      <div className="p-4 border-t border-gray-300 bg-white flex items-center gap-2">
        {attachment && (
          <div className="flex items-center gap-2 bg-gray-100 p-2 rounded-lg shadow-sm">
            <span className="truncate max-w-xs">{attachment.name}</span>
            <button
              onClick={removeAttachment}
              className="text-gray-500 hover:text-gray-700"
            >
              ✖
            </button>
          </div>
        )}
        <button
          onClick={handleAttachmentClick}
          className="p-2 rounded-full hover:bg-gray-200 transition"
        >
          <ImageIcon className="w-6 h-6 text-gray-600" />
        </button>
        <input
          type="file"
          ref={fileInputRef}
          className="hidden"
          onChange={handleAttachmentChange}
        />
        <input
          type="text"
          maxLength={12000}
          value={newMessage}
          onChange={(e) => setNewMessage(e.target.value)}
          placeholder="Type a message..."
          className="flex-1 px-4 py-2 rounded-full border border-gray-300 focus:outline-none focus:ring-2 focus:ring-green-400"
          onKeyDown={(e) =>
            e.key === "Enter" &&
            (editingMsgId ? saveEdit() : handleSendMessage())
          }
        />
        <button
          onClick={editingMsgId ? saveEdit : handleSendMessage}
          className="bg-green-600 hover:bg-green-700 text-white p-3 rounded-full transition"
        >
          <Send size={20} />
        </button>
      </div>
      {/* Context Menu */}
      <AnimatePresence>
        {contextMenu && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: -4 }}
            transition={{ duration: 0.14 }}
            className="fixed z-[9999] w-52 bg-white/90 dark:bg-neutral-900/90 backdrop-blur-lg rounded-2xl border border-neutral-200/50 dark:border-neutral-700/40 shadow-[0_6px_30px_-4px_rgba(0,0,0,0.25)] overflow-hidden select-none"
            style={{ top: contextMenu.y, left: contextMenu.x }}
          >
            <button
              onClick={() => {
                handleDelete(contextMenu.messageId!);
                setContextMenu(null);
              }}
              className="w-full text-left px-4 py-3.5 text-sm font-medium flex items-center gap-3 hover:bg-red-500/10 hover:text-red-600 active:scale-[0.97]"
            >
              <span className="w-2 h-2 bg-red-500 rounded-full"></span>
              Delete Message
            </button>

            <button
              onClick={() => {
                handleEdit(contextMenu.messageId!);
                setContextMenu(null);
              }}
              className="w-full text-left px-4 py-3.5 text-sm font-medium flex items-center gap-3 hover:bg-blue-500/10 hover:text-blue-600 active:scale-[0.97]"
            >
              <span className="w-2 h-2 bg-blue-500 rounded-full"></span>
              Edit Message
            </button>

            <button
              onClick={() => {
                handleCopyMessage(contextMenu.messageId!);
                setContextMenu(null);
              }}
              className="w-full text-left px-4 py-3.5 text-sm font-medium flex items-center gap-3 hover:bg-blue-500/10 hover:text-blue-600 active:scale-[0.97]"
            >
              <span className="w-2 h-2 bg-green-500 rounded-full"></span>
              Copy Message
            </button>

            <button
              onClick={() => setContextMenu(null)}
              className="w-full text-left px-4 py-3.5 text-sm font-medium flex items-center gap-3 hover:bg-neutral-100/60 dark:hover:bg-neutral-800/60 active:scale-[0.97]"
            >
              <span className="w-2 h-2 bg-neutral-400 dark:bg-neutral-500 rounded-full"></span>
              Cancel
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 30 }}
            className="fixed bottom-12 left-1/2 -translate-x-1/2 bg-green-600 text-white px-6 py-3 rounded-2xl shadow-xl text-sm font-semibold"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

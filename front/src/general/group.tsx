import { useEffect, useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Axios } from "../api/api";
import { Send, Image as ImageIcon, ArrowLeft, Mic, X } from "lucide-react";
import type { IUser, IGroupMessage, IGroup, IMessageReplyPreview } from "../lib/types";
import { useParams, useNavigate } from "react-router-dom";
import { io, type Socket } from "socket.io-client";
import {
  decryptMessage,
  encryptMessage,
  groupMessageContext,
  initializeEncryptionDevice,
  MissingMessageKeyError,
  reencryptMessageText,
  type MessageReplyPreview,
  type EncryptionIdentity,
} from "../lib/encryption";
import { useVoiceRecorder } from "../hooks/useVoiceRecorder";
import MessageInteractions from "./MessageInteractions";
import ReplyQuote from "./ReplyQuote";
import { formatVoiceDuration } from "../lib/messageFormatting";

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
  const [replyingTo, setReplyingTo] = useState<IGroupMessage | null>(null);
  const [voiceSending, setVoiceSending] = useState(false);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const socketRef = useRef<Socket | null>(null);
  const navigate = useNavigate();
  const [toast, setToast] = useState<string | null>(null);
  const attachmentUrlsRef = useRef<string[]>([]);
  const messageRefs = useRef(new Map<string, HTMLDivElement>());
  const voiceRecorder = useVoiceRecorder();
  const typingStopTimerRef = useRef<number | null>(null);
  const typingUserTimersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    if (!voiceRecorder.recordingError) return;
    setToast(voiceRecorder.recordingError);
    const timer = window.setTimeout(() => setToast(null), 2500);
    return () => window.clearTimeout(timer);
  }, [voiceRecorder.recordingError]);

  // Initialize keys, load the encrypted conversation, and connect an authenticated socket.
  useEffect(() => {
    if (!groupId) return;
    let cancelled = false;
    let socket: Socket | null = null;
    const initialize = async () => {
      try {
        const meRes = await Axios.get("/account/me");
        const me = meRes.data.user as IUser;
        const deviceIdentity = await initializeEncryptionDevice(me._id);
        const [groupRes, messagesRes, updatedMeRes] = await Promise.all([
          Axios.get(`/groups/${groupId}`),
          Axios.get(`/groups/${groupId}/messages`),
          Axios.get("/account/me"),
        ]);
        const currentMe = updatedMeRes.data.user as IUser;
        const loadedGroup = groupRes.data.group as IGroup;
        const context = groupMessageContext(groupId);
        const decryptedMessages = await Promise.all(
          (messagesRes.data.messages as IGroupMessage[]).map(async (message) => {
            try {
              const content = await decryptMessage(
                message,
                currentMe._id,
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
                decryptionError: error instanceof MissingMessageKeyError
                  ? "This message was sent before this browser was registered for encrypted messages. It can only be read on a browser that already has its key."
                  : "This message could not be decrypted on this browser.",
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
        setCurrentUser(currentMe);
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
            const content = await decryptMessage(message, currentMe._id, deviceIdentity, context);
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
                decryptionError: error instanceof MissingMessageKeyError
                  ? "This message was sent before this browser was registered for encrypted messages. It can only be read on a browser that already has its key."
                  : "This message could not be decrypted on this browser.",
              },
            ]);
          }
        };
        activeSocket.on("receive_group_message", (message: IGroupMessage) => void decryptIncoming(message));
        activeSocket.on("group_message_edited", (message: IGroupMessage) => void decryptIncoming(message));
        activeSocket.on("group_message_deleted", ({ id: messageId }) => {
          setMessages((previous) => previous.filter((message) => message._id !== messageId));
        });
        activeSocket.on("message:reaction_updated", (update: {
          groupId: string;
          messageId: string;
          reactions: IGroupMessage["reactions"];
        }) => {
          if (update.groupId !== groupId) return;
          setMessages((previous) =>
            previous.map((message) =>
              message._id === update.messageId
                ? { ...message, reactions: update.reactions || [] }
                : message,
            ),
          );
        });
        activeSocket.on("group_typing", (update: { groupId: string; from: string; name: string; typing: boolean }) => {
          if (update.groupId !== groupId || update.from === me._id) return;
          setTypingUsers((previous) => {
            const next = { ...previous };
            if (update.typing) next[update.from] = update.name;
            else delete next[update.from];
            return next;
          });
          if (update.typing) {
            if (typingUserTimersRef.current[update.from]) {
              window.clearTimeout(typingUserTimersRef.current[update.from]);
            }
            typingUserTimersRef.current[update.from] = window.setTimeout(() => {
              setTypingUsers((previous) => {
                const next = { ...previous };
                delete next[update.from];
                return next;
              });
            }, 2200);
          }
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
      if (socketRef.current?.connected) {
        socketRef.current.emit("group_typing", { groupId, typing: false });
      }
      if (typingStopTimerRef.current) window.clearTimeout(typingStopTimerRef.current);
      Object.values(typingUserTimersRef.current).forEach((timer) => window.clearTimeout(timer));
      socket?.disconnect();
      socketRef.current = null;
      attachmentUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      attachmentUrlsRef.current = [];
    };
  }, [groupId]);

  // ---------------- AUTO SCROLL ----------------
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, typingUsers]);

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

  const createReplyPreview = (message: IGroupMessage): MessageReplyPreview => ({
    id: message._id || "",
    senderId: message.sender._id,
    senderName: message.sender._id === currentUser?._id
      ? "You"
      : [message.sender.name, message.sender.surname].filter(Boolean).join(" "),
    type: message.type === "voice" ? "voice" : "text",
    textSnippet: message.type === "voice" ? "" : (message.text || "").slice(0, 160),
    durationSeconds: message.durationSeconds ?? null,
  });

  const toggleReaction = async (messageId: string, emoji: string) => {
    if (!groupId) return;
    try {
      const response = await Axios.post(
        `/groups/${groupId}/messages/${messageId}/reactions`,
        { emoji },
      );
      setMessages((previous) =>
        previous.map((message) =>
          message._id === messageId
            ? { ...message, reactions: response.data.reactions }
            : message,
        ),
      );
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Could not update reaction");
    }
  };

  const jumpToMessage = (reply: IMessageReplyPreview | null | undefined) => {
    if (!reply) return;
    const target = messageRefs.current.get(reply.id);
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedMessageId(reply.id);
    window.setTimeout(() => setHighlightedMessageId(null), 1800);
  };

  const discardVoiceUpload = async (uploadId: string) => {
    try {
      await Axios.delete(`/api/messages/voice/${uploadId}`);
    } catch (error) {
      console.error("Could not remove an unused voice upload:", error);
    }
  };

  const refreshGroupEncryptionRoster = async () => {
    if (!groupId) throw new Error("Group is not ready");
    const response = await Axios.get(`/groups/${groupId}`);
    const latestGroup = response.data.group as IGroup;
    setGroup(latestGroup);
    return latestGroup;
  };

  const sendVoiceRecording = async (recording: {
    blob: Blob;
    durationSeconds: number;
    mimeType: string;
  }) => {
    if (!currentUser || !group || !groupId || !identity) return;
    let uploadId: string | null = null;
    setVoiceSending(true);
    try {
      const latestGroup = await refreshGroupEncryptionRoster();
      const sourceFile = new File(
        [recording.blob],
        `voice.${recording.mimeType.split("/")[1]?.split(";")[0] || "audio"}`,
        { type: recording.mimeType },
      );
      const encrypted = await encryptMessage(
        "",
        sourceFile,
        latestGroup.members.map((member) => ({
          userId: member._id,
          devices: member.encryptionDevices || [],
        })),
        identity,
        groupMessageContext(groupId),
        replyingTo ? createReplyPreview(replyingTo) : null,
      );
      if (!encrypted.encryptedAttachment || !encrypted.attachmentIv) {
        throw new Error("Could not encrypt the voice recording");
      }
      const formData = new FormData();
      formData.append(
        "audio",
        new Blob([encrypted.encryptedAttachment], { type: "application/octet-stream" }),
        "voice-message.bin",
      );
      formData.append("audioMimeType", recording.mimeType);
      formData.append("durationSeconds", String(recording.durationSeconds));
      const uploadResponse = await Axios.post("/api/messages/voice", formData);
      uploadId = uploadResponse.data.uploadId as string;

      const socket = socketRef.current;
      if (!socket?.connected) throw new Error("Secure connection lost. Please try again.");
      const acknowledgement = await socket.timeout(15000).emitWithAck("send_group_message", {
        groupId,
        type: "voice",
        voiceUploadId: uploadId,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        encryptedKeys: encrypted.encryptedKeys,
        attachmentIv: encrypted.attachmentIv,
        replyToMessageId: replyingTo?._id || null,
      });
      if (!acknowledgement?.ok) {
        throw new Error(acknowledgement?.error || "Could not send voice message");
      }
      setReplyingTo(null);
    } catch (error) {
      if (uploadId) await discardVoiceUpload(uploadId);
      console.error("Could not encrypt or send group voice message:", error);
      setToast(error instanceof Error ? error.message : "Could not send voice message");
    } finally {
      setVoiceSending(false);
    }
  };

  const stopAndSendVoiceRecording = async () => {
    try {
      const recording = await voiceRecorder.stopRecording(true);
      if (recording) await sendVoiceRecording(recording);
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Could not finish voice recording");
    }
  };

  // ---------------- SEND / EDIT MESSAGE ----------------
  const handleTyping = (value: string) => {
    setNewMessage(value);
    if (!groupId || !socketRef.current?.connected) return;
    socketRef.current.emit("group_typing", { groupId, typing: true });
    if (typingStopTimerRef.current) window.clearTimeout(typingStopTimerRef.current);
    typingStopTimerRef.current = window.setTimeout(() => {
      socketRef.current?.emit("group_typing", { groupId, typing: false });
      typingStopTimerRef.current = null;
    }, 1400);
  };

  const handleSendMessage = async () => {
    if (!newMessage.trim() && !attachment) return;
    if (!currentUser || !groupId || !identity || !group) return;
    try {
      const latestGroup = await refreshGroupEncryptionRoster();
      const encrypted = await encryptMessage(
        newMessage.trim(),
        attachment,
        latestGroup.members.map((member) => ({
          userId: member._id,
          devices: member.encryptionDevices || [],
        })),
        identity,
        groupMessageContext(groupId),
        replyingTo ? createReplyPreview(replyingTo) : null,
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
        type: "text",
        replyToMessageId: replyingTo?._id || null,
      });
      setNewMessage("");
      socketRef.current?.emit("group_typing", { groupId, typing: false });
      if (typingStopTimerRef.current) {
        window.clearTimeout(typingStopTimerRef.current);
        typingStopTimerRef.current = null;
      }
      setAttachment(null);
      setReplyingTo(null);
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
    setReplyingTo(null);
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
  const activeTypingUserId = Object.keys(typingUsers)[0];
  const activeTypingUser = group?.members.find((member) => member._id === activeTypingUserId);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#f7f8f3] text-[#173b30]">
      {/* Header */}
      <header className="sticky top-0 z-10 flex flex-col gap-1 border-b border-[#edf1e9] bg-white/90 px-6 py-4 shadow-[0_10px_35px_-28px_rgba(24,68,48,0.45)] backdrop-blur-xl">
        <button
          onClick={() => navigate(-1)}
          className="p-2 rounded-full hover:bg-green-700 transition shadow-md w-9"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h2 className="text-xl font-bold">{group?.name || "Loading..."}</h2>
        <span className="text-sm opacity-70">{group?.members?.length || 0} members</span>
      </header>
      {/* Messages */}
      <div className="flex-1 overflow-y-auto space-y-4 bg-[radial-gradient(ellipse_at_top,_#f5f8f1_0%,_#fbfcf8_68%)] px-4 py-6">
        {messages.map((msg) => {
          const mine = isMine(msg);
          return (
            <motion.div
              key={msg._id}
              ref={(element) => {
                if (msg._id && element) messageRefs.current.set(msg._id, element);
                else if (msg._id) messageRefs.current.delete(msg._id);
              }}
              id={msg._id ? `message-${msg._id}` : undefined}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              onDoubleClick={(event) => {
                event.preventDefault();
                if (mine && msg._id) setContextMenu({ x: event.clientX, y: event.clientY, messageId: msg._id });
              }}
              className={`flex flex-col max-w-[70%] rounded-xl transition-shadow ${
                mine ? "ml-auto items-end" : "mr-auto items-start"
              } ${highlightedMessageId === msg._id ? "ring-4 ring-amber-300" : ""}`}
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
              <MessageInteractions
                messageId={msg._id || ""}
                reactions={msg.reactions}
                userId={currentUser?._id || ""}
                onToggleReaction={(emoji) => {
                  if (msg._id) void toggleReaction(msg._id, emoji);
                }}
                onReply={() => {
                  if (!msg._id) return;
                  setReplyingTo(msg);
                  setEditingMsgId(null);
                  setNewMessage("");
                }}
              >
                <div
                  className={`rounded-2xl p-4 shadow-md break-words max-w-[70vw] ${
                    mine
                      ? "bg-[#176b4d] text-white rounded-br-md"
                      : "bg-white text-[#496255] rounded-bl-md shadow-sm"
                  }`}
                >
                  {msg.replyTo && (
                    <ReplyQuote
                      reply={msg.replyTo}
                      mine={mine}
                      onClick={() => jumpToMessage(msg.replyTo)}
                    />
                  )}
                  {msg.type === "voice" && msg.attachment && !msg.decryptionError ? (
                    <div className="flex items-center gap-2">
                      <audio controls preload="metadata" src={msg.attachment} className="max-w-full" />
                      <span className="whitespace-nowrap text-xs opacity-80">
                        {formatVoiceDuration(msg.durationSeconds)}
                      </span>
                    </div>
                  ) : (
                    <p>{msg.decryptionError || msg.text}</p>
                  )}
                  {msg.attachment && msg.type !== "voice" && !msg.decryptionError && msg.attachmentType?.startsWith("image/") && (
                    <img
                      src={msg.attachment}
                      alt={msg.attachmentName || "Encrypted attachment"}
                      className="cursor-pointer mt-2 w-56 h-56 object-cover rounded-lg shadow-sm"
                    />
                  )}
                  {msg.attachment && msg.type !== "voice" && !msg.decryptionError && !msg.attachmentType?.startsWith("image/") && (
                    <a
                      href={msg.attachment}
                      download={msg.attachmentName || "attachment"}
                      className="mt-2 block text-sm underline"
                    >
                      Download {msg.attachmentName || "attachment"}
                    </a>
                  )}
                </div>
              </MessageInteractions>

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
        <AnimatePresence>
          {activeTypingUserId && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              role="status"
              aria-label={`${Object.values(typingUsers).slice(0, 2).join(", ")} ${Object.keys(typingUsers).length === 1 ? "is" : "are"} typing`}
              className="flex items-end gap-2"
            >
              <img
                src={activeTypingUser?.picture ? import.meta.env.VITE_BASE + activeTypingUser.picture : import.meta.env.VITE_DEFAULT_PIC}
                alt=""
                className="h-7 w-7 rounded-full object-cover"
              />
              <div className="flex h-10 items-center gap-1.5 rounded-[1.2rem] rounded-bl-sm border border-[#edf1e9] bg-white px-4 shadow-sm">
                {[0, 1, 2].map((dot) => (
                  <motion.span
                    key={dot}
                    animate={{ y: [0, -5, 0] }}
                    transition={{ repeat: Infinity, duration: 0.75, delay: dot * 0.12, ease: "easeInOut" }}
                    className="h-1.5 w-1.5 rounded-full bg-[#77a98a]"
                  />
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <div ref={messagesEndRef}></div>
      </div>
      {/* Input */}
      <div className="flex flex-col gap-2 border-t border-[#edf1e9] bg-white/90 p-4 shadow-[0_-10px_35px_-28px_rgba(24,68,48,0.35)] backdrop-blur-lg">
        {replyingTo && (
          <div className="flex items-center justify-between rounded-xl bg-green-50 px-3 py-2 text-sm">
            <div className="min-w-0">
              <p className="font-semibold">
                Replying to {createReplyPreview(replyingTo).senderName}
              </p>
              <p className="truncate text-gray-600">
                {replyingTo.type === "voice"
                  ? `Voice message · ${formatVoiceDuration(replyingTo.durationSeconds)}`
                  : replyingTo.text || "Message"}
              </p>
            </div>
            <button
              type="button"
              aria-label="Cancel reply"
              onClick={() => setReplyingTo(null)}
              className="ml-2 rounded-full p-1 hover:bg-green-100"
            >
              <X size={16} />
            </button>
          </div>
        )}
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
        {voiceRecorder.isRecording ? (
          <div className="flex items-center justify-between rounded-full bg-red-50 px-4 py-2">
            <span className="font-medium text-red-700">
              <span className="mr-2 inline-block h-2 w-2 animate-pulse rounded-full bg-red-600" />
              Recording {formatVoiceDuration(voiceRecorder.elapsedSeconds)}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void voiceRecorder.stopRecording(false)}
                className="rounded-full px-3 py-2 text-sm text-gray-700 hover:bg-gray-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void stopAndSendVoiceRecording()}
                className="inline-flex items-center gap-2 rounded-full bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700"
              >
                <Send size={16} /> Send
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2">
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
            {!editingMsgId && (
              <button
                type="button"
                aria-label="Record voice message"
                disabled={Boolean(attachment) || voiceSending}
                onClick={() => void voiceRecorder.startRecording().catch((error: unknown) => {
                  setToast(error instanceof Error ? error.message : "Microphone access was denied");
                })}
                className="rounded-full p-2 text-green-700 transition hover:bg-green-100 disabled:opacity-40"
              >
                <Mic className="h-6 w-6" />
              </button>
            )}
            <input
              type="text"
              maxLength={12000}
              value={newMessage}
              onChange={(e) => handleTyping(e.target.value)}
              placeholder="Type a message..."
              disabled={voiceSending}
              className="flex-1 rounded-full border border-[#dfe7dc] bg-[#fbfcf8] px-4 py-3 outline-none placeholder:text-[#a2b0a5] focus:border-[#77a98a] focus:ring-4 focus:ring-emerald-800/10"
              onKeyDown={(e) =>
                e.key === "Enter" &&
                (editingMsgId ? saveEdit() : handleSendMessage())
              }
            />
            <button
              disabled={voiceSending}
              onClick={editingMsgId ? saveEdit : handleSendMessage}
              className="rounded-full bg-[#176b4d] p-3 text-white transition hover:bg-[#10583e] disabled:opacity-50"
            >
              <Send size={20} />
            </button>
          </div>
        )}
        {voiceSending && <span className="text-center text-xs text-gray-500">Sending encrypted voice message…</span>}
      </div>
      {/* Context Menu */}
      <AnimatePresence>
        {contextMenu && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: -4 }}
            transition={{ duration: 0.14 }}
            className="fixed z-[9999] w-52 overflow-hidden rounded-2xl border border-[#edf1e9] bg-white/95 shadow-[0_6px_30px_-4px_rgba(24,68,48,0.20)] backdrop-blur-lg select-none"
            style={{ top: contextMenu.y, left: contextMenu.x }}
          >
            <button
              onClick={() => {
                handleDelete(contextMenu.messageId!);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-3 px-4 py-3.5 text-left text-sm font-medium text-[#9b6a63] transition hover:bg-red-50 active:scale-[0.97]"
            >
              <span className="w-2 h-2 bg-red-500 rounded-full"></span>
              Delete Message
            </button>

            <button
              onClick={() => {
                handleEdit(contextMenu.messageId!);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-3 px-4 py-3.5 text-left text-sm font-medium text-[#60786c] transition hover:bg-[#edf5ed] hover:text-[#31584b] active:scale-[0.97]"
            >
              <span className="w-2 h-2 bg-blue-500 rounded-full"></span>
              Edit Message
            </button>

            <button
              onClick={() => {
                handleCopyMessage(contextMenu.messageId!);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-3 px-4 py-3.5 text-left text-sm font-medium text-[#60786c] transition hover:bg-[#edf5ed] hover:text-[#31584b] active:scale-[0.97]"
            >
              <span className="w-2 h-2 bg-green-500 rounded-full"></span>
              Copy Message
            </button>

            <button
              onClick={() => setContextMenu(null)}
              className="flex w-full items-center gap-3 px-4 py-3.5 text-left text-sm font-medium text-[#819287] transition hover:bg-[#f2f5ef] active:scale-[0.97]"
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

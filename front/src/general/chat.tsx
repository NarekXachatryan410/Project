import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Send, Image as ImageIcon, ArrowLeft, Edit, X, Check, Mic } from "lucide-react";
import { useParams, useNavigate } from "react-router-dom";
import { Axios } from "../api/api";
import type { IDirectConversation, IMessage, IMessageReplyPreview, IUser } from "../lib/types";
import io, { type Socket } from "socket.io-client";
import {
  decryptMessage,
  directMessageContext,
  encryptMessage,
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

export default function ChatPage() {
  const [messages, setMessages] = useState<IMessage[]>([]);
  const [text, setText] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [user, setUser] = useState<IUser | null>(null);
  const [myself, setMyself] = useState<IUser | null>(null);
  const [contextMenu, setContextMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [blockedError, setBlockedError] = useState("");
  const [identity, setIdentity] = useState<EncryptionIdentity | null>(null);
  const [conversation, setConversation] = useState<IDirectConversation | null>(null);
  const [requestActionPending, setRequestActionPending] = useState(false);
  const [replyingTo, setReplyingTo] = useState<IMessage | null>(null);
  const [voiceSending, setVoiceSending] = useState(false);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const [peerTyping, setPeerTyping] = useState(false);
  const { id } = useParams();
  const navigate = useNavigate();
  const bottomRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<Socket | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const attachmentUrlsRef = useRef<string[]>([]);
  const messageRefs = useRef(new Map<string, HTMLDivElement>());
  const voiceRecorder = useVoiceRecorder();
  const typingStopTimerRef = useRef<number | null>(null);

  // Fetch initial data
  useEffect(() => {
    if (!id) return;

    let cancelled = false;
    const fetchData = async () => {
      try {
        const chatRes = await Axios.get("/chats/" + id);
        const meRes = await Axios.get("/account/me");
        const initialUser = meRes.data.user as IUser;
        const deviceIdentity = await initializeEncryptionDevice(initialUser._id);
        const [userRes, updatedMeRes] = await Promise.all([
          Axios.get("/account/" + id),
          Axios.get("/account/me"),
        ]);
        const peer = userRes.data.user as IUser;
        const currentUser = updatedMeRes.data.user as IUser;
        const conversationState = chatRes.data.conversation as IDirectConversation | null;
        const context = directMessageContext(currentUser._id, peer._id);
        const decryptedMessages = await Promise.all(
          (chatRes.data.messages as IMessage[]).map(async (message) => {
            try {
              const content = await decryptMessage(
                message,
                currentUser._id,
                deviceIdentity,
                context,
              );
              if (content.attachment) attachmentUrlsRef.current.push(content.attachment);
              return { ...message, ...content };
            } catch (error) {
              console.error("Could not decrypt direct message:", error);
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
        setUser(peer);
        setMyself(currentUser);
        setIdentity(deviceIdentity);
        setConversation(conversationState);
        setMessages(decryptedMessages);
      } catch (error) {
        console.error("Failed to load encrypted conversation:", error);
        showToast(error instanceof Error ? error.message : "Could not load this conversation");
      }
    };
    void fetchData();
    return () => {
      cancelled = true;
      attachmentUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      attachmentUrlsRef.current = [];
    };
  }, [id]);

  // Setup authenticated socket
  useEffect(() => {
    if (!myself || !user || !identity) return;
    const context = directMessageContext(myself._id, user._id);
    const decryptIncoming = async (message: IMessage) => {
      try {
        const content = await decryptMessage(message, myself._id, identity, context);
        if (content.attachment) attachmentUrlsRef.current.push(content.attachment);
        setMessages((previous) =>
          previous.some((item) => item._id === message._id)
            ? previous.map((item) => item._id === message._id ? { ...message, ...content } : item)
            : [...previous, { ...message, ...content }],
        );
      } catch (error) {
        console.error("Could not decrypt realtime message:", error);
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
    const socket = io(import.meta.env.VITE_SOCKET_URL || "http://localhost:4010", {
      transports: ["websocket"],
      withCredentials: true,
      auth: { token: localStorage.getItem("token") },
    });
    socketRef.current = socket;
    const handleMessageRequest = (request: {
      requestId: string;
      requester: string;
      recipient: string;
      status: "pending";
      message: IMessage;
    }) => {
      const isThisConversation =
        (request.requester === myself._id && request.recipient === user._id) ||
        (request.requester === user._id && request.recipient === myself._id);
      if (!isThisConversation) return;
      setConversation({
        _id: request.requestId,
        requester: request.requester,
        recipient: request.recipient,
        status: request.status,
      });
      void decryptIncoming(request.message);
    };
    socket.on("message_request_received", handleMessageRequest);
    socket.on("message_request_sent", handleMessageRequest);
    socket.on("message_request_resolved", (result: {
      requestId: string;
      requester: string;
      recipient: string;
      status: "accepted" | "rejected";
    }) => {
      const isThisConversation =
        (result.requester === myself._id && result.recipient === user._id) ||
        (result.requester === user._id && result.recipient === myself._id);
      if (!isThisConversation) return;
      setRequestActionPending(false);
      setConversation({
        _id: result.requestId,
        requester: result.requester,
        recipient: result.recipient,
        status: result.status,
      });
      if (result.status === "rejected") setMessages([]);
      showToast(result.status === "accepted" ? "Message request accepted" : "Message request declined");
    });
    const isThisConversationMessage = (message: IMessage) =>
      (message.from === myself._id && message.to === user._id) ||
      (message.from === user._id && message.to === myself._id);
    socket.on("receive_message", (message: IMessage) => {
      if (isThisConversationMessage(message)) void decryptIncoming(message);
    });
    socket.on("message_sent", (message: IMessage) => {
      if (isThisConversationMessage(message)) void decryptIncoming(message);
    });
    socket.on("receive_message_error", (err: { error: string }) => setBlockedError(err.error));
    socket.on("message_deleted", (msgId: string) => setMessages(prev => prev.filter(m => m._id !== msgId)));
    socket.on("message_edited", (data: IMessage) => {
      if (isThisConversationMessage(data)) void decryptIncoming(data);
    });
    socket.on("message_read", (data: { messageIds: string[] }) =>
      setMessages(prev => prev.map(m => (data.messageIds.includes(m._id) ? { ...m, read: true } : m)))
    );
    socket.on("message:reaction_updated", (data: {
      messageId: string;
      reactions: IMessage["reactions"];
    }) => {
      setMessages((previous) =>
        previous.map((message) =>
          message._id === data.messageId
            ? { ...message, reactions: data.reactions || [] }
            : message,
        ),
      );
    });
    socket.on("direct_typing", (data: { from: string; typing: boolean }) => {
      if (data.from === user._id) setPeerTyping(data.typing);
    });
    socket.on("socket_error", (data: { error: string }) => {
      setRequestActionPending(false);
      showToast(data.error);
    });
    socket.on("message_error", (data: { error: string }) => showToast(data.error));
    socket.on("connect_error", (error) => showToast(error.message));

    return () => {
      socket.emit("direct_typing", { to: user._id, typing: false });
      if (typingStopTimerRef.current) window.clearTimeout(typingStopTimerRef.current);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [myself, user, identity]);

  useEffect(() => {
    if (!myself || !socketRef.current || conversation?.status === "pending" || conversation?.status === "rejected") return;
    const unreadIds = messages
      .filter((message) => message.to === myself._id && !message.read)
      .map((message) => message._id);
    if (!unreadIds.length) return;
    socketRef.current.emit("message_read", { messageIds: unreadIds });
    setMessages((previous) =>
      previous.map((message) =>
        unreadIds.includes(message._id) ? { ...message, read: true } : message,
      ),
    );
  }, [messages, myself, conversation?.status]);

  // Scroll to bottom
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, peerTyping]);

  // Close context menu
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest(".message-bubble")) setContextMenu(null);
    };
    window.addEventListener("click", handleClick);
    return () => window.removeEventListener("click", handleClick);
  }, []);

  // Blocked toast
  useEffect(() => {
    if (!blockedError) return;
    const t = setTimeout(() => setBlockedError(""), 2000);
    return () => clearTimeout(t);
  }, [blockedError]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 1500);
  };

  useEffect(() => {
    if (!voiceRecorder.recordingError) return;
    setToast(voiceRecorder.recordingError);
    const timer = window.setTimeout(() => setToast(null), 2500);
    return () => window.clearTimeout(timer);
  }, [voiceRecorder.recordingError]);

  const discardVoiceUpload = async (uploadId: string) => {
    try {
      await Axios.delete(`/api/messages/voice/${uploadId}`);
    } catch (error) {
      console.error("Could not remove an unused voice upload:", error);
    }
  };

  const isMine = (msg: IMessage) => msg.from === myself?._id;

  const createReplyPreview = (message: IMessage): MessageReplyPreview => ({
    id: message._id,
    senderId: message.from,
    senderName: message.from === myself?._id
      ? "You"
      : [user?.name, user?.surname].filter(Boolean).join(" "),
    type: message.type === "voice" ? "voice" : "text",
    textSnippet: message.type === "voice" ? "" : (message.text || "").slice(0, 160),
    durationSeconds: message.durationSeconds ?? null,
  });

  const handleTyping = (value: string) => {
    setText(value);
    if (!user || !socketRef.current?.connected) return;
    socketRef.current.emit("direct_typing", { to: user._id, typing: true });
    if (typingStopTimerRef.current) window.clearTimeout(typingStopTimerRef.current);
    typingStopTimerRef.current = window.setTimeout(() => {
      socketRef.current?.emit("direct_typing", { to: user._id, typing: false });
      typingStopTimerRef.current = null;
    }, 1400);
  };

  const refreshEncryptionRecipients = async () => {
    if (!myself?._id || !user?._id) throw new Error("Conversation is not ready");
    const [meResponse, peerResponse] = await Promise.all([
      Axios.get("/account/me"),
      Axios.get(`/account/${user._id}`),
    ]);
    const currentUser = meResponse.data.user as IUser;
    const currentPeer = peerResponse.data.user as IUser;
    setMyself(currentUser);
    setUser(currentPeer);
    return { currentUser, currentPeer };
  };

  // Send message
  const sendMessage = async () => {
    if (!text.trim() && !attachment) return;
    if (!user?._id || !myself?._id || !identity) return;
    try {
      const { currentUser, currentPeer } = await refreshEncryptionRecipients();
      const encrypted = await encryptMessage(
        text.trim(),
        attachment,
        [
          { userId: currentUser._id, devices: currentUser.encryptionDevices || [] },
          { userId: currentPeer._id, devices: currentPeer.encryptionDevices || [] },
        ],
        identity,
        directMessageContext(currentUser._id, currentPeer._id),
        replyingTo ? createReplyPreview(replyingTo) : null,
      );
      let attachmentPath = "";
      if (encrypted.encryptedAttachment) {
        const formData = new FormData();
        formData.append(
          "attachment",
          new Blob([encrypted.encryptedAttachment], { type: "application/octet-stream" }),
          "encrypted-attachment.bin",
        );
        const response = await Axios.patch("/chats/upload", formData);
        attachmentPath = response.data.url;
      }
      socketRef.current?.emit("send_message", {
        to: currentPeer._id,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        encryptedKeys: encrypted.encryptedKeys,
        attachment: attachmentPath,
        attachmentIv: encrypted.attachmentIv || "",
        type: "text",
        replyToMessageId: replyingTo?._id || null,
      });
      setText("");
      socketRef.current?.emit("direct_typing", { to: user._id, typing: false });
      if (typingStopTimerRef.current) {
        window.clearTimeout(typingStopTimerRef.current);
        typingStopTimerRef.current = null;
      }
      setAttachment(null);
      setReplyingTo(null);
    } catch (error) {
      console.error("Could not encrypt or send message:", error);
      showToast(error instanceof Error ? error.message : "Could not send encrypted message");
    }
  };

  const sendVoiceRecording = async (recording: {
    blob: Blob;
    durationSeconds: number;
    mimeType: string;
  }) => {
    if (!user || !myself || !identity) return;
    let uploadId: string | null = null;
    setVoiceSending(true);
    try {
      const { currentUser, currentPeer } = await refreshEncryptionRecipients();
      const sourceFile = new File(
        [recording.blob],
        `voice.${recording.mimeType.split("/")[1]?.split(";")[0] || "audio"}`,
        { type: recording.mimeType },
      );
      const encrypted = await encryptMessage(
        "",
        sourceFile,
        [
          { userId: currentUser._id, devices: currentUser.encryptionDevices || [] },
          { userId: currentPeer._id, devices: currentPeer.encryptionDevices || [] },
        ],
        identity,
        directMessageContext(currentUser._id, currentPeer._id),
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
      const acknowledgement = await socket.timeout(15000).emitWithAck("send_message", {
        to: currentPeer._id,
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
      console.error("Could not encrypt or send voice message:", error);
      showToast(error instanceof Error ? error.message : "Could not send voice message");
    } finally {
      setVoiceSending(false);
    }
  };

  const stopAndSendVoiceRecording = async () => {
    try {
      const recording = await voiceRecorder.stopRecording(true);
      if (recording) await sendVoiceRecording(recording);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not finish voice recording");
    }
  };

  const toggleReaction = async (messageId: string, emoji: string) => {
    try {
      const response = await Axios.post(`/api/messages/${messageId}/reactions`, { emoji });
      setMessages((previous) =>
        previous.map((message) =>
          message._id === messageId
            ? { ...message, reactions: response.data.reactions }
            : message,
        ),
      );
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not update reaction");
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

  const resolveRequest = (action: "accept" | "reject") => {
    if (!conversation?._id || !socketRef.current?.connected) {
      showToast("Connecting securely. Please try again.");
      return;
    }
    setRequestActionPending(true);
    socketRef.current.emit(
      action === "accept" ? "accept_message_request" : "reject_message_request",
      { requestId: conversation._id },
    );
  };

  const handleDelete = (msgId: string) => {
    socketRef.current?.emit("delete_message", msgId);
    setMessages(prev => prev.filter(m => m._id !== msgId));
    if (editingMsgId === msgId) {
      setEditingMsgId(null);
      setText("");
    }
  };

  const handleEdit = (msgId: string) => {
    const msg = messages.find(m => m._id === msgId);
    if (!msg || msg.type === "voice") return;
    setEditingMsgId(msgId);
    setReplyingTo(null);
    setText(msg.text || "");
  };

  const saveEdit = async () => {
    if (!editingMsgId) return;
    const msg = messages.find(m => m._id === editingMsgId);
    if (!msg || !myself || !user || !identity) return;
    try {
      const encrypted = await reencryptMessageText(
        msg,
        myself._id,
        identity,
        text,
        directMessageContext(myself._id, user._id),
      );
      socketRef.current?.emit("edit_message", { _id: msg._id, ...encrypted });
      setEditingMsgId(null);
      setText("");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not edit encrypted message");
    }
  };

  const handleCopy = async (msgId: string) => {
    const msg = messages.find(m => m._id === msgId);
    if (!msg?.text || msg.decryptionError) return;
    await navigator.clipboard.writeText(msg.text);
    showToast("Copied to clipboard");
    setContextMenu(null);
  };

  const handleAttachmentClick = () => fileInputRef.current?.click();
  const handleAttachmentChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) setAttachment(e.target.files[0]);
  };
  const removeAttachment = () => setAttachment(null);

  return (
    <div className="relative flex h-screen flex-col overflow-hidden bg-[#f7f8f3] text-[#173b30]">
      {/* Header */}
      <div className="sticky top-0 z-20 flex items-center gap-4 border-b border-[#edf1e9] bg-white/90 p-4 shadow-[0_10px_35px_-28px_rgba(24,68,48,0.45)] backdrop-blur-xl">
        <button onClick={() => navigate(-1)} className="p-2 rounded-full hover:bg-green-700 transition shadow-md">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <img
          src={user?.picture ? import.meta.env.VITE_BASE + user.picture : import.meta.env.VITE_DEFAULT_PIC}
          alt={user?.name}
          className="w-14 h-14 rounded-full border-2 border-white shadow-lg"
        />
        <div>
          <h2 className="font-bold text-lg">{user?.name} {user?.surname}</h2>
        </div>
      </div>

      {conversation?.status === "pending" && (
        <div className="z-10 border-b border-emerald-200 bg-white/90 px-5 py-4 text-center shadow-sm">
          {conversation.requester === myself?._id ? (
            <p className="text-sm text-gray-700">
              Message request sent. You can chat after {user?.name} accepts.
            </p>
          ) : (
            <div className="mx-auto flex max-w-xl flex-col items-center gap-3 sm:flex-row sm:justify-between">
              <p className="text-sm text-gray-700">{user?.name} wants to message you.</p>
              <div className="flex gap-2">
                <button
                  disabled={requestActionPending}
                  onClick={() => resolveRequest("accept")}
                  className="inline-flex items-center gap-2 rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Check size={16} /> Accept
                </button>
                <button
                  disabled={requestActionPending}
                  onClick={() => resolveRequest("reject")}
                  className="rounded-full bg-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 transition hover:bg-red-100 hover:text-red-700 disabled:opacity-50"
                >
                  Decline
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {conversation?.status === "rejected" && (
        <div className="z-10 border-b border-red-200 bg-red-50 px-5 py-3 text-center text-sm text-red-700">
          This message request was declined. You can’t send messages in this conversation.
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto space-y-5 bg-[radial-gradient(ellipse_at_top,_#f5f8f1_0%,_#fbfcf8_68%)] px-4 py-6 sm:px-7">
        {messages.map(msg => {
          const mine = isMine(msg);
          return (
            <div
              key={msg._id}
              ref={(element) => {
                if (element) messageRefs.current.set(msg._id, element);
                else messageRefs.current.delete(msg._id);
              }}
              id={`message-${msg._id}`}
              className={`flex items-end gap-3 ${mine ? "justify-end" : "justify-start"}`}
              onContextMenu={e => {
                e.preventDefault();
                e.stopPropagation();
                if (mine && conversation?.status !== "pending" && conversation?.status !== "rejected") {
                  setContextMenu({ id: msg._id, x: e.clientX, y: e.clientY });
                }
              }}
            >
              {!mine && (
                <img
                  src={user?.picture ? import.meta.env.VITE_BASE + user.picture : import.meta.env.VITE_DEFAULT_PIC}
                  alt="user"
                  className="w-10 h-10 rounded-full shadow-md cursor-pointer hover:scale-105 transition-transform"
                  onClick={() => navigate("/profile/account/" + user?._id)}
                />
              )}

              {/* Bubble */}
              <MessageInteractions
                messageId={msg._id}
                reactions={msg.reactions}
                userId={myself?._id || ""}
                disabled={conversation?.status === "pending" || conversation?.status === "rejected"}
                onToggleReaction={(emoji) => void toggleReaction(msg._id, emoji)}
                onReply={() => {
                  setReplyingTo(msg);
                  setEditingMsgId(null);
                  setText("");
                }}
              >
                <motion.div
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  onDoubleClick={(event) => {
                    event.preventDefault();
                    if (mine && conversation?.status !== "pending" && conversation?.status !== "rejected") {
                      setContextMenu({ id: msg._id, x: event.clientX, y: event.clientY });
                    }
                  }}
                  className={`message-bubble relative p-5 text-base rounded-3xl shadow-xl max-w-[75vw] break-words transition-colors duration-200 ${
                    highlightedMessageId === msg._id ? "ring-4 ring-amber-300" : ""
                  } ${mine
                    ? "bg-[#176b4d] text-white rounded-br-md"
                    : "bg-white text-[#496255] shadow-sm backdrop-blur-md rounded-bl-md"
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
                    <img src={msg.attachment} alt={msg.attachmentName || "Encrypted attachment"} className="mt-3 w-56 h-56 object-cover rounded-lg shadow-md" />
                  )}
                  {msg.attachment && msg.type !== "voice" && !msg.decryptionError && !msg.attachmentType?.startsWith("image/") && (
                    <a href={msg.attachment} download={msg.attachmentName || "attachment"} className="mt-3 block text-sm underline">
                      Download {msg.attachmentName || "attachment"}
                    </a>
                  )}
                  {mine && <span className="absolute bottom-1 right-3 text-xs text-white/80">{msg.read ? "Seen" : "Sent"}</span>}
                </motion.div>
              </MessageInteractions>

              {mine && (
                <img
                  src={myself?.picture ? import.meta.env.VITE_BASE + myself.picture : import.meta.env.VITE_DEFAULT_PIC}
                  alt="me"
                  className="w-10 h-10 rounded-full shadow-md cursor-pointer hover:scale-105 transition-transform"
                  onClick={() => navigate("/profile")}
                />
              )}
            </div>
          );
        })}
        <AnimatePresence>
          {peerTyping && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              role="status"
              aria-label={`${user?.name || "The other person"} is typing`}
              className="flex items-end gap-2"
            >
              <img
                src={user?.picture ? import.meta.env.VITE_BASE + user.picture : import.meta.env.VITE_DEFAULT_PIC}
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
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      {conversation?.status !== "pending" && conversation?.status !== "rejected" && (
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
          <div className="flex items-center justify-between bg-white/90 rounded-xl p-2 shadow-md">
            <span className="truncate text-sm">{attachment.name}</span>
            <button onClick={removeAttachment} className="p-1 rounded-full hover:bg-gray-200">
              <X className="w-4 h-4" />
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
        <div className="flex items-center gap-3">
          <button onClick={handleAttachmentClick} className="p-2 hover:bg-green-100 rounded-full transition shadow-md">
            <ImageIcon className="w-6 h-6 text-green-600" />
          </button>
          <input type="file" ref={fileInputRef} className="hidden" onChange={handleAttachmentChange} />
          {!editingMsgId && (
            <button
              type="button"
              aria-label="Record voice message"
              disabled={Boolean(attachment) || voiceSending}
              onClick={() => void voiceRecorder.startRecording().catch((error: unknown) => {
                showToast(error instanceof Error ? error.message : "Microphone access was denied");
              })}
              className="rounded-full p-2 text-green-700 transition hover:bg-green-100 disabled:opacity-40"
            >
              <Mic className="h-6 w-6" />
            </button>
          )}
          <input
            type="text"
            maxLength={12000}
            placeholder="Type a message..."
            value={text}
            onChange={(e) => handleTyping(e.target.value)}
            onKeyDown={e => e.key === "Enter" ? (editingMsgId ? saveEdit() : sendMessage()) : null}
            disabled={voiceSending}
            className="flex-1 rounded-full border border-[#dfe7dc] bg-[#fbfcf8] px-5 py-3 text-base outline-none placeholder:text-[#a2b0a5] focus:border-[#77a98a] focus:ring-4 focus:ring-emerald-800/10"
          />
          <button disabled={voiceSending} onClick={editingMsgId ? saveEdit : sendMessage} className="rounded-full bg-[#176b4d] p-3 text-white transition shadow-lg hover:bg-[#10583e] disabled:opacity-50">
            {editingMsgId ? <Edit className="w-6 h-6 text-white" /> : <Send className="w-6 h-6 text-white" />}
          </button>
        </div>
        )}
        {voiceSending && <span className="text-center text-xs text-gray-500">Sending encrypted voice message…</span>}
      </div>
      )}

      {/* Context Menu */}
      <AnimatePresence>
        {contextMenu && (
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            style={{ position: "fixed", top: contextMenu.y, left: contextMenu.x }}
            className="overflow-hidden rounded-2xl border border-[#edf1e9] bg-white/95 shadow-2xl backdrop-blur-xl z-50"
          >
            <button className="block w-full px-5 py-3 text-left text-sm font-medium text-[#60786c] hover:bg-[#edf5ed] hover:text-[#31584b]" onClick={() => handleEdit(contextMenu.id)}>✏️ Edit</button>
            <button className="block w-full px-5 py-3 text-left text-sm font-medium text-[#60786c] hover:bg-[#edf5ed] hover:text-[#31584b]" onClick={() => handleCopy(contextMenu.id)}>📋 Copy</button>
            <button className="block w-full px-5 py-3 text-left text-sm font-medium text-[#9b6a63] hover:bg-red-50" onClick={() => handleDelete(contextMenu.id)}>🗑 Delete</button>
            <button className="block w-full px-5 py-3 text-left text-sm font-medium text-[#819287] hover:bg-[#f2f5ef]" onClick={() => { setContextMenu(null); setEditingMsgId(null); setText(""); }}>✖ Cancel</button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toasts */}
      <AnimatePresence>
        {toast && (
          <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }}
            className="fixed bottom-12 left-1/2 -translate-x-1/2 bg-green-600 text-white px-6 py-3 rounded-2xl shadow-xl text-sm font-semibold">
            {toast}
          </motion.div>
        )}
        {blockedError && (
          <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }}
            className="fixed bottom-12 left-1/2 -translate-x-1/2 bg-red-600 text-white px-6 py-3 rounded-2xl shadow-xl text-sm font-semibold">
            {blockedError}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

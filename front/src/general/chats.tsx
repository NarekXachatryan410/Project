import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { Axios } from "../api/api";
import { Check, Search, Trash2, X } from "lucide-react";
import type { IUser } from "../lib/types";
import DeleteChatModal from "../modals/deleteChat";
import type { IChatPreview, IMessageRequest } from "../lib/types";
import io, { type Socket } from "socket.io-client";
import {
  decryptMessageContent,
  directMessageContext,
  initializeEncryptionDevice,
} from "../lib/encryption";

export default function ChatsPage() {
  const [chats, setChats] = useState<IChatPreview[]>([]);
  const [requests, setRequests] = useState<IMessageRequest[]>([]);
  const [users, setUsers] = useState<IUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<"chats" | "requests">("chats");
  const [requestDirection, setRequestDirection] = useState<"received" | "sent">("received");
  const [requestPreviews, setRequestPreviews] = useState<Record<string, string>>({});
  const [chatPreviews, setChatPreviews] = useState<Record<string, string>>({});
  const [processingRequestId, setProcessingRequestId] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const navigate = useNavigate();
  const [currentUserId, setCurrentUserId] = useState("");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);

  const loadInbox = useCallback(async () => {
    const [chatsResponse, requestsResponse, accountResponse] = await Promise.all([
      Axios.get("/chats"),
      Axios.get("/chats/requests"),
      Axios.get("/account/me"),
    ]);
    const currentUser = accountResponse.data.user as IUser;
    const deviceIdentity = await initializeEncryptionDevice(currentUser._id);
    const nextChats = chatsResponse.data.chats as IChatPreview[];
    const nextRequests = requestsResponse.data.requests as IMessageRequest[];
    const decryptedChatPreviews = await Promise.all(
      nextChats.map(async (chat) => {
        const peer = chat.from._id === currentUser._id ? chat.to : chat.from;
        try {
          const content = await decryptMessageContent(
            chat,
            currentUser._id,
            deviceIdentity,
            directMessageContext(currentUser._id, peer._id),
          );
          const preview =
            content.text ||
            (content.attachmentName ? `Attachment: ${content.attachmentName}` : "Sent a message");
          return [
            chat._id,
            `${chat.from._id === currentUser._id ? "You" : chat.from.name || "They"}: ${preview}`,
          ] as const;
        } catch {
          return [chat._id, "🔒 Encrypted message"] as const;
        }
      }),
    );
    const previews = await Promise.all(
      nextRequests.map(async (request) => {
        if (!request.initialMessage) return [request._id, "Request declined"] as const;
        const isOutgoing = request.requester._id === currentUser._id;
        const peer = isOutgoing
          ? request.recipient
          : request.requester;
        try {
          const content = await decryptMessageContent(
            request.initialMessage,
            currentUser._id,
            deviceIdentity,
            directMessageContext(currentUser._id, peer._id),
          );
          const preview =
            content.text ||
            (content.attachmentName ? `Attachment: ${content.attachmentName}` : "Sent a message");
          return [
            request._id,
            `${isOutgoing ? "You" : request.requester.name || "They"}: ${preview}`,
          ] as const;
        } catch {
          return [request._id, "Encrypted message"] as const;
        }
      }),
    );

    setCurrentUserId(currentUser._id);
    setChats(nextChats);
    setRequests(nextRequests);
    setChatPreviews(Object.fromEntries(decryptedChatPreviews));
    setRequestPreviews(Object.fromEntries(previews));
  }, []);

  useEffect(() => {
    void loadInbox()
      .catch((error) => console.error("Failed to load chats and requests", error))
      .finally(() => setLoading(false));
  }, [loadInbox]);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) return;
    const socket = io(import.meta.env.VITE_SOCKET_URL || "http://localhost:4010", {
      transports: ["websocket"],
      withCredentials: true,
      auth: { token },
    });
    socketRef.current = socket;
    const refreshInbox = () => {
      void loadInbox().catch((error) => console.error("Could not refresh message requests", error));
    };
    socket.on("message_request_received", refreshInbox);
    socket.on("message_request_sent", refreshInbox);
    socket.on("message_sent", refreshInbox);
    socket.on("receive_message", refreshInbox);
    socket.on("message_edited", refreshInbox);
    socket.on("message_deleted", refreshInbox);
    socket.on("message_read", refreshInbox);
    socket.on("message_request_resolved", () => {
      setProcessingRequestId(null);
      refreshInbox();
    });
    socket.on("socket_error", (error: { error: string }) => {
      setProcessingRequestId(null);
      setToast(error.error);
      setTimeout(() => setToast(""), 2500);
    });
    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [loadInbox]);

  // Search users dynamically
  useEffect(() => {
    if (!search.trim()) {
      setUsers([]);
      return;
    }

    const timeout = setTimeout(() => {
      Axios.get("/chats/search/" + search)
        .then((res) => setUsers(res.data.users || []))
        .catch(() => console.error("Search failed"));
    }, 400);

    return () => clearTimeout(timeout);
  }, [search]);

  function formatTime(iso: string) {
    const date = new Date(iso);
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    return isToday
      ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : date.toLocaleDateString([], { month: "short", day: "numeric" });
  }

  // Open modal
  const handleOpenModal = (chatId: string) => {
    setSelectedChatId(chatId);
    setModalOpen(true);
    setOpenMenuId(null); // close context menu
  };

  // Delete chat
  const handleDeleteChat = async () => {
    if (!selectedChatId) return;

    try {
      await Axios.delete(`/chats/chat/${selectedChatId}`);
      setChats((prev) => prev.filter((c) => {
        const otherUserId = currentUserId == c.from._id ? c.to._id : c.from._id
        return otherUserId.toString() != selectedChatId
      }));
    } catch {
      alert("Failed to delete chat");
    } finally {
      setModalOpen(false);
      setSelectedChatId(null);
    }
  };

  const incomingRequests = requests.filter(
    (request) =>
      request.recipient._id === currentUserId && request.status === "pending",
  );
  const visibleRequests = requests.filter((request) =>
    requestDirection === "received"
      ? request.recipient._id === currentUserId && request.status === "pending"
      : request.requester._id === currentUserId,
  );

  const resolveRequest = (request: IMessageRequest, action: "accept" | "reject") => {
    if (!socketRef.current?.connected) {
      setToast("Connecting securely. Please try again.");
      return;
    }
    setProcessingRequestId(request._id);
    socketRef.current.emit(
      action === "accept" ? "accept_message_request" : "reject_message_request",
      { requestId: request._id },
    );
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-green-100 to-emerald-200 relative overflow-hidden">
      {/* floating blobs */}
      <motion.div
        className="absolute -top-48 -left-32 w-[600px] h-[600px] bg-emerald-400 rounded-full blur-3xl opacity-25"
        animate={{ scale: [1, 1.1, 1], rotate: [0, 180, 360] }}
        transition={{ duration: 12, repeat: Infinity }}
      />
      <motion.div
        className="absolute -bottom-48 -right-32 w-[600px] h-[600px] bg-green-300 rounded-full blur-3xl opacity-25"
        animate={{ scale: [1, 1.1, 1], rotate: [0, -180, -360] }}
        transition={{ duration: 14, repeat: Infinity }}
      />

      {/* Header */}
      <div className="relative z-10 max-w-3xl mx-auto px-5 pt-8 flex flex-col gap-6">
        <div className="flex justify-between items-center">
          <h1 className="text-3xl font-bold text-gray-800 tracking-tight">
            Chats
          </h1>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-4 top-3.5 text-gray-400 w-5 h-5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search chats..."
            className="w-full pl-12 pr-4 py-3 rounded-xl bg-white/80 shadow-inner border border-gray-200 outline-none focus:ring-2 focus:ring-emerald-300"
          />
        </div>
        <div className="flex gap-2 rounded-2xl bg-white/65 p-1.5 shadow-sm">
          <button
            onClick={() => setActiveTab("chats")}
            className={`flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
              activeTab === "chats" ? "bg-emerald-600 text-white shadow" : "text-gray-600 hover:bg-white"
            }`}
          >
            Chats
          </button>
          <button
            onClick={() => setActiveTab("requests")}
            className={`flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
              activeTab === "requests" ? "bg-emerald-600 text-white shadow" : "text-gray-600 hover:bg-white"
            }`}
          >
            Requests{incomingRequests.length > 0 ? ` · ${incomingRequests.length}` : ""}
          </button>
        </div>
      </div>

      {/* Chats / Search Results */}
      <div className="relative z-10 max-w-3xl mx-auto mt-6 px-5 pb-10">
        {loading ? (
          <div className="text-center text-gray-500 mt-20 text-lg">
            Loading chats...
          </div>
        ) : search.trim() ? users.length > 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col gap-3"
          >
            {users.map((u) => (
              <motion.div
                key={u._id}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className="flex items-center gap-4 p-4 bg-white/70 backdrop-blur-md rounded-2xl shadow-md border border-white/40 cursor-pointer hover:bg-white/90 transition"
                onClick={() => navigate(`/profile/chat/${u._id}`)}
              >
                <img
                  src={
                    u.picture
                      ? import.meta.env.VITE_BASE + u.picture
                      : import.meta.env.VITE_DEFAULT_PIC
                  }
                  className="w-14 h-14 rounded-full object-cover border-2 border-white shadow-md"
                  alt={u.name}
                />
                <div className="flex-1">
                  <h3 className="font-semibold text-gray-800 truncate">
                    {u.name} {u.surname}
                  </h3>
                  <p className="text-sm text-gray-500">@{u.login}</p>
                </div>
              </motion.div>
            ))}
          </motion.div>
        ) : (
          <div className="text-center text-gray-500 mt-20 text-lg">No people found.</div>
        ) : activeTab === "requests" ? (
          <div className="flex flex-col gap-4">
            <div className="flex gap-2">
              {(["received", "sent"] as const).map((direction) => (
                <button
                  key={direction}
                  onClick={() => setRequestDirection(direction)}
                  className={`rounded-full px-4 py-2 text-sm font-semibold capitalize ${
                    requestDirection === direction
                      ? "bg-white text-emerald-700 shadow"
                      : "text-gray-600 hover:bg-white/60"
                  }`}
                >
                  {direction}
                </button>
              ))}
            </div>
            {visibleRequests.length === 0 ? (
              <div className="text-center text-gray-500 mt-16 text-lg">
                {requestDirection === "received"
                  ? "No message requests right now."
                  : "You have no sent requests."}
              </div>
            ) : (
              visibleRequests.map((request) => {
                const contact = request.requester._id === currentUserId
                  ? request.recipient
                  : request.requester;
                const isIncoming = request.recipient._id === currentUserId;
                const canResolve = isIncoming && request.status === "pending";
                return (
                  <div
                    key={request._id}
                    className="flex items-center gap-4 rounded-2xl border border-white/60 bg-white/75 p-4 shadow-md backdrop-blur-md"
                  >
                    <img
                      src={contact.picture ? import.meta.env.VITE_BASE + contact.picture : import.meta.env.VITE_DEFAULT_PIC}
                      className="h-14 w-14 rounded-full border-2 border-white object-cover shadow"
                      alt={contact.name}
                    />
                    <button
                      className="min-w-0 flex-1 text-left"
                      onClick={() => navigate(`/profile/chat/${contact._id}`)}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-gray-800">
                          {contact.name} {contact.surname}
                        </span>
                        <span className={`shrink-0 text-xs font-semibold ${
                          request.status === "rejected" ? "text-red-600" : "text-amber-700"
                        }`}>
                          {request.status === "rejected" ? "Declined" : isIncoming ? "Wants to message you" : "Pending"}
                        </span>
                      </span>
                      <span className="block truncate text-sm text-gray-500">
                        {requestPreviews[request._id] || "Encrypted message"}
                      </span>
                    </button>
                    {canResolve && (
                      <div className="flex shrink-0 gap-2">
                        <button
                          aria-label={`Accept request from ${contact.name}`}
                          disabled={processingRequestId === request._id}
                          onClick={() => resolveRequest(request, "accept")}
                          className="rounded-full bg-emerald-600 p-2.5 text-white transition hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <Check size={18} />
                        </button>
                        <button
                          aria-label={`Reject request from ${contact.name}`}
                          disabled={processingRequestId === request._id}
                          onClick={() => resolveRequest(request, "reject")}
                          className="rounded-full bg-gray-200 p-2.5 text-gray-700 transition hover:bg-red-100 hover:text-red-600 disabled:opacity-50"
                        >
                          <X size={18} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        ) : chats.length === 0 ? (
          <div className="text-center text-gray-500 mt-20 text-lg">
            No chats yet 😴
          </div>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col gap-3"
          >
            {chats.map((chat) => {
              const otherUser =
                chat.from._id === currentUserId ? chat.to : chat.from;
              const isMenuOpen = openMenuId === chat._id;

              return (
                <div key={chat._id} className="relative cursor-pointer">
                  <motion.div
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    className="flex items-center gap-4 p-4 bg-white/70 backdrop-blur-md rounded-2xl shadow-md border border-white/40 cursor-pointer hover:bg-white/90 transition"
                    onClick={() => navigate(`/profile/chat/${otherUser._id}`)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setOpenMenuId(isMenuOpen ? null : chat._id);
                    }}
                  >
                    <div className="relative">
                      <img
                        src={
                          otherUser.picture
                            ? import.meta.env.VITE_BASE + otherUser.picture
                            : import.meta.env.VITE_DEFAULT_PIC
                        }
                        className="w-14 h-14 rounded-full object-cover border-2 border-white shadow-md"
                        alt={otherUser.name}
                      />
                      {chat.to._id === currentUserId && !chat.read && (
                        <span className="absolute -top-1 -right-1 w-3 h-3 bg-emerald-500 rounded-full border border-white shadow" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-center">
                        <h3 className="font-semibold text-gray-800 truncate">
                          {otherUser.name} {otherUser.surname}
                        </h3>
                        <span className="text-xs text-gray-400 ml-2 shrink-0">
                          {formatTime(chat.createdAt)}
                        </span>
                      </div>
                      <p className="text-sm text-gray-500 truncate">
                        {chatPreviews[chat._id] || "🔒 Encrypted message"}
                      </p>
                    </div>
                  </motion.div>

                  {/* Context Menu */}
                  <AnimatePresence>
                    {isMenuOpen && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.9 }}
                        className="absolute top-12 right-4 bg-white rounded-lg shadow-lg border border-gray-200 z-20 overflow-hidden"
                      >
                        <button
                          className="flex items-center gap-2 px-4 py-2 text-sm w-full hover:bg-red-100 text-red-600"
                          onClick={() => {
                            const otherUserId = currentUserId == chat.from._id ? chat.to._id : chat.from._id
                            handleOpenModal(otherUserId.toString())
                          }}
                        >
                          <Trash2 size={16} /> Delete Chat
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </motion.div>
        )}
      </div>

      {/* Delete Chat Modal */}
      <DeleteChatModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onDelete={handleDeleteChat}
      />
      {toast && (
        <div role="status" className="fixed bottom-6 left-1/2 z-30 -translate-x-1/2 rounded-xl bg-gray-900 px-5 py-3 text-sm font-semibold text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
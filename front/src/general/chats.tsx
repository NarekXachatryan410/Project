import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, MessageCircle, Search, Trash2, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Axios } from "../api/api";
import type { IUser, IChatPreview, IMessageRequest } from "../lib/types";
import io, { type Socket } from "socket.io-client";
import { decryptMessageContent, directMessageContext, initializeEncryptionDevice } from "../lib/encryption";
import DeleteChatModal from "../modals/deleteChat";

export default function ChatsPage() {
  const [chats, setChats] = useState<IChatPreview[]>([]);
  const [requests, setRequests] = useState<IMessageRequest[]>([]);
  const [users, setUsers] = useState<IUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<"chats" | "requests">("chats");
  const [requestDirection, setRequestDirection] = useState<"received" | "sent">("received");
  const [currentUserId, setCurrentUserId] = useState("");
  const [chatPreviews, setChatPreviews] = useState<Record<string, string>>({});
  const [requestPreviews, setRequestPreviews] = useState<Record<string, string>>({});
  const [processingRequestId, setProcessingRequestId] = useState<string | null>(null);
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const socketRef = useRef<Socket | null>(null);
  const navigate = useNavigate();

  const loadInbox = useCallback(async () => {
    const [chatResponse, requestResponse, accountResponse] = await Promise.all([
      Axios.get("/chats"),
      Axios.get("/chats/requests"),
      Axios.get("/account/me"),
    ]);
    const currentUser = accountResponse.data.user as IUser;
    const identity = await initializeEncryptionDevice(currentUser._id);
    const nextChats = chatResponse.data.chats as IChatPreview[];
    const nextRequests = requestResponse.data.requests as IMessageRequest[];

    const chatPreviewEntries = await Promise.all(nextChats.map(async (chat) => {
      const peer = chat.from._id === currentUser._id ? chat.to : chat.from;
      try {
        const content = await decryptMessageContent(chat, currentUser._id, identity, directMessageContext(currentUser._id, peer._id));
        return [chat._id, content.text || (content.attachmentName ? `Attachment: ${content.attachmentName}` : "Sent a message")] as const;
      } catch {
        return [chat._id, "Encrypted message"] as const;
      }
    }));
    const requestPreviewEntries = await Promise.all(nextRequests.map(async (request) => {
      if (!request.initialMessage) return [request._id, "Message request"] as const;
      const outgoing = request.requester._id === currentUser._id;
      const peer = outgoing ? request.recipient : request.requester;
      try {
        const content = await decryptMessageContent(request.initialMessage, currentUser._id, identity, directMessageContext(currentUser._id, peer._id));
        return [request._id, content.text || "Encrypted message"] as const;
      } catch {
        return [request._id, "Encrypted message"] as const;
      }
    }));
    setCurrentUserId(currentUser._id);
    setChats(nextChats);
    setRequests(nextRequests);
    setChatPreviews(Object.fromEntries(chatPreviewEntries));
    setRequestPreviews(Object.fromEntries(requestPreviewEntries));
  }, []);

  useEffect(() => {
    void loadInbox().catch(console.error).finally(() => setLoading(false));
  }, [loadInbox]);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) return;
    const socket = io(import.meta.env.VITE_SOCKET_URL || "http://localhost:4010", { transports: ["websocket"], withCredentials: true, auth: { token } });
    socketRef.current = socket;
    const refresh = () => void loadInbox().catch(console.error);
    ["message_request_received", "message_request_sent", "message_sent", "receive_message", "message_edited", "message_deleted", "message_read", "message_request_resolved"].forEach((event) => socket.on(event, refresh));
    socket.on("message_request_resolved", () => setProcessingRequestId(null));
    socket.on("socket_error", (data: { error: string }) => setToast(data.error));
    return () => { socket.disconnect(); socketRef.current = null; };
  }, [loadInbox]);

  useEffect(() => {
    if (!search.trim()) {
      setUsers([]);
      return;
    }
    const timeout = window.setTimeout(() => {
      Axios.get("/chats/search/" + encodeURIComponent(search.trim())).then((response) => setUsers(response.data.users || [])).catch(console.error);
    }, 350);
    return () => window.clearTimeout(timeout);
  }, [search]);

  const resolveRequest = (request: IMessageRequest, action: "accept" | "reject") => {
    if (!socketRef.current?.connected) return setToast("Connecting securely. Please try again.");
    setProcessingRequestId(request._id);
    socketRef.current.emit(action === "accept" ? "accept_message_request" : "reject_message_request", { requestId: request._id });
  };

  const deleteChat = async () => {
    if (!selectedChatId) return;
    try {
      await Axios.delete(`/chats/chat/${selectedChatId}`);
      setChats((previous) => previous.filter((chat) => (chat.from._id === currentUserId ? chat.to._id : chat.from._id) !== selectedChatId));
    } catch {
      setToast("Failed to delete chat");
    } finally {
      setModalOpen(false);
      setSelectedChatId(null);
    }
  };

  const formatTime = (iso: string) => {
    const date = new Date(iso);
    return date.toDateString() === new Date().toDateString()
      ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : date.toLocaleDateString([], { month: "short", day: "numeric" });
  };

  const incomingRequests = requests.filter((request) => request.recipient._id === currentUserId && request.status === "pending");
  const visibleRequests = requests.filter((request) => requestDirection === "received"
    ? request.recipient._id === currentUserId && request.status === "pending"
    : request.requester._id === currentUserId);

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#f7f8f3] px-5 py-8 sm:px-8 lg:px-12">
      <div className="pointer-events-none absolute -right-48 top-14 h-96 w-96 rounded-full bg-[#e7edda] opacity-70 blur-3xl" />
      <motion.section initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} className="relative mx-auto max-w-4xl">
        <div className="mb-7">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#57906d]">Conversations</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Chats</h1>
        </div>
        <div className="relative">
          <Search className="absolute left-5 top-1/2 -translate-y-1/2 text-[#6f917e]" size={20} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search chats or people" className="w-full rounded-2xl border border-[#dfe7dc] bg-white/90 py-4 pl-14 pr-5 text-[#244638] shadow-[0_18px_50px_-35px_rgba(24,68,48,0.35)] outline-none placeholder:text-[#a2b0a5] focus:border-[#77a98a] focus:ring-4 focus:ring-emerald-800/10" />
        </div>
        {!search.trim() && (
          <div className="mt-5 flex rounded-2xl border border-[#edf1e9] bg-white/70 p-1.5">
            {(["chats", "requests"] as const).map((tab) => (
              <button key={tab} type="button" onClick={() => setActiveTab(tab)} className={`flex-1 rounded-xl py-2.5 text-sm font-semibold capitalize transition ${activeTab === tab ? "bg-[#176b4d] text-white shadow-md" : "text-[#60786c] hover:bg-[#f2f5ef]"}`}>
                {tab}{tab === "requests" && incomingRequests.length > 0 ? ` · ${incomingRequests.length}` : ""}
              </button>
            ))}
          </div>
        )}

        <div className="mt-5">
          {loading ? (
            <div className="py-16 text-center text-sm font-semibold text-[#819287]">Loading conversations...</div>
          ) : search.trim() ? (
            users.length ? (
              <div className="grid gap-3">
                {users.map((user) => (
                  <motion.button key={user._id} whileHover={{ y: -2 }} type="button" onClick={() => navigate(`/profile/chat/${user._id}`)} className="flex items-center gap-4 rounded-2xl border border-[#edf1e9] bg-white/85 p-4 text-left shadow-[0_12px_35px_-28px_rgba(24,68,48,0.4)]">
                    <img src={user.picture ? import.meta.env.VITE_BASE + user.picture : import.meta.env.VITE_DEFAULT_PIC} alt="" className="h-14 w-14 rounded-full object-cover ring-4 ring-[#edf4ed]" />
                    <div className="min-w-0 flex-1"><p className="truncate font-semibold text-[#244638]">{user.name} {user.surname}</p><p className="text-sm text-[#819287]">@{user.login}</p></div>
                  </motion.button>
                ))}
              </div>
            ) : <div className="py-16 text-center text-sm text-[#819287]">No people found.</div>
          ) : activeTab === "requests" ? (
            <div>
              <div className="mb-4 flex gap-2">
                {(["received", "sent"] as const).map((direction) => (
                  <button key={direction} type="button" onClick={() => setRequestDirection(direction)} className={`rounded-full px-4 py-2 text-sm font-semibold capitalize ${requestDirection === direction ? "bg-[#e5f1e6] text-[#397455]" : "text-[#819287] hover:bg-white"}`}>{direction}</button>
                ))}
              </div>
              {visibleRequests.length === 0 ? (
                <div className="flex min-h-56 flex-col items-center justify-center rounded-[2rem] border border-[#edf1e9] bg-white/60 text-center"><MessageCircle className="text-[#57906d]" /><p className="mt-3 font-semibold text-[#31584b]">{requestDirection === "received" ? "No message requests" : "No sent requests"}</p></div>
              ) : visibleRequests.map((request) => {
                const contact = request.requester._id === currentUserId ? request.recipient : request.requester;
                const incoming = request.recipient._id === currentUserId;
                return (
                  <motion.div key={request._id} whileHover={{ y: -2 }} className="mb-3 flex items-center gap-4 rounded-2xl border border-[#edf1e9] bg-white/85 p-4">
                    <img src={contact.picture ? import.meta.env.VITE_BASE + contact.picture : import.meta.env.VITE_DEFAULT_PIC} alt="" className="h-14 w-14 rounded-full object-cover ring-4 ring-[#edf4ed]" />
                    <button type="button" onClick={() => navigate(`/profile/chat/${contact._id}`)} className="min-w-0 flex-1 text-left"><p className="truncate font-semibold text-[#244638]">{contact.name} {contact.surname}</p><p className="truncate text-sm text-[#819287]">{requestPreviews[request._id] || "Encrypted message"}</p></button>
                    {incoming && request.status === "pending" && (
                      <div className="flex gap-2">
                        <button type="button" aria-label="Accept" disabled={processingRequestId === request._id} onClick={() => resolveRequest(request, "accept")} className="flex h-10 w-10 items-center justify-center rounded-full bg-[#176b4d] text-white disabled:opacity-50"><Check size={18} /></button>
                        <button type="button" aria-label="Reject" disabled={processingRequestId === request._id} onClick={() => resolveRequest(request, "reject")} className="flex h-10 w-10 items-center justify-center rounded-full bg-[#f2f5ef] text-[#60786c] disabled:opacity-50"><X size={18} /></button>
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </div>
          ) : chats.length === 0 ? (
            <div className="flex min-h-56 flex-col items-center justify-center rounded-[2rem] border border-[#edf1e9] bg-white/60 text-center"><MessageCircle className="text-[#57906d]" /><p className="mt-3 font-semibold text-[#31584b]">No chats yet</p><p className="mt-1 text-sm text-[#819287]">Search for someone to start a conversation.</p></div>
          ) : (
            <AnimatePresence>
              {chats.map((chat) => {
                const peer = chat.from._id === currentUserId ? chat.to : chat.from;
                const menuOpen = openMenuId === chat._id;
                return (
                  <motion.div key={chat._id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="relative mb-3">
                    <motion.button whileHover={{ y: -2 }} type="button" onClick={() => navigate(`/profile/chat/${peer._id}`)} onContextMenu={(event) => { event.preventDefault(); setOpenMenuId(menuOpen ? null : chat._id); }} className="flex w-full items-center gap-4 rounded-2xl border border-[#edf1e9] bg-white/85 p-4 text-left shadow-[0_12px_35px_-28px_rgba(24,68,48,0.4)]">
                      <div className="relative"><img src={peer.picture ? import.meta.env.VITE_BASE + peer.picture : import.meta.env.VITE_DEFAULT_PIC} alt="" className="h-14 w-14 rounded-full object-cover ring-4 ring-[#edf4ed]" />{chat.to._id === currentUserId && !chat.read && <span className="absolute right-0 top-0 h-3 w-3 rounded-full border-2 border-white bg-[#58a579]" />}</div>
                      <div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-3"><p className="truncate font-semibold text-[#244638]">{peer.name} {peer.surname}</p><span className="shrink-0 text-xs text-[#819287]">{formatTime(chat.createdAt)}</span></div><p className="mt-1 truncate text-sm text-[#819287]">{chatPreviews[chat._id] || "Encrypted message"}</p></div>
                    </motion.button>
                    {menuOpen && <div className="absolute right-3 top-12 z-20 rounded-xl border border-[#edf1e9] bg-white p-1.5 shadow-xl"><button type="button" onClick={() => { setSelectedChatId(peer._id); setModalOpen(true); setOpenMenuId(null); }} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"><Trash2 size={16} /> Delete</button></div>}
                  </motion.div>
                );
              })}
            </AnimatePresence>
          )}
        </div>
      </motion.section>
      <DeleteChatModal isOpen={modalOpen} onClose={() => setModalOpen(false)} onDelete={deleteChat} />
      {toast && <div role="status" className="fixed bottom-6 left-1/2 z-30 -translate-x-1/2 rounded-full bg-[#173b30] px-5 py-3 text-sm font-semibold text-white shadow-xl">{toast}</div>}
    </main>
  );
}

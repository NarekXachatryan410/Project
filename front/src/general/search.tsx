import { motion } from "framer-motion";
import { ArrowLeft, Search as SearchIcon, Users } from "lucide-react";
import { useEffect, useState } from "react";
import type { IUser } from "../lib/types";
import { Axios } from "../api/api";
import { useNavigate } from "react-router-dom";

export default function SearchPage() {
  const [text, setText] = useState("");
  const [users, setUsers] = useState<IUser[]>([]);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!text.trim()) {
      setUsers([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const timeout = window.setTimeout(() => {
      Axios.get("/account/search/" + encodeURIComponent(text.trim()))
        .then((response) => setUsers(response.data.users || []))
        .catch((error) => console.error(error))
        .finally(() => setLoading(false));
    }, 350);
    return () => window.clearTimeout(timeout);
  }, [text]);

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#f7f8f3] px-5 py-8 sm:px-8 lg:px-12">
      <div className="pointer-events-none absolute -right-40 top-16 h-96 w-96 rounded-full bg-[#e7edda] opacity-70 blur-3xl" />
      <motion.section initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} className="relative mx-auto max-w-4xl">
        <div className="mb-8 flex items-center gap-4">
          <button type="button" onClick={() => navigate(-1)} className="flex h-11 w-11 items-center justify-center rounded-full border border-[#dfe7dc] bg-white text-[#31584b] transition hover:-translate-x-0.5" aria-label="Go back">
            <ArrowLeft size={19} />
          </button>
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#57906d]">Discover people</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">Search</h1>
          </div>
        </div>

        <div className="relative">
          <SearchIcon className="absolute left-5 top-1/2 -translate-y-1/2 text-[#6f917e]" size={20} />
          <input
            type="search"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Search for a name or username"
            autoFocus
            className="w-full rounded-2xl border border-[#dfe7dc] bg-white/90 py-4 pl-14 pr-5 text-[#244638] shadow-[0_18px_50px_-35px_rgba(24,68,48,0.35)] outline-none transition placeholder:text-[#a2b0a5] focus:border-[#77a98a] focus:ring-4 focus:ring-emerald-800/10"
          />
        </div>

        <div className="mt-6">
          {!text.trim() ? (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex min-h-72 flex-col items-center justify-center rounded-[2rem] border border-[#edf1e9] bg-white/60 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#e5f1e6] text-[#32815d]"><Users size={24} /></span>
              <h2 className="mt-4 font-semibold text-[#31584b]">Find someone to talk to</h2>
              <p className="mt-1 text-sm text-[#819287]">Search by name or username.</p>
            </motion.div>
          ) : loading ? (
            <div className="py-16 text-center text-sm font-semibold text-[#819287]">Searching...</div>
          ) : users.length === 0 ? (
            <div className="py-16 text-center">
              <p className="font-semibold text-[#31584b]">No people found</p>
              <p className="mt-1 text-sm text-[#819287]">Try another name or username.</p>
            </div>
          ) : (
            <div className="grid gap-3">
              {users.map((user, index) => (
                <motion.button
                  key={user._id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.05 }}
                  whileHover={{ y: -2 }}
                  type="button"
                  onClick={() => navigate("/profile/search/account/" + user._id)}
                  className="flex items-center gap-4 rounded-2xl border border-[#edf1e9] bg-white/85 p-4 text-left shadow-[0_12px_35px_-28px_rgba(24,68,48,0.4)] transition hover:border-[#cfe0d1]"
                >
                  <img src={user.picture ? import.meta.env.VITE_BASE + user.picture : import.meta.env.VITE_DEFAULT_PIC} alt="" className="h-14 w-14 rounded-full object-cover ring-4 ring-[#edf4ed]" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-[#244638]">{user.name} {user.surname}</p>
                    <p className="mt-0.5 text-sm text-[#819287]">@{user.login}</p>
                  </div>
                  <span className="rounded-full bg-[#edf5ed] px-3 py-1.5 text-xs font-semibold text-[#397455]">View</span>
                </motion.button>
              ))}
            </div>
          )}
        </div>
      </motion.section>
    </main>
  );
}

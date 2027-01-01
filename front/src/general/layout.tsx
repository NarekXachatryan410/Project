"use client";
import { useEffect, useState } from "react";
import { Outlet, NavLink, Navigate } from "react-router-dom";
import { MessageCircle, Search, Settings, User, Users } from "lucide-react";
import { motion } from "framer-motion";
import { isAxiosError } from "axios";
import { Axios } from "../api/api";
import type { IUser } from "../lib/types";
import { initializeEncryptionDevice } from "../lib/encryption";

export default function Layout() {
  const [user, setUser] = useState<IUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [encryptionError, setEncryptionError] = useState("");

  const navItems = [
    { id: "1", name: "Profile", to: "/profile", icon: <User className="w-5 h-5 mr-3" /> },
    { id: "2", name: "Search", to: "/profile/search", icon: <Search className="w-5 h-5 mr-3" /> },
    { id: "3", name: "Settings", to: "/profile/settings", icon: <Settings className="w-5 h-5 mr-3" /> },
    { id: "4", name: "Chats", to: "/profile/chats", icon: <MessageCircle className="w-5 h-5 mr-3" /> },
    { id: "5", name: "Groups", to: "/profile/groups", icon: <Users className="w-5 h-5 mr-3" /> }
  ];

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      setLoading(false);
      return;
    }

    const initialize = async () => {
      try {
        await Axios.get("/verify", { headers: { authorization: `Bearer ${token}` } });
        const account = await Axios.get("/account/me");
        const verifiedUser = account.data.user as IUser;
        setUser(verifiedUser);
        try {
          await initializeEncryptionDevice(verifiedUser._id);
          const updatedAccount = await Axios.get("/account/me");
          setUser(updatedAccount.data.user as IUser);
        } catch (error) {
          setEncryptionError(
            error instanceof Error ? error.message : "Could not initialize secure messaging.",
          );
        }
      } catch (error) {
        if (isAxiosError(error) && error.response?.status === 401) {
          localStorage.removeItem("token");
        } else {
          setEncryptionError(
            error instanceof Error ? error.message : "Could not initialize secure messaging.",
          );
        }
      } finally {
        setLoading(false);
      }
    };
    void initialize();
  }, []);

  if (loading)
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f7f8f3] text-[#60786c]">
        <span className="rounded-full border border-[#dce8dc] bg-white px-5 py-3 text-sm font-semibold shadow-sm">Loading your profile...</span>
      </div>
    );

  if (!user) return <Navigate to="/login" replace />;

  return (
    <div className="min-h-screen flex bg-[#f7f8f3] text-[#173b30]">
      {/* Sidebar */}
      <motion.div
        initial={{ x: -100, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ type: "spring", duration: 0.8 }}
        className="w-64 flex flex-col px-5 py-6 border-r border-[#e7ede5] bg-white/90 text-[#31584b]"
      >
        <div className="mb-8 flex items-center gap-3 px-2">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#176b4d] text-white shadow-lg shadow-emerald-950/10">
            <MessageCircle size={21} strokeWidth={2.4} />
          </span>
          <div>
            <span className="block text-xl font-bold tracking-tight">convo</span>
            <span className="block max-w-32 truncate text-xs text-[#819287]">{user?.name || "Profile"}</span>
          </div>
        </div>

        <div className="flex-1 space-y-3">
          {navItems.map((item, index) => (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.1 * index }}
            >
              <NavLink
                to={item.to}
                end={item.to === "/profile"}
                className={({ isActive }) =>
                  `flex items-center px-4 py-3 rounded-xl font-medium transition-all duration-300 ${
                    isActive
                      ? "bg-[#e5f1e6] text-[#176b4d] shadow-sm"
                      : "text-[#60786c] hover:bg-[#f2f5ef] hover:text-[#31584b]"
                  }`
                }
              >
                {item.icon}
                {item.name}
              </NavLink>
            </motion.div>
          ))}
        </div>

      </motion.div>

      {/* Main Content */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.3 }}
        className="flex-1 overflow-y-auto rounded-l-3xl"
      >
        {encryptionError && (
          <div role="alert" className="mx-6 mt-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Secure messaging could not be initialized: {encryptionError}
          </div>
        )}
        {/* Inner content padding added inside, not on scrollable container */}
        <div className="min-h-full">
          <Outlet context={{ user, setUser }} />
        </div>
      </motion.div>
    </div>
  );
}

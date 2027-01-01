import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { Camera, LogOut, Trash2, UserRound } from "lucide-react";
import type { IUser } from "../lib/types";
import { useOutletContext, useNavigate } from "react-router-dom";
import { Axios } from "../api/api";
import LogoutModal from "../modals/logoutModal";
import DeletePictureModal from "../modals/deletePicModal";

interface IContext {
  user: IUser;
  setUser: React.Dispatch<React.SetStateAction<IUser | null>>;
}

export default function ProfilePage() {
  const { user, setUser } = useOutletContext<IContext>();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [preview, setPreview] = useState(user.picture || import.meta.env.VITE_DEFAULT_PIC || "");
  const [loading, setLoading] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  const pictureSource = preview
    ? preview.startsWith("blob:") || preview.startsWith("http")
      ? preview
      : `${import.meta.env.VITE_BASE || ""}${preview}`
    : undefined;

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setPreview(URL.createObjectURL(file));
    const formData = new FormData();
    formData.append("picture", file);
    try {
      setLoading(true);
      const response = await Axios.patch("/account/upload", formData);
      if (response.data.url) {
        setPreview(response.data.url);
        setUser({ ...user, picture: response.data.url });
      }
    } catch (error) {
      console.error("Upload failed:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    try {
      setLoading(true);
      await Axios.patch("/account/picture/delete");
      const defaultPicture = import.meta.env.VITE_DEFAULT_PIC || "";
      setPreview(defaultPicture);
      setUser({ ...user, picture: defaultPicture });
    } catch (error) {
      console.error("Delete picture failed:", error);
    } finally {
      setLoading(false);
      setShowDeleteModal(false);
    }
  };

  const handleLogout = async () => {
    try {
      await Axios.post("/logout");
    } finally {
      localStorage.removeItem("token");
      navigate("/login");
    }
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#f7f8f3] px-5 py-8 sm:px-8 lg:px-12">
      <div className="pointer-events-none absolute -left-52 top-20 h-96 w-96 rounded-full bg-[#d6eadb] opacity-60 blur-3xl" />
      <motion.section
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative mx-auto max-w-5xl"
      >
        <div className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#57906d]">Your profile</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Hello, {user.name}.</h1>
        </div>

        <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
          <motion.div whileHover={{ y: -3 }} className="rounded-[2rem] border border-[#e7ede5] bg-white/80 p-7 text-center shadow-[0_24px_70px_-38px_rgba(24,68,48,0.35)]">
            <div className="relative mx-auto h-44 w-44">
              <img
                src={pictureSource}
                alt={`${user.name} ${user.surname}`}
                className={`h-44 w-44 rounded-full object-cover ring-8 ring-[#edf4ed] ${loading ? "animate-pulse opacity-60" : ""}`}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="absolute bottom-1 right-1 flex h-11 w-11 items-center justify-center rounded-full bg-[#176b4d] text-white shadow-lg transition hover:scale-105 hover:bg-[#10583e]"
                aria-label="Change profile picture"
              >
                <Camera size={19} />
              </button>
              <button
                type="button"
                onClick={() => setShowDeleteModal(true)}
                className="absolute right-1 top-1 flex h-9 w-9 items-center justify-center rounded-full border border-[#ead8d4] bg-white text-red-600 shadow-sm transition hover:scale-105"
                aria-label="Delete profile picture"
              >
                <Trash2 size={16} />
              </button>
              <input ref={fileInputRef} type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
            </div>
            <h2 className="mt-6 text-xl font-semibold">{user.name} {user.surname}</h2>
            <p className="mt-1 text-sm text-[#819287]">@{user.login}</p>
          </motion.div>

          <div className="grid content-start gap-4">
            <section className="rounded-[2rem] border border-[#e7ede5] bg-white/80 p-6 shadow-[0_24px_70px_-38px_rgba(24,68,48,0.25)] sm:p-8">
              <div className="mb-5 flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#e5f1e6] text-[#32815d]"><UserRound size={20} /></span>
                <div>
                  <h2 className="font-semibold">Account details</h2>
                  <p className="text-sm text-[#819287]">Your public profile information</p>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  ["First name", user.name],
                  ["Surname", user.surname],
                  ["Username", `@${user.login}`],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-2xl border border-[#edf1e9] bg-[#fbfcf8] px-4 py-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#819287]">{label}</p>
                    <p className="mt-1 font-semibold text-[#31584b]">{value}</p>
                  </div>
                ))}
              </div>
            </section>

            <button
              type="button"
              onClick={() => setShowLogoutModal(true)}
              className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border border-[#ead8d4] bg-white px-6 font-semibold text-red-700 transition hover:-translate-y-0.5 hover:border-red-200 hover:bg-red-50"
            >
              <LogOut size={18} /> Log out
            </button>
          </div>
        </div>
      </motion.section>
      <LogoutModal isOpen={showLogoutModal} onClose={() => setShowLogoutModal(false)} onConfirm={handleLogout} />
      <DeletePictureModal isOpen={showDeleteModal} onClose={() => setShowDeleteModal(false)} onConfirm={handleDelete} />
    </main>
  );
}

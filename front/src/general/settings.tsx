import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Eye, EyeOff, LockKeyhole, ShieldCheck, UserRound } from "lucide-react";
import { Axios } from "../api/api";
import { useOutletContext } from "react-router-dom";
import type { IOutletContext } from "../lib/types";
import { getCurrentEncryptionDeviceId } from "../lib/encryption";

export default function SettingsPage() {
  const { user, setUser } = useOutletContext<IOutletContext>();
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [surname, setSurname] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [currentDeviceId, setCurrentDeviceId] = useState<string | null>(null);

  useEffect(() => setCurrentDeviceId(getCurrentEncryptionDeviceId(user._id)), [user._id]);

  const inputClass = "w-full rounded-2xl border border-[#dfe7dc] bg-[#fbfcf8] px-4 py-3.5 text-[#244638] outline-none placeholder:text-[#a2b0a5] focus:border-[#77a98a] focus:ring-4 focus:ring-emerald-800/10";

  const updateUsername = async () => {
    if (!username.trim()) return setMessage("Username cannot be empty");
    try {
      setLoading(true);
      const response = await Axios.patch("/account/update-username", { login: username.trim() });
      setUser({ ...user, login: username.trim() });
      setUsername("");
      setMessage(response.data.message || "Username updated");
    } catch (error: unknown) {
      const apiError = error as { response?: { data?: { error?: string } } };
      setMessage(apiError.response?.data?.error || "Failed to update username");
    } finally {
      setLoading(false);
    }
  };

  const updateName = async () => {
    if (!name.trim() && !surname.trim()) return setMessage("Enter a name or surname");
    try {
      setLoading(true);
      const nextName = name.trim() || user.name;
      const nextSurname = surname.trim() || user.surname;
      const response = await Axios.patch("/account/update-name-surname", { name: nextName, surname: nextSurname });
      setUser({ ...user, name: nextName, surname: nextSurname });
      setName("");
      setSurname("");
      setMessage(response.data.message || "Name and surname updated");
    } catch (error: unknown) {
      const apiError = error as { response?: { data?: { error?: string } } };
      setMessage(apiError.response?.data?.error || "Failed to update name");
    } finally {
      setLoading(false);
    }
  };

  const updatePassword = async () => {
    if (!currentPassword || !newPassword || !confirmPassword) return setMessage("All password fields are required");
    if (newPassword !== confirmPassword) return setMessage("Passwords do not match");
    try {
      setLoading(true);
      const response = await Axios.patch("/account/update-password", { currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setMessage(response.data.message || "Password updated");
    } catch (error: unknown) {
      const apiError = error as { response?: { data?: { error?: string } } };
      setMessage(apiError.response?.data?.error || "Failed to update password");
    } finally {
      setLoading(false);
    }
  };

  const revokeDevice = async (deviceId: string) => {
    if (!window.confirm("Revoke this device from receiving future encrypted messages?")) return;
    try {
      await Axios.delete(`/account/encryption-devices/${encodeURIComponent(deviceId)}`);
      setUser({ ...user, encryptionDevices: user.encryptionDevices?.filter((device) => device.deviceId !== deviceId) });
      setMessage("Device revoked");
    } catch {
      setMessage("Could not revoke this encryption device");
    }
  };

  const cards = [
    {
      icon: UserRound,
      title: "Profile details",
      description: "Keep your name and username current",
      content: (
        <div className="space-y-3">
          <input value={username} onChange={(event) => setUsername(event.target.value)} placeholder={`Username · @${user.login}`} className={inputClass} />
          <button type="button" disabled={loading} onClick={() => void updateUsername()} className="w-full rounded-xl bg-[#edf5ed] py-3 text-sm font-semibold text-[#397455] transition hover:bg-[#dcefe0] disabled:opacity-50">Update username</button>
          <div className="grid gap-3 pt-2 sm:grid-cols-2">
            <input value={name} onChange={(event) => setName(event.target.value)} placeholder="New first name" className={inputClass} />
            <input value={surname} onChange={(event) => setSurname(event.target.value)} placeholder="New surname" className={inputClass} />
          </div>
          <button type="button" disabled={loading} onClick={() => void updateName()} className="w-full rounded-xl bg-[#edf5ed] py-3 text-sm font-semibold text-[#397455] transition hover:bg-[#dcefe0] disabled:opacity-50">Update name</button>
        </div>
      ),
    },
    {
      icon: LockKeyhole,
      title: "Password",
      description: "Use a strong, unique password",
      content: (
        <div className="space-y-3">
          {[["Current password", currentPassword, setCurrentPassword], ["New password", newPassword, setNewPassword], ["Confirm password", confirmPassword, setConfirmPassword]].map(([label, value, setter]) => (
            <div key={String(label)} className="relative">
              <input type={showPasswords ? "text" : "password"} value={String(value)} onChange={(event) => (setter as React.Dispatch<React.SetStateAction<string>>)(event.target.value)} placeholder={String(label)} className={`${inputClass} pr-12`} />
              <button type="button" onClick={() => setShowPasswords((visible) => !visible)} className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-[#60786c] hover:bg-[#edf3ec]" aria-label={showPasswords ? "Hide passwords" : "Show passwords"}>
                {showPasswords ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          ))}
          <button type="button" disabled={loading} onClick={() => void updatePassword()} className="w-full rounded-xl bg-[#176b4d] py-3 text-sm font-semibold text-white transition hover:bg-[#10583e] disabled:opacity-50">Update password</button>
        </div>
      ),
    },
  ];

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#f7f8f3] px-5 py-8 sm:px-8 lg:px-12">
      <div className="pointer-events-none absolute -right-40 top-20 h-96 w-96 rounded-full bg-[#e7edda] opacity-70 blur-3xl" />
      <motion.section initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} className="relative mx-auto max-w-5xl">
        <div className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#57906d]">Preferences</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Settings</h1>
        </div>
        {message && <motion.div role="status" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="mb-5 rounded-2xl border border-[#dfe7dc] bg-white px-5 py-3 text-sm font-medium text-[#31584b]">{message}</motion.div>}
        <div className="grid gap-5 lg:grid-cols-2">
          {cards.map(({ icon: Icon, title, description, content }) => (
            <motion.article key={title} whileHover={{ y: -3 }} className="rounded-[2rem] border border-[#edf1e9] bg-white/85 p-6 shadow-[0_24px_70px_-38px_rgba(24,68,48,0.35)]">
              <div className="mb-5 flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#e5f1e6] text-[#32815d]"><Icon size={20} /></span>
                <div><h2 className="font-semibold">{title}</h2><p className="text-sm text-[#819287]">{description}</p></div>
              </div>
              {content}
            </motion.article>
          ))}
        </div>

        <motion.section whileHover={{ y: -2 }} className="mt-5 rounded-[2rem] border border-[#edf1e9] bg-white/85 p-6 shadow-[0_24px_70px_-38px_rgba(24,68,48,0.35)]">
          <div className="mb-5 flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#e5f1e6] text-[#32815d]"><ShieldCheck size={20} /></span>
            <div><h2 className="font-semibold">Encryption devices</h2><p className="text-sm text-[#819287]">Manage devices that can receive new encrypted messages</p></div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {(user.encryptionDevices || []).map((device) => {
              const isCurrent = device.deviceId === currentDeviceId;
              return (
                <div key={device.deviceId} className="flex items-center justify-between gap-3 rounded-2xl border border-[#edf1e9] bg-[#fbfcf8] p-4">
                  <div className="min-w-0"><p className="truncate text-sm font-semibold text-[#31584b]">{isCurrent ? "This device" : `Device ${device.deviceId.slice(0, 8)}`}</p>{device.createdAt && <p className="mt-1 text-xs text-[#819287]">Added {new Date(device.createdAt).toLocaleDateString()}</p>}</div>
                  {!isCurrent && <button type="button" onClick={() => void revokeDevice(device.deviceId)} className="text-xs font-semibold text-red-600 hover:underline">Revoke</button>}
                </div>
              );
            })}
          </div>
        </motion.section>
      </motion.section>
    </main>
  );
}

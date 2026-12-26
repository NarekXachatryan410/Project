import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ShieldCheck } from "lucide-react";
import { Axios } from "../api/api";
import { useOutletContext } from "react-router-dom";
import type { IOutletContext } from "../lib/types";
import { getCurrentEncryptionDeviceId } from "../lib/encryption";

export default function SettingsPage() {
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [surname, setSurname] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [currentDeviceId, setCurrentDeviceId] = useState<string | null>(null);

  const { user, setUser } = useOutletContext<IOutletContext>();

  useEffect(() => {
    setCurrentDeviceId(getCurrentEncryptionDeviceId(user._id));
  }, [user._id]);

  // 🟢 UPDATE USERNAME
  const handleUpdateUsername = async () => {
    if (!username.trim()) return setMessage("Username cannot be empty");
    try {
      setLoading(true);
      const res = await Axios.patch("/account/update-username", { login: username });
      setMessage(res.data.message || "Username updated successfully");
      setUser({ ...user, login: username });
      setUsername("");
    } catch (err: unknown) {
      if (err instanceof Error) setMessage(err.message);
      else setMessage("Failed to update username");
    } finally {
      setLoading(false);
    }
  };

  // 🟢 UPDATE NAME & SURNAME
  const handleUpdateNameSurname = async () => {
    if (!name.trim() && !surname.trim())
      return setMessage("Please fill name or surname");
    try {
      setLoading(true);
      const res = await Axios.patch("/account/update-name-surname", { name, surname });
      setMessage(res.data.message || "Name and surname updated successfully");
      setUser({ ...user, name: name ? name : user.surname, surname: surname ? surname : user.surname });
      setName("");
      setSurname("");
    } catch (err: unknown) {
      if (err instanceof Error) setMessage(err.message);
      else setMessage("Failed to update name/surname");
    } finally {
      setLoading(false);
    }
  };

  // 🟢 UPDATE PASSWORD
  const handleUpdatePassword = async () => {
    if (!currentPassword || !newPassword || !confirmPassword)
      return setMessage("All password fields are required");
    if (newPassword !== confirmPassword)
      return setMessage("Passwords do not match");

    try {
      setLoading(true);
      const res = await Axios.patch("/account/update-password", {
        currentPassword,
        newPassword,
      });
      setMessage(res.data.message || "Password updated successfully");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch {
      setMessage("Failed to update password");
    } finally {
      setLoading(false);
    }
  };

  const revokeEncryptionDevice = async (deviceId: string) => {
    if (!window.confirm("Revoke this device from receiving future encrypted messages?")) return;
    try {
      await Axios.delete(`/account/encryption-devices/${encodeURIComponent(deviceId)}`);
      setUser({
        ...user,
        encryptionDevices: user.encryptionDevices?.filter((device) => device.deviceId !== deviceId),
      });
      setMessage("Device revoked. This cannot remove messages already decrypted on that device.");
    } catch (error) {
      console.error("Failed to revoke encryption device:", error);
      setMessage("Could not revoke this encryption device.");
    }
  };

  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-emerald-200 via-teal-100 to-emerald-300 flex flex-col items-center justify-start relative overflow-hidden">
      {/* Floating lights */}
      <motion.div
        className="absolute -top-40 -left-40 w-[700px] h-[700px] bg-emerald-400/40 rounded-full blur-3xl opacity-50"
        animate={{ x: [0, 40, 0], y: [0, 60, 0] }}
        transition={{ repeat: Infinity, duration: 14, ease: "easeInOut" }}
      />
      <motion.div
        className="absolute -bottom-40 -right-40 w-[800px] h-[800px] bg-teal-500/40 rounded-full blur-3xl opacity-40"
        animate={{ x: [0, -50, 0], y: [0, -60, 0] }}
        transition={{ repeat: Infinity, duration: 16, ease: "easeInOut" }}
      />

      {/* Title */}
      <motion.h1
        className="text-5xl font-extrabold mt-16 mb-14 text-transparent bg-clip-text bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-500 drop-shadow-sm"
        initial={{ y: -30, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.8 }}
      >
        Account Settings
      </motion.h1>

      {/* Cards */}
      <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-10 w-full max-w-7xl px-8 pb-24">
        {/* Username Card */}
        <AnimatedCard title="Change Username">
          <AnimatedInput
            placeholder="New username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
          <NeonButton
            text={loading ? "Updating..." : "Update Username"}
            onClick={handleUpdateUsername}
            disabled={loading}
          />
        </AnimatedCard>

        {/* Name + Surname Card */}
        <AnimatedCard title="Update Name & Surname">
          <AnimatedInput
            placeholder="New name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <AnimatedInput
            placeholder="New surname"
            value={surname}
            onChange={(e) => setSurname(e.target.value)}
          />
          <NeonButton
            text={loading ? "Updating..." : "Update Name & Surname"}
            onClick={handleUpdateNameSurname}
            disabled={loading}
          />
        </AnimatedCard>

        {/* Password Card */}
        <AnimatedCard title="Change Password">
          <AnimatedInput
            type="password"
            placeholder="Current password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
          <AnimatedInput
            type="password"
            placeholder="New password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <AnimatedInput
            type="password"
            placeholder="Confirm new password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
          <NeonButton
            text={loading ? "Updating..." : "Update Password"}
            onClick={handleUpdatePassword}
            disabled={loading}
          />
        </AnimatedCard>

        <AnimatedCard title="Encryption Devices">
          <p className="text-sm leading-6 text-gray-700">
            Each device has its own private key. Revoking a device stops future messages from being encrypted for it; it cannot erase messages already received.
          </p>
          <div className="space-y-3">
            {(user.encryptionDevices || []).map((device) => {
              const isCurrentDevice = device.deviceId === currentDeviceId;
              return (
                <div key={device.deviceId} className="flex items-center justify-between gap-3 rounded-xl bg-white/55 p-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <ShieldCheck size={18} className="shrink-0 text-emerald-700" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-gray-800">
                        {isCurrentDevice ? "This device" : `Device ${device.deviceId.slice(0, 8)}`}
                      </p>
                      {device.createdAt && (
                        <p className="text-xs text-gray-500">
                          Added {new Date(device.createdAt).toLocaleDateString()}
                        </p>
                      )}
                    </div>
                  </div>
                  {!isCurrentDevice && (
                    <button
                      type="button"
                      onClick={() => void revokeEncryptionDevice(device.deviceId)}
                      className="shrink-0 text-xs font-semibold text-red-700 hover:underline"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              );
            })}
            {!user.encryptionDevices?.length && (
              <p className="text-sm text-gray-600">No encryption device is registered yet.</p>
            )}
          </div>
        </AnimatedCard>
      </div>

      {/* Status Message */}
      {message && (
        <motion.p
          className="mt-10 text-center text-gray-700 text-lg backdrop-blur-md bg-white/40 px-6 py-3 rounded-2xl shadow-md border border-white/30"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
        >
          {message}
        </motion.p>
      )}
    </div>
  );
}

// 🟢 Reusable Animated Card
const AnimatedCard = ({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) => (
  <motion.div
    className="bg-white/30 backdrop-blur-2xl rounded-3xl p-10 shadow-2xl border border-white/40 hover:border-emerald-300/50 transition-all duration-500 flex flex-col justify-between"
    initial={{ opacity: 0, y: 50 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.9 }}
    whileHover={{ scale: 1.02 }}
  >
    <h2 className="text-2xl font-semibold text-gray-700 mb-8">{title}</h2>
    <div className="space-y-6">{children}</div>
  </motion.div>
);

// 🟩 Neon Button
const NeonButton = ({
  text,
  onClick,
  disabled,
}: {
  text: string;
  onClick: () => void;
  disabled?: boolean;
}) => (
  <motion.button
    whileHover={{ scale: 1.05, boxShadow: "0 0 25px rgba(16,185,129,0.6)" }}
    whileTap={{ scale: 0.95 }}
    disabled={disabled}
    onClick={onClick}
    className="w-full py-4 bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-semibold rounded-2xl shadow-lg hover:shadow-emerald-300/50 transition-all text-lg"
  >
    {text}
  </motion.button>
);

// 🧊 Animated Input
const AnimatedInput = ({
  placeholder,
  value,
  onChange,
  type = "text",
}: {
  placeholder: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  type?: string;
}) => (
  <motion.input
    whileFocus={{ scale: 1.02, boxShadow: "0 0 25px rgba(16,185,129,0.4)" }}
    type={type}
    placeholder={placeholder}
    className="w-full p-4 rounded-2xl border border-gray-300 focus:ring-2 focus:ring-emerald-400 text-gray-700 text-lg bg-white/70 shadow-sm placeholder:text-gray-400 transition-all"
    value={value}
    onChange={onChange}
  />
);

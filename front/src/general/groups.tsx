import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Plus, Users, X, LogOut } from "lucide-react";
import type { IUser, IGroup } from "../lib/types";
import { Axios } from "../api/api";
import { useNavigate } from "react-router-dom";
import ConfirmExitModal from "../modals/exitGroup";

export default function GroupsPage() {
  const [showModal, setShowModal] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [users, setUsers] = useState<IUser[]>([]);
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [groups, setGroups] = useState<IGroup[]>([]);
  const [error, setError] = useState("");
  const [groupToExit, setGroupToExit] = useState<IGroup | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    Axios.get("/groups").then((response) => setGroups(response.data.groups || [])).catch(console.error);
    Axios.get("/users").then((response) => setUsers(response.data.users || [])).catch(console.error);
  }, []);

  const toggleUser = (id: string) => {
    setSelectedUsers((previous) => previous.includes(id) ? previous.filter((value) => value !== id) : [...previous, id]);
  };

  const handleCreateGroup = async () => {
    if (!groupName.trim()) return setError("Group name is required");
    if (!selectedUsers.length) return setError("Select at least one member");
    try {
      const response = await Axios.post("/groups/create", { name: groupName.trim(), members: selectedUsers });
      setGroups((previous) => [...previous, response.data.group]);
      setShowModal(false);
      setGroupName("");
      setSelectedUsers([]);
      setError("");
    } catch (error) {
      console.error(error);
      setError("Could not create the group");
    }
  };

  const handleExitGroup = async (groupId: string) => {
    try {
      await Axios.delete(`/groups/${groupId}/exit`);
      setGroups((previous) => previous.filter((group) => group._id !== groupId));
    } catch (error) {
      console.error(error);
    }
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#f7f8f3] px-5 py-8 sm:px-8 lg:px-12">
      <div className="pointer-events-none absolute -left-52 top-20 h-96 w-96 rounded-full bg-[#d6eadb] opacity-60 blur-3xl" />
      <motion.section initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} className="relative mx-auto max-w-5xl">
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#57906d]">Communities</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Groups</h1>
          </div>
          <button type="button" onClick={() => setShowModal(true)} className="flex min-h-11 items-center gap-2 rounded-full bg-[#176b4d] px-5 text-sm font-semibold text-white shadow-lg shadow-[#176b4d]/15 transition hover:-translate-y-0.5 hover:bg-[#10583e]">
            <Plus size={18} /> <span className="hidden sm:inline">New group</span>
          </button>
        </div>

        {groups.length === 0 ? (
          <div className="flex min-h-80 flex-col items-center justify-center rounded-[2rem] border border-[#edf1e9] bg-white/65 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#e5f1e6] text-[#32815d]"><Users size={24} /></span>
            <h2 className="mt-4 font-semibold text-[#31584b]">No groups yet</h2>
            <p className="mt-1 text-sm text-[#819287]">Create a space for everyone you want to catch up with.</p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {groups.map((group, index) => (
              <motion.article key={group._id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.05 }} whileHover={{ y: -4 }} className="rounded-[1.75rem] border border-[#edf1e9] bg-white/85 p-5 shadow-[0_18px_55px_-38px_rgba(24,68,48,0.45)]">
                <div className="flex items-start justify-between gap-3">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#edf5ed] text-[#397455]"><Users size={21} /></span>
                  <button type="button" onClick={() => setGroupToExit(group)} className="flex h-9 w-9 items-center justify-center rounded-full text-[#819287] transition hover:bg-red-50 hover:text-red-600" aria-label={`Exit ${group.name}`}>
                    <LogOut size={17} />
                  </button>
                </div>
                <h2 className="mt-5 truncate text-lg font-semibold text-[#244638]">{group.name}</h2>
                <p className="mt-1 text-sm text-[#819287]">{group.members?.length || 0} members</p>
                <button type="button" onClick={() => navigate("/profile/groups/" + group._id)} className="mt-5 w-full rounded-xl bg-[#edf5ed] py-3 text-sm font-semibold text-[#397455] transition hover:bg-[#dcefe0]">
                  Open conversation
                </button>
              </motion.article>
            ))}
          </div>
        )}
      </motion.section>

      <AnimatePresence>
        {showModal && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 flex items-center justify-center bg-[#173b30]/25 p-4 backdrop-blur-sm" onMouseDown={(event) => event.target === event.currentTarget && setShowModal(false)}>
            <motion.div initial={{ opacity: 0, scale: 0.96, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96 }} className="w-full max-w-lg rounded-[2rem] border border-white/80 bg-[#fdfefa] p-6 shadow-2xl sm:p-8">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#57906d]">New conversation</p>
                  <h2 className="mt-1 text-2xl font-semibold">Create a group</h2>
                </div>
                <button type="button" onClick={() => setShowModal(false)} className="flex h-10 w-10 items-center justify-center rounded-full text-[#819287] hover:bg-[#edf3ec]" aria-label="Close"><X size={19} /></button>
              </div>
              {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-600">{error}</p>}
              <label className="mt-6 block">
                <span className="mb-2 block text-sm font-semibold text-[#31584b]">Group name</span>
                <input value={groupName} onChange={(event) => setGroupName(event.target.value)} placeholder="e.g. Weekend plans" className="w-full rounded-2xl border border-[#dfe7dc] bg-white px-4 py-3.5 outline-none placeholder:text-[#a2b0a5] focus:border-[#77a98a] focus:ring-4 focus:ring-emerald-800/10" />
              </label>
              <p className="mb-2 mt-5 text-sm font-semibold text-[#31584b]">Add members</p>
              <div className="grid max-h-64 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {users.map((user) => {
                  const selected = selectedUsers.includes(user._id);
                  return (
                    <button key={user._id} type="button" onClick={() => toggleUser(user._id)} className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition ${selected ? "border-[#77a98a] bg-[#edf5ed]" : "border-[#edf1e9] bg-white hover:border-[#cfe0d1]"}`}>
                      <img src={user.picture ? import.meta.env.VITE_BASE + user.picture : import.meta.env.VITE_DEFAULT_PIC} alt="" className="h-10 w-10 rounded-full object-cover" />
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[#31584b]">{user.name} {user.surname}</span>
                      <span className={`h-4 w-4 rounded-full border ${selected ? "border-[#176b4d] bg-[#176b4d] ring-4 ring-[#176b4d]/10" : "border-[#cbd8cd]"}`} />
                    </button>
                  );
                })}
              </div>
              <button type="button" onClick={handleCreateGroup} className="mt-6 min-h-12 w-full rounded-2xl bg-[#176b4d] font-semibold text-white shadow-lg shadow-[#176b4d]/15 transition hover:bg-[#10583e]">Create group</button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {groupToExit && <ConfirmExitModal open={!!groupToExit} onCancel={() => setGroupToExit(null)} onConfirm={() => { void handleExitGroup(groupToExit._id); setGroupToExit(null); }} />}
    </main>
  );
}

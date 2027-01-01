import { useState, type FormEvent } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Eye, EyeOff, MessageCircle } from "lucide-react";
import { Axios } from "../api/api";
import type { IUser } from "../lib/types";

export default function SignupPage() {
  const [name, setName] = useState("");
  const [surname, setSurname] = useState("");
  const [login, setLogin] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    Axios.post<IUser>("/signup", { name, surname, login, email, password })
      .then(() => {
        localStorage.setItem("pendingEmail", email);
        navigate("/verify-email");
      })
      .catch((err) => setError(err.response?.data?.error || "Something went wrong"))
      .finally(() => setLoading(false));
  };

  const inputClass =
    "w-full rounded-2xl border border-[#d8e3d9] bg-[#fbfcf8] px-4 py-3.5 text-[#244638] outline-none transition placeholder:text-[#a2b0a5] focus:border-[#77a98a] focus:ring-4 focus:ring-emerald-800/10";

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#f7f8f3] px-6 py-6 text-[#173b30]">
      <div className="pointer-events-none absolute -left-52 top-16 h-96 w-96 rounded-full bg-[#d6eadb] opacity-70 blur-3xl" />
      <div className="pointer-events-none absolute -right-40 bottom-[-8rem] h-[30rem] w-[30rem] rounded-full bg-[#e7edda] opacity-80 blur-3xl" />

      <header className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between sm:px-4">
        <Link to="/" className="flex items-center gap-3" aria-label="Convo home">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#176b4d] text-white shadow-lg shadow-emerald-950/15">
            <MessageCircle size={21} strokeWidth={2.4} />
          </span>
          <span className="text-xl font-bold tracking-tight">convo</span>
        </Link>
      </header>

      <div className="relative z-10 mx-auto flex min-h-[calc(100vh-88px)] max-w-lg items-center py-8">
        <motion.section
          initial={reduceMotion ? false : { opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.65, ease: "easeOut" }}
          className="w-full rounded-[2rem] border border-white/80 bg-white/85 p-6 shadow-[0_35px_90px_-35px_rgba(24,68,48,0.28)] backdrop-blur sm:p-9"
        >
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#57906d]">Create an account</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#173b30] sm:text-4xl">Join the conversation.</h1>
          <p className="mt-2 text-sm leading-6 text-[#60786c]">Set up your space and stay close to the people who matter.</p>

          {error && (
            <p role="alert" className="mt-5 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-medium text-red-600">
              {error}
            </p>
          )}

          <form className="mt-7 space-y-4" onSubmit={handleSubmit}>
            <div className="grid gap-4 sm:grid-cols-2">
              <label>
                <span className="mb-2 block text-sm font-semibold text-[#31584b]">First name</span>
                <input type="text" required autoComplete="given-name" placeholder="First name" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
              </label>
              <label>
                <span className="mb-2 block text-sm font-semibold text-[#31584b]">Last name</span>
                <input type="text" required autoComplete="family-name" placeholder="Last name" value={surname} onChange={(e) => setSurname(e.target.value)} className={inputClass} />
              </label>
            </div>

            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-[#31584b]">Username</span>
              <input type="text" required autoComplete="username" placeholder="Choose a username" value={login} onChange={(e) => setLogin(e.target.value)} className={inputClass} />
            </label>

            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-[#31584b]">Email</span>
              <input type="email" required autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
            </label>

            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-[#31584b]">Password</span>
              <span className="relative block">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="new-password"
                  placeholder="Create a password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${inputClass} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-[#60786c] transition hover:bg-[#edf3ec] hover:text-[#176b4d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#77a98a]"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="group flex min-h-14 w-full items-center justify-center gap-3 rounded-2xl bg-[#176b4d] px-7 text-base font-semibold text-white shadow-xl shadow-[#176b4d]/20 transition hover:-translate-y-0.5 hover:bg-[#10583e] hover:shadow-2xl disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Creating account..." : "Create account"}
              {!loading && <ArrowRight size={18} className="transition-transform group-hover:translate-x-1" />}
            </button>
          </form>

          <p className="mt-7 text-center text-sm text-[#6b8075]">
            Already have an account?{" "}
            <Link to="/login" className="font-semibold text-[#397455] hover:text-[#174d36]">Log in</Link>
          </p>
        </motion.section>
      </div>
    </main>
  );
}

import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  Check,
  LockKeyhole,
  MessageCircle,
  MessageSquareText,
  Users,
  Video,
  Zap,
} from "lucide-react";
import { Link } from "react-router-dom";

const features = [
  {
    icon: MessageSquareText,
    title: "Conversations, in real time",
    description: "Send a message and keep the conversation flowing, wherever the day takes you.",
  },
  {
    icon: Users,
    title: "Your people, all together",
    description: "Bring friends into a group chat and make room for everyone in the moment.",
  },
  {
    icon: LockKeyhole,
    title: "A space that feels personal",
    description: "Make your profile yours and stay in control of who you connect with.",
  },
];

export default function LandingPage() {
  const reduceMotion = useReducedMotion();
  const reveal = {
    initial: reduceMotion ? false : { opacity: 0, y: 24 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.2 },
    transition: { duration: reduceMotion ? 0 : 0.65, ease: "easeOut" as const },
  };

  return (
    <main className="min-h-screen overflow-hidden bg-[#f7f8f3] text-[#173b30]">
      <header className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between px-6 py-5 sm:px-10 lg:px-12">
        <Link to="/" className="flex items-center gap-3" aria-label="Convo home">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#176b4d] text-white shadow-lg shadow-emerald-950/15">
            <MessageCircle size={21} strokeWidth={2.4} />
          </span>
          <span className="text-xl font-bold tracking-tight">convo</span>
        </Link>

        <nav className="flex items-center gap-3 sm:gap-7" aria-label="Main navigation">
          <Link
            to="/login"
            className="rounded-full px-3 py-2 text-sm font-semibold text-[#31584b] transition hover:text-[#0d5137] sm:px-4"
          >
            Log in
          </Link>
          <Link
            to="/signup"
            className="group inline-flex items-center gap-2 rounded-full bg-[#176b4d] px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-emerald-950/10 transition hover:-translate-y-0.5 hover:bg-[#10583e] hover:shadow-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-800/20"
          >
            Get started <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
          </Link>
        </nav>
      </header>

      <section className="relative mx-auto grid max-w-7xl items-center gap-12 px-6 pb-20 pt-10 sm:px-10 sm:pt-16 lg:grid-cols-[1.02fr_0.98fr] lg:gap-10 lg:px-12 lg:pb-28 lg:pt-14">
        <div className="pointer-events-none absolute -left-52 top-16 h-96 w-96 rounded-full bg-[#d6eadb] opacity-70 blur-3xl" />
        <div className="pointer-events-none absolute right-[-10rem] top-[-5rem] h-[34rem] w-[34rem] rounded-full bg-[#e7edda] opacity-80 blur-3xl" />

        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.7, ease: "easeOut" }}
          className="relative z-10 max-w-2xl"
        >
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-[#dce8dc] bg-white/75 px-3.5 py-2 text-xs font-semibold tracking-wide text-[#426957] shadow-sm">
            <span className="h-2 w-2 rounded-full bg-[#58a579] ring-4 ring-[#58a579]/15" />
            A little closer, wherever you are
          </div>

          <h1 className="max-w-2xl text-[3.35rem] font-semibold leading-[1.04] tracking-[-0.055em] text-[#173b30] sm:text-6xl lg:text-[4.35rem]">
            Good conversations
            <span className="mt-1 block font-serif font-normal italic text-[#32815d]">
              make the day.
            </span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-[#60786c] sm:text-lg sm:leading-8">
            A simple, welcoming place to catch up, share a moment, and stay close to the people who matter.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link
              to="/signup"
              className="group inline-flex min-h-14 items-center justify-center gap-3 rounded-2xl bg-[#176b4d] px-7 text-base font-semibold text-white shadow-xl shadow-[#176b4d]/20 transition hover:-translate-y-1 hover:bg-[#10583e] hover:shadow-2xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-800/20"
            >
              Create your account
              <ArrowRight size={18} className="transition-transform group-hover:translate-x-1" />
            </Link>
            <Link
              to="/login"
              className="inline-flex min-h-14 items-center justify-center rounded-2xl border border-[#d8e3d9] bg-white/65 px-7 text-base font-semibold text-[#31584b] transition hover:border-[#a8c3b0] hover:bg-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-800/15"
            >
              I already have an account
            </Link>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[#6b8075]">
            <span className="inline-flex items-center gap-1.5"><Check size={15} className="text-[#32815d]" /> Free to join</span>
            <span className="inline-flex items-center gap-1.5"><Check size={15} className="text-[#32815d]" /> Set up in a moment</span>
          </div>
        </motion.div>

        <motion.div
          initial={reduceMotion ? false : { opacity: 0, scale: 0.96, y: 18 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.8, delay: reduceMotion ? 0 : 0.1, ease: "easeOut" }}
          className="relative z-10 mx-auto w-full max-w-[510px] lg:ml-auto"
        >
          <motion.div
            animate={reduceMotion ? undefined : { y: [0, -8, 0] }}
            transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
            className="absolute -left-5 top-16 z-20 hidden items-center gap-3 rounded-2xl border border-white/80 bg-white/90 px-4 py-3 shadow-xl shadow-[#234b39]/10 backdrop-blur sm:flex"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#e4f3e9] text-sm font-bold text-[#347755]">J</span>
            <span>
              <span className="block text-xs font-semibold text-[#244a3a]">Jamie</span>
              <span className="block text-[11px] text-[#7c9387]">just sent a message</span>
            </span>
            <span className="ml-1 h-2 w-2 rounded-full bg-[#56a879]" />
          </motion.div>

          <motion.div
            animate={reduceMotion ? undefined : { y: [0, 9, 0] }}
            transition={{ duration: 7, repeat: Infinity, ease: "easeInOut", delay: 0.4 }}
            className="absolute -right-3 bottom-20 z-20 hidden items-center gap-2.5 rounded-2xl border border-white/80 bg-white/90 px-4 py-3 text-sm font-medium text-[#466858] shadow-xl shadow-[#234b39]/10 backdrop-blur sm:flex"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#e9eee0] text-[#588060]"><Video size={15} /></span>
            Group chat is lively
          </motion.div>

          <div className="relative overflow-hidden rounded-[2rem] border border-white/80 bg-[#e8eee3] p-3 shadow-[0_35px_90px_-35px_rgba(24,68,48,0.34)] sm:rounded-[2.4rem] sm:p-5">
            <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[#c9dfc9]/70 blur-2xl" />
            <div className="pointer-events-none absolute -bottom-20 -left-10 h-56 w-56 rounded-full bg-[#d8e7d8]/80 blur-2xl" />

            <div className="relative overflow-hidden rounded-[1.55rem] bg-[#fcfdf9] shadow-lg shadow-[#345642]/10 sm:rounded-[1.8rem]">
              <div className="flex items-center justify-between border-b border-[#eef1eb] px-5 py-4 sm:px-6">
                <div className="flex items-center gap-3">
                  <div className="relative flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-[#f5c7a8] to-[#b97a56] text-sm font-bold text-white">A</div>
                  <div>
                    <p className="text-sm font-bold text-[#244638]">Alex Morgan</p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#7e9788]"><span className="h-1.5 w-1.5 rounded-full bg-[#56a879]" /> online now</p>
                  </div>
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f3f6ef] text-[#688270]"><Video size={17} /></div>
              </div>

              <div className="flex min-h-[330px] flex-col gap-4 bg-[radial-gradient(ellipse_at_top,_#f5f8f1_0%,_#fbfcf8_68%)] px-4 py-6 sm:min-h-[370px] sm:px-6">
                <p className="self-center rounded-full bg-white/80 px-3 py-1 text-[10px] font-medium tracking-wide text-[#98a99d]">TODAY, 10:42 AM</p>

                <div className="flex max-w-[82%] items-end gap-2">
                  <span className="mb-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#efd5c1] text-[10px] font-bold text-[#95694e]">A</span>
                  <div className="rounded-2xl rounded-bl-md bg-white px-4 py-3 text-sm leading-5 text-[#496255] shadow-sm shadow-[#31523a]/5">
                    Hey! Are we still on for coffee this weekend? ☕
                    <span className="mt-1 block text-right text-[10px] text-[#9bad9f]">10:42</span>
                  </div>
                </div>

                <div className="flex max-w-[82%] self-end rounded-2xl rounded-br-md bg-[#dcefe0] px-4 py-3 text-sm leading-5 text-[#315d43] shadow-sm shadow-[#31523a]/5">
                  Absolutely! I know a lovely new place 🌿
                  <span className="ml-3 mt-1 self-end whitespace-nowrap text-[10px] text-[#7d9c83]">10:43 ✓✓</span>
                </div>

                <div className="flex max-w-[82%] items-end gap-2">
                  <span className="mb-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#efd5c1] text-[10px] font-bold text-[#95694e]">A</span>
                  <div className="rounded-2xl rounded-bl-md bg-white px-4 py-3 text-sm leading-5 text-[#496255] shadow-sm shadow-[#31523a]/5">
                    Perfect. Can't wait to catch up!
                    <span className="mt-1 block text-right text-[10px] text-[#9bad9f]">10:44</span>
                  </div>
                </div>

                <div className="mt-auto flex items-center gap-3 rounded-full border border-[#edf1e9] bg-white p-2 pl-4 shadow-sm">
                  <span className="flex-1 text-sm text-[#a2b0a5]">Write a message...</span>
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#176b4d] text-white"><ArrowRight size={16} /></span>
                </div>
              </div>
            </div>

            <div className="relative mt-4 flex items-center justify-between px-1 sm:px-2">
              <div className="flex -space-x-2">
                {["#e9c1a5", "#c7d5a9", "#d8b6cb", "#a9c9c1"].map((color, index) => (
                  <span
                    key={color}
                    className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#e8eee3] text-[10px] font-bold text-white"
                    style={{ backgroundColor: color, zIndex: 4 - index }}
                  >
                    {["M", "S", "R", "T"][index]}
                  </span>
                ))}
              </div>
              <span className="flex items-center gap-1.5 text-xs font-medium text-[#60796a]"><Zap size={14} className="text-[#b18c4d]" /> Little moments, instantly shared</span>
            </div>
          </div>
        </motion.div>
      </section>

      <section className="relative border-t border-[#e8ede4] bg-white/65 px-6 py-16 sm:px-10 sm:py-20 lg:px-12">
        <div className="mx-auto max-w-7xl">
          <motion.div {...reveal} className="mb-10 max-w-xl">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#57906d]">Made for your everyday</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-[#1e4535] sm:text-4xl">More than messages. A way to be there.</h2>
          </motion.div>

          <div className="grid gap-4 md:grid-cols-3">
            {features.map(({ icon: Icon, title, description }, index) => (
              <motion.article
                key={title}
                {...reveal}
                transition={{ ...reveal.transition, delay: reduceMotion ? 0 : index * 0.12 }}
                className="rounded-3xl border border-[#e9eee6] bg-[#fbfcf8] p-6 sm:p-7"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#e5f1e6] text-[#32815d]">
                  <Icon size={21} />
                </span>
                <h3 className="mt-5 text-lg font-semibold text-[#244638]">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-[#6b8075]">{description}</p>
              </motion.article>
            ))}
          </div>
        </div>
      </section>

      <footer className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 py-7 text-sm text-[#819287] sm:flex-row sm:px-10 lg:px-12">
        <span>© {new Date().getFullYear()} convo. Made for staying close.</span>
        <Link to="/signup" className="font-semibold text-[#397455] transition hover:text-[#174d36]">Start a conversation <span aria-hidden="true">→</span></Link>
      </footer>
    </main>
  );
}

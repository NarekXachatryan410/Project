export function formatVoiceDuration(seconds?: number | null) {
  if (!Number.isFinite(seconds) || !seconds || seconds < 0) return "0:00";
  const totalSeconds = Math.floor(seconds);
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, "0")}`;
}

import type { IMessageReplyPreview } from "../lib/types";
import { formatVoiceDuration } from "../lib/messageFormatting";

interface ReplyQuoteProps {
  reply: IMessageReplyPreview | null | undefined;
  mine: boolean;
  onClick: () => void;
}

export default function ReplyQuote({ reply, mine, onClick }: ReplyQuoteProps) {
  if (!reply) return null;
  const preview = reply.type === "voice"
    ? `Voice message · ${formatVoiceDuration(reply.durationSeconds)}`
    : reply.textSnippet || "Message";

  return (
    <button
      type="button"
      onClick={onClick}
      className={`mb-2 block w-full rounded-lg border-l-4 px-3 py-2 text-left text-sm ${
        mine
          ? "border-white/70 bg-white/15 text-white"
          : "border-green-500 bg-gray-100 text-gray-700"
      }`}
    >
      <span className="block truncate font-semibold">{reply.senderName}</span>
      <span className="block truncate opacity-90">{preview}</span>
    </button>
  );
}

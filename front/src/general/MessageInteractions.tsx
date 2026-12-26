import { useState, type ReactNode } from "react";
import { MessageCircleReply, SmilePlus } from "lucide-react";
import type { IMessageReaction } from "../lib/types";

const quickReactions = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

interface MessageInteractionsProps {
  messageId: string;
  reactions?: IMessageReaction[];
  userId: string;
  onToggleReaction: (emoji: string) => void;
  onReply: () => void;
  disabled?: boolean;
  children: ReactNode;
}

export default function MessageInteractions({
  messageId,
  reactions = [],
  userId,
  onToggleReaction,
  onReply,
  disabled = false,
  children,
}: MessageInteractionsProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const groupedReactions = Array.from(
    reactions.reduce((groups, reaction) => {
      const group = groups.get(reaction.emoji) || { count: 0, selected: false };
      group.count += 1;
      group.selected ||= reaction.userId.toString() === userId;
      groups.set(reaction.emoji, group);
      return groups;
    }, new Map<string, { count: number; selected: boolean }>()),
  );

  return (
    <div className="group/message relative max-w-full">
      {!disabled && <div className="absolute -top-9 right-1 z-10 flex items-center gap-1 rounded-full border border-gray-200 bg-white p-1 shadow-md opacity-100 sm:pointer-events-none sm:opacity-0 sm:group-hover/message:pointer-events-auto sm:group-hover/message:opacity-100 sm:group-focus-within/message:pointer-events-auto sm:group-focus-within/message:opacity-100">
        <button
          type="button"
          aria-label="Choose a reaction"
          aria-expanded={pickerOpen}
          onClick={() => setPickerOpen((open) => !open)}
          className="rounded-full p-1.5 text-gray-600 hover:bg-gray-100"
        >
          <SmilePlus size={16} />
        </button>
        <button
          type="button"
          aria-label="Reply to message"
          onClick={onReply}
          className="rounded-full p-1.5 text-gray-600 hover:bg-gray-100"
        >
          <MessageCircleReply size={16} />
        </button>
      </div>}
      {!disabled && pickerOpen && (
        <div className="absolute -top-10 right-16 z-20 flex gap-1 rounded-full border border-gray-200 bg-white px-2 py-1 shadow-lg">
          {quickReactions.map((emoji) => (
            <button
              key={`${messageId}-${emoji}`}
              type="button"
              aria-label={`React with ${emoji}`}
              onClick={() => {
                onToggleReaction(emoji);
                setPickerOpen(false);
              }}
              className="rounded-full p-1 text-lg hover:bg-gray-100"
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
      {children}
      {!disabled && groupedReactions.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {groupedReactions.map(([emoji, group]) => (
            <button
              key={`${messageId}-${emoji}-pill`}
              type="button"
              aria-label={`${emoji}, ${group.count} reactions`}
              aria-pressed={group.selected}
              onClick={() => onToggleReaction(emoji)}
              className={`rounded-full border px-2 py-0.5 text-xs shadow-sm ${
                group.selected
                  ? "border-green-500 bg-green-100"
                  : "border-gray-200 bg-white"
              }`}
            >
              {emoji} {group.count}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

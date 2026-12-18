/**
 * Quick Reply Buttons
 *
 * Horizontal button group for quick reply actions.
 * Appears below messages to provide one-click responses.
 */

'use client';

import React from 'react';
import type { QuickReply } from '@/types/messaging';
import { Calendar, MessageSquare, CheckCircle } from '@/components/icons';

interface QuickReplyButtonsProps {
  quickReplies: QuickReply[];
  onReply: (quickReply: QuickReply) => void;
  disabled?: boolean;
}

export function QuickReplyButtons({ quickReplies, onReply, disabled = false }: QuickReplyButtonsProps) {
  if (quickReplies.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {quickReplies.map((reply) => (
        <QuickReplyButton
          key={reply.id}
          reply={reply}
          onClick={() => onReply(reply)}
          disabled={disabled}
        />
      ))}
    </div>
  );
}

interface QuickReplyButtonProps {
  reply: QuickReply;
  onClick: () => void;
  disabled?: boolean;
}

function QuickReplyButton({ reply, onClick, disabled }: QuickReplyButtonProps) {
  const Icon = getQuickReplyIcon(reply);

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center gap-1.5 rounded-full border border-sr-primary bg-white px-4 py-2 text-sm font-medium text-sr-primary transition-all hover:bg-sr-primary hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
    >
      {Icon && <Icon size={14} />}
      <span>{reply.text}</span>
    </button>
  );
}

function getQuickReplyIcon(reply: QuickReply) {
  if (reply.icon) {
    const iconMap: Record<string, React.ComponentType<{ size?: number }>> = {
      Calendar,
      Message: MessageSquare,
      Check: CheckCircle,
    };
    return iconMap[reply.icon];
  }

  // Determine icon based on action type
  if (reply.action) {
    switch (reply.action.type) {
      case 'book_visit':
        return Calendar;
      case 'send_encouragement':
        return CheckCircle;
      default:
        return undefined;
    }
  }

  return undefined;
}

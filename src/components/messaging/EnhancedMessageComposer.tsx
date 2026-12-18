/**
 * Enhanced Message Composer
 *
 * Rich text message composer with quick replies and more. Sending an
 * attachment from here is not supported - MessageWithMedia still displays
 * attachments on messages that already have them (e.g. from the patient app).
 */

'use client';

import React, { useState, useRef } from 'react';
import type { Attachment, QuickReply } from '@/types/messaging';
import { Send, Loader2 } from '@/components/icons';

interface EnhancedMessageComposerProps {
  onSendMessage: (text: string, attachments: Attachment[], quickReplies?: QuickReply[]) => Promise<void>;
  placeholder?: string;
  /** Focuses the composer the moment it mounts - arriving here to reply to one particular patient. */
  autoFocus?: boolean;
}

export function EnhancedMessageComposer({
  onSendMessage,
  placeholder = 'Write a message...',
  autoFocus,
}: EnhancedMessageComposerProps) {
  const [text, setText] = useState('');
  const [quickReplies] = useState<QuickReply[]>([]);
  const [isSending, setIsSending] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Send message
  const handleSend = async () => {
    if (!text.trim()) return;

    setIsSending(true);

    try {
      await onSendMessage(text, [], quickReplies.length > 0 ? quickReplies : undefined);

      // Reset form
      setText('');

      // Reset textarea height
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    } catch (error) {
      console.error('Error sending message:', error);
      alert('Failed to send message');
    } finally {
      setIsSending(false);
    }
  };

  // Auto-resize textarea
  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setText(e.target.value);

    // Auto-resize
    e.target.style.height = 'auto';
    e.target.style.height = `${e.target.scrollHeight}px`;
  };

  // Handle Enter key
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="rounded-lg border border-sr-line bg-white">
      {/* Text input */}
      <div className="p-3">
        <textarea
          ref={textareaRef}
          value={text}
          onChange={handleTextChange}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoFocus={autoFocus}
          className="w-full resize-none border-0 bg-transparent text-sm text-sr-ink placeholder-sr-muted focus:outline-none focus:ring-0"
          rows={1}
          style={{ minHeight: '40px', maxHeight: '200px' }}
          disabled={isSending}
        />
      </div>

      {/* Actions */}
      <div className="flex items-center justify-end border-t border-sr-line px-3 py-2">
        {/* Send button */}
        <button
          onClick={handleSend}
          disabled={!text.trim() || isSending}
          className="flex items-center gap-1.5 rounded-lg bg-sr-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-sr-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSending ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              Sending...
            </>
          ) : (
            <>
              <Send size={16} />
              Send
            </>
          )}
        </button>
      </div>
    </div>
  );
}

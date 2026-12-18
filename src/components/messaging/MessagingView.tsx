/**
 * Messaging View
 *
 * Main messaging interface with channels list and message thread.
 */

'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { db } from '@/lib/firebase/client';
import { collection, query, where, orderBy, onSnapshot, Timestamp } from 'firebase/firestore';
import { formatDistanceToNowStrict, isToday, isYesterday, format } from 'date-fns';
import { EnhancedMessageComposer } from './EnhancedMessageComposer';
import { MessageWithMedia } from './MessageWithMedia';
import { AttachmentLightbox } from './AttachmentLightbox';
import { Search, MessageCircle } from '@/components/icons';
import { initials, avatarPalette } from '@/lib/ui/avatar';
import type { EnhancedMessage, Attachment } from '@/types/messaging';

/** "2m", "3h", "5d" - compact enough for a channel-list row. */
function shortRelativeTime(date: Date): string {
  return formatDistanceToNowStrict(date, { addSuffix: false })
    .replace(/^(\d+)\s*second[s]?/, '1m')
    .replace(/^(\d+)\s*minute[s]?/, '$1m')
    .replace(/^(\d+)\s*hour[s]?/, '$1h')
    .replace(/^(\d+)\s*day[s]?/, '$1d')
    .replace(/^(\d+)\s*month[s]?/, '$1mo')
    .replace(/^(\d+)\s*year[s]?/, '$1y');
}

function dateSeparatorLabel(date: Date): string {
  if (isToday(date)) return 'Today';
  if (isYesterday(date)) return 'Yesterday';
  return format(date, 'MMMM d, yyyy');
}

/** A same-day, same-sender run within `GROUP_WINDOW_MS` collapses into one visual group. */
const GROUP_WINDOW_MS = 5 * 60 * 1000;

type ThreadItem =
  | { kind: 'date'; key: string; label: string }
  | { kind: 'message'; key: string; message: EnhancedMessage; showHeader: boolean };

function buildThreadItems(messages: EnhancedMessage[]): ThreadItem[] {
  const items: ThreadItem[] = [];
  let lastDateKey: string | null = null;
  let previous: EnhancedMessage | null = null;

  for (const message of messages) {
    const createdAt = message.created_at?.toDate ? message.created_at.toDate() : new Date();
    const dateKey = createdAt.toDateString();

    if (dateKey !== lastDateKey) {
      items.push({ kind: 'date', key: `date_${dateKey}`, label: dateSeparatorLabel(createdAt) });
      lastDateKey = dateKey;
      previous = null;
    }

    const previousCreatedAt = previous?.created_at?.toDate ? previous.created_at.toDate() : null;
    const showHeader =
      !previous ||
      previous.sender_uid !== message.sender_uid ||
      !previousCreatedAt ||
      createdAt.getTime() - previousCreatedAt.getTime() > GROUP_WINDOW_MS;

    items.push({ kind: 'message', key: message.id, message, showHeader });
    previous = message;
  }

  return items;
}

interface Channel {
  id: string;
  other_participant_uid: string;
  other_participant_name: string;
  last_message?: string;
  last_message_at?: Timestamp;
  last_message_sender?: string;
}

interface MessagingViewProps {
  userId: string;
  userName: string;
  role: 'physio' | 'doctor' | 'patient';
  /** Open this patient's conversation on arrival, e.g. from their page. */
  initialPatientUid?: string;
}

export default function MessagingView({ userId, userName, role, initialPatientUid }: MessagingViewProps) {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [selectedChannel, setSelectedChannel] = useState<Channel | null>(null);
  const [messages, setMessages] = useState<EnhancedMessage[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewingAttachment, setViewingAttachment] = useState<Attachment | null>(null);

  // Load channels from user's subcollection
  useEffect(() => {
    console.log('[MessagingView] Querying channels for userId:', userId);
    console.log('[MessagingView] Collection path:', `users/${userId}/channels`);

    const q = query(
      collection(db, 'users', userId, 'channels'),
      orderBy('last_message_at', 'desc')
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const channelsData = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as Channel[];
        console.log('[MessagingView] Loaded channels:', channelsData.length);
        setChannels(channelsData);
        if (initialPatientUid) {
          const wanted = channelsData.find((c) => c.other_participant_uid === initialPatientUid);
          if (wanted) setSelectedChannel((current) => current ?? wanted);
        }
      },
      (error) => {
        console.error('[MessagingView] Error loading channels:', error);
        console.error('[MessagingView] Error code:', error.code);
        console.error('[MessagingView] Error message:', error.message);
      }
    );

    return () => unsubscribe();
  }, [userId, initialPatientUid]);

  // Load messages for selected channel from user's subcollection
  useEffect(() => {
    if (!selectedChannel) return;

    const q = query(
      collection(db, 'users', userId, 'channels', selectedChannel.id, 'messages'),
      orderBy('created_at', 'asc')
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const messagesData = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as EnhancedMessage[];
        console.log('[MessagingView] Loaded messages:', messagesData.length);
        setMessages(messagesData);
      },
      (error) => {
        console.error('[MessagingView] Error loading messages:', error);
      }
    );

    return () => unsubscribe();
  }, [selectedChannel, userId]);

  const handleSendMessage = async (content: string, attachments: Attachment[]) => {
    if (!selectedChannel) return;

    // Import and call the server action
    const { sendMessageWithAttachments } = await import(
      '@/app/dashboard/physio/messaging/message-actions'
    );

    const result = await sendMessageWithAttachments(
      selectedChannel.id,
      userId,
      userName,
      selectedChannel.other_participant_uid,
      content,
      attachments
    );

    if (!result.ok) {
      console.error('Failed to send message:', result.error);
    }
  };

  const filteredChannels = channels.filter((channel) =>
    channel.other_participant_name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const threadItems = useMemo(() => buildThreadItems(messages), [messages]);

  return (
    <div className="flex h-[calc(100vh-12rem)] gap-4">
      {/* Channels List */}
      <div className="flex w-80 flex-shrink-0 flex-col rounded-xl border border-sr-line bg-white shadow-sm">
        <div className="border-b border-sr-line p-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-bold text-sr-ink">Messages</h2>
            {channels.length > 0 && (
              <span className="text-xs font-medium text-sr-muted">{channels.length}</span>
            )}
          </div>

          {/* Search */}
          <div className="relative mt-3">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-sr-muted"
            />
            <input
              type="text"
              placeholder="Search conversations..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-sr-line bg-sr-shelf py-2 pl-9 pr-3 text-sm text-sr-ink placeholder-sr-muted transition-colors focus:border-sr-primary focus:bg-white focus:outline-none focus:ring-1 focus:ring-sr-primary"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {filteredChannels.length > 0 ? (
            filteredChannels.map((channel) => {
              const isSelected = selectedChannel?.id === channel.id;
              const palette = avatarPalette(channel.other_participant_uid);
              const lastMessageAt = channel.last_message_at?.toDate?.();

              return (
                <button
                  key={channel.id}
                  onClick={() => setSelectedChannel(channel)}
                  className={`flex w-full items-start gap-3 border-l-2 px-4 py-3.5 text-left transition-colors ${
                    isSelected
                      ? 'border-sr-primary bg-sr-primary-soft'
                      : 'border-transparent hover:bg-sr-shelf'
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-sm font-bold ${palette.bg} ${palette.text}`}
                  >
                    {initials(channel.other_participant_name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="truncate font-semibold text-sr-ink">
                        {channel.other_participant_name}
                      </p>
                      {lastMessageAt && (
                        <span className="flex-shrink-0 text-[11px] text-sr-muted">
                          {shortRelativeTime(lastMessageAt)}
                        </span>
                      )}
                    </div>
                    {channel.last_message ? (
                      <p className="mt-0.5 truncate text-sm text-sr-muted">
                        {channel.last_message_sender ? `${channel.last_message_sender}: ` : ''}
                        {channel.last_message}
                      </p>
                    ) : (
                      <p className="mt-0.5 truncate text-sm italic text-sr-muted/70">
                        No messages yet
                      </p>
                    )}
                  </div>
                </button>
              );
            })
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
              <MessageCircle size={28} className="text-sr-muted/50" />
              <p className="text-sm text-sr-muted">
                {searchQuery ? 'No conversations match your search' : 'No conversations yet'}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Message Thread */}
      <div className="flex flex-1 flex-col rounded-xl border border-sr-line bg-white shadow-sm">
        {selectedChannel ? (
          <>
            {/* Header */}
            <div className="flex items-center gap-3 border-b border-sr-line px-5 py-3.5">
              <div
                className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  avatarPalette(selectedChannel.other_participant_uid).bg
                } ${avatarPalette(selectedChannel.other_participant_uid).text}`}
              >
                {initials(selectedChannel.other_participant_name)}
              </div>
              <h3 className="font-semibold text-sr-ink">
                {selectedChannel.other_participant_name}
              </h3>
            </div>

            {/* Messages */}
            <div className="flex-1 space-y-3 overflow-y-auto bg-sr-page/60 p-5">
              {threadItems.map((item) =>
                item.kind === 'date' ? (
                  <div key={item.key} className="flex items-center justify-center py-1">
                    <span className="rounded-full bg-white px-3 py-1 text-[11px] font-medium text-sr-muted shadow-sm">
                      {item.label}
                    </span>
                  </div>
                ) : (
                  <MessageWithMedia
                    key={item.key}
                    message={item.message}
                    isOwnMessage={item.message.sender_uid === userId}
                    showHeader={item.showHeader}
                    onAttachmentClick={setViewingAttachment}
                  />
                )
              )}

              {messages.length === 0 && (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
                  <MessageCircle size={28} className="text-sr-muted/50" />
                  <p className="text-sm text-sr-muted">
                    No messages yet - say hello to {selectedChannel.other_participant_name.split(' ')[0]}
                  </p>
                </div>
              )}
            </div>

            {/* Composer */}
            <div className="border-t border-sr-line p-4">
              <EnhancedMessageComposer
                onSendMessage={handleSendMessage}
                autoFocus={!!initialPatientUid && selectedChannel.other_participant_uid === initialPatientUid}
              />
            </div>
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <MessageCircle size={32} className="text-sr-muted/50" />
            <p className="text-sm text-sr-muted">Select a conversation to start messaging</p>
          </div>
        )}
      </div>

      {viewingAttachment && (
        <AttachmentLightbox
          attachment={viewingAttachment}
          onClose={() => setViewingAttachment(null)}
        />
      )}
    </div>
  );
}

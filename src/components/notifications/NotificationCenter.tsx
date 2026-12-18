/**
 * Notification Center
 *
 * Dropdown panel showing all notifications.
 * Opened by clicking the bell icon in the header.
 */

'use client';

import React, { useState } from 'react';
import type { Notification, NotificationType } from '@/types/notifications';
import {
  Calendar,
  UserPlus,
  MessageSquare,
  CheckCircle,
  AlertTriangle,
  Edit2,
  Send,
  X,
  Check,
  Trash2,
  Settings
} from '@/components/icons';
import { formatDistanceToNow } from 'date-fns';

interface NotificationCenterProps {
  notifications: Notification[];
  onMarkAsRead: (notificationId: string) => void;
  onMarkAllAsRead: () => void;
  onDismiss: (notificationId: string) => void;
  onClearAll: () => void;
  onOpenSettings?: () => void;
}

export function NotificationCenter({
  notifications,
  onMarkAsRead,
  onMarkAllAsRead,
  onDismiss,
  onClearAll,
  onOpenSettings,
}: NotificationCenterProps) {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const filteredNotifications = filter === 'unread'
    ? notifications.filter(n => !n.read)
    : notifications;

  const unreadCount = notifications.filter(n => !n.read).length;

  return (
    <div className="flex h-full max-h-[600px] w-[420px] flex-col rounded-lg border border-sr-line bg-white shadow-xl">
      {/* Header */}
      <div className="border-b border-sr-line px-4 py-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-sr-ink">Notifications</h2>
          {onOpenSettings && (
            <button
              onClick={onOpenSettings}
              className="rounded p-1 text-sr-muted transition-colors hover:bg-sr-shelf hover:text-sr-ink"
              aria-label="Notification settings"
            >
              <Settings size={18} />
            </button>
          )}
        </div>

        {/* Filter tabs */}
        <div className="mt-3 flex items-center gap-2">
          <button
            onClick={() => setFilter('all')}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              filter === 'all'
                ? 'bg-sr-primary-soft text-sr-primary-hover'
                : 'text-sr-muted hover:bg-sr-shelf hover:text-sr-ink'
            }`}
          >
            All
          </button>
          <button
            onClick={() => setFilter('unread')}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              filter === 'unread'
                ? 'bg-sr-primary-soft text-sr-primary-hover'
                : 'text-sr-muted hover:bg-sr-shelf hover:text-sr-ink'
            }`}
          >
            Unread {unreadCount > 0 && `(${unreadCount})`}
          </button>
        </div>

        {/* Actions */}
        {notifications.length > 0 && (
          <div className="mt-3 flex items-center gap-2 text-xs">
            {unreadCount > 0 && (
              <button
                onClick={onMarkAllAsRead}
                className="flex items-center gap-1 text-sr-primary hover:underline"
              >
                <Check size={14} />
                Mark all as read
              </button>
            )}
            <button
              onClick={onClearAll}
              className="flex items-center gap-1 text-sr-muted hover:text-red-600 hover:underline"
            >
              <Trash2 size={14} />
              Clear all
            </button>
          </div>
        )}
      </div>

      {/* Notification list */}
      <div className="flex-1 overflow-y-auto">
        {filteredNotifications.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="rounded-full bg-sr-shelf p-4 text-sr-muted">
              <CheckCircle size={32} />
            </div>
            <p className="mt-3 text-sm font-medium text-sr-ink">All caught up!</p>
            <p className="mt-1 text-xs text-sr-muted">
              {filter === 'unread' ? 'No unread notifications' : 'No notifications'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-sr-line">
            {filteredNotifications.map((notification) => (
              <NotificationItem
                key={notification.id}
                notification={notification}
                onMarkAsRead={onMarkAsRead}
                onDismiss={onDismiss}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface NotificationItemProps {
  notification: Notification;
  onMarkAsRead: (notificationId: string) => void;
  onDismiss: (notificationId: string) => void;
}

function NotificationItem({ notification, onMarkAsRead, onDismiss }: NotificationItemProps) {
  const Icon = getNotificationIcon(notification.type);
  const config = getNotificationConfig(notification.priority);

  const handleClick = () => {
    if (!notification.read) {
      onMarkAsRead(notification.id);
    }
    if (notification.action_url) {
      window.location.href = notification.action_url;
    }
  };

  const timeAgo = notification.created_at?.toDate
    ? formatDistanceToNow(notification.created_at.toDate(), { addSuffix: true })
    : 'recently';

  return (
    <div
      className={`group relative px-4 py-3 transition-colors hover:bg-sr-shelf ${
        !notification.read ? 'bg-blue-50/30' : ''
      }`}
    >
      <div className="flex items-start gap-3">
        {/* Icon */}
        <div className={`flex-shrink-0 ${config.iconColor}`}>
          <Icon size={20} />
        </div>

        {/* Content */}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-medium text-sr-ink">{notification.title}</p>
            {!notification.read && (
              <span className="flex-shrink-0">
                <span className="inline-block h-2 w-2 rounded-full bg-blue-500"></span>
              </span>
            )}
          </div>
          <p className="mt-0.5 text-sm text-sr-muted">{notification.message}</p>
          <p className="mt-1 text-xs text-sr-muted">{timeAgo}</p>

          {/* Action button */}
          {notification.action_url && notification.action_label && (
            <button
              onClick={handleClick}
              className="mt-2 text-xs font-medium text-sr-primary hover:underline"
            >
              {notification.action_label}
            </button>
          )}
        </div>

        {/* Actions (visible on hover) */}
        <div className="flex flex-shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
          {!notification.read && (
            <button
              onClick={() => onMarkAsRead(notification.id)}
              className="rounded p-1 text-sr-muted hover:bg-white hover:text-sr-ink"
              aria-label="Mark as read"
              title="Mark as read"
            >
              <Check size={14} />
            </button>
          )}
          <button
            onClick={() => onDismiss(notification.id)}
            className="rounded p-1 text-sr-muted hover:bg-white hover:text-red-600"
            aria-label="Dismiss"
            title="Dismiss"
          >
            <X size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}

function getNotificationIcon(type: NotificationType) {
  switch (type) {
    case 'upcoming_meeting':
      return Calendar;
    case 'new_join_request':
      return UserPlus;
    case 'new_message':
      return MessageSquare;
    case 'session_completed':
      return CheckCircle;
    case 'patient_alert':
    case 'form_issue':
      return AlertTriangle;
    case 'program_change':
      return Edit2;
    case 'annotation_sent':
      return Send;
    default:
      return MessageSquare;
  }
}

function getNotificationConfig(priority: Notification['priority']) {
  switch (priority) {
    case 'urgent':
      return { iconColor: 'text-red-600' };
    case 'high':
      return { iconColor: 'text-amber-600' };
    case 'normal':
      return { iconColor: 'text-blue-600' };
    case 'low':
    default:
      return { iconColor: 'text-sr-muted' };
  }
}

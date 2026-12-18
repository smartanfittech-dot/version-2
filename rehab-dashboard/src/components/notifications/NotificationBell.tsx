/**
 * Notification Bell
 *
 * Bell icon with badge that opens the notification center.
 * Used in the dashboard header.
 */

'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Bell } from '@/components/icons';
import { NotificationBadge, PulsingNotificationBadge } from './NotificationBadge';
import { NotificationCenter } from './NotificationCenter';
import { useNotifications } from './NotificationProvider';

export function NotificationBell() {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const {
    notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
    dismissNotification,
    clearAllNotifications,
  } = useNotifications();

  /**
   * A short ring + a pulsing badge the moment something new lands, so the
   * bell itself is the catch - rather than a card sitting over the page - for
   * a physio who was not looking right at the header when it happened.
   */
  const [justArrived, setJustArrived] = useState(false);
  const seenCount = useRef(unreadCount);
  useEffect(() => {
    if (unreadCount > seenCount.current) {
      setJustArrived(true);
      const t = setTimeout(() => setJustArrived(false), 2000);
      seenCount.current = unreadCount;
      return () => clearTimeout(t);
    }
    seenCount.current = unreadCount;
  }, [unreadCount]);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isOpen]);

  return (
    <div className="relative">
      {/* Bell button */}
      <button
        ref={buttonRef}
        onClick={() => setIsOpen(!isOpen)}
        className={`relative rounded-lg p-2 text-sr-muted transition-colors hover:bg-sr-shelf hover:text-sr-ink ${
          justArrived ? 'text-sr-primary' : ''
        }`}
        aria-label={`Notifications ${unreadCount > 0 ? `(${unreadCount} unread)` : ''}`}
      >
        <Bell size={20} className={justArrived ? 'origin-top animate-[bell-ring_0.6s_ease-in-out_1]' : ''} />

        {/* Badge - pulses for a couple of seconds right as something new lands, then settles to the plain count. */}
        {unreadCount > 0 && (
          <span className="absolute right-0.5 top-0.5">
            {justArrived ? (
              <PulsingNotificationBadge count={unreadCount} size="sm" />
            ) : (
              <NotificationBadge count={unreadCount} size="sm" />
            )}
          </span>
        )}
      </button>

      {/* Dropdown */}
      {isOpen && (
        <div
          ref={dropdownRef}
          className="absolute right-0 top-full z-50 mt-2"
          style={{ minWidth: '420px' }}
        >
          <NotificationCenter
            notifications={notifications}
            onMarkAsRead={markAsRead}
            onMarkAllAsRead={markAllAsRead}
            onDismiss={dismissNotification}
            onClearAll={clearAllNotifications}
            onOpenSettings={() => {
              setIsOpen(false);
              // Navigate to settings page
              window.location.href = '/dashboard/physio/settings?tab=notifications';
            }}
          />
        </div>
      )}
    </div>
  );
}

/**
 * Notification Provider
 *
 * React context provider for managing notification state.
 * Handles toast notifications, notification center, and real-time updates.
 */

'use client';

import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import type {
  Notification,
  NotificationToast as ToastData,
  NotificationType,
} from '@/types/notifications';
import { playNotificationSound } from '@/lib/notifications/sound';
import { showPushNotification, isPushNotificationEnabled } from '@/lib/notifications/push';

interface NotificationContextValue {
  // Notifications
  notifications: Notification[];
  unreadCount: number;

  // Toast notifications
  toasts: ToastData[];

  // Actions
  addNotification: (notification: Notification) => void;
  /**
   * Seeds notifications that already existed before this tab's listener
   * attached - e.g. a join request that arrived while the physio was signed
   * out. Unlike `addNotification`, this never plays a sound, a toast or a
   * push notification: those are for something happening right now, not for
   * catching up on history. The bell's badge and dropdown still pick them up,
   * since both read from the same `notifications` state either way updates.
   */
  hydrateNotifications: (notifications: Notification[]) => void;
  markAsRead: (notificationId: string) => void;
  markAllAsRead: () => void;
  dismissNotification: (notificationId: string) => void;
  clearAllNotifications: () => void;

  // Toast actions
  showToast: (toast: Omit<ToastData, 'id'>) => void;
  dismissToast: (toastId: string) => void;
}

const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within NotificationProvider');
  }
  return context;
}

interface NotificationProviderProps {
  children: React.ReactNode;
  initialNotifications?: Notification[];
}

export function NotificationProvider({ children, initialNotifications = [] }: NotificationProviderProps) {
  // 'annotation_sent' never belongs in the bell's own list - see addNotification below.
  const [notifications, setNotifications] = useState<Notification[]>(
    initialNotifications.filter((n) => n.type !== 'annotation_sent')
  );
  const [toasts, setToasts] = useState<ToastData[]>([]);

  // Calculate unread count
  const unreadCount = notifications.filter(n => !n.read && !n.dismissed).length;

  // Add notification
  const addNotification = useCallback((notification: Notification) => {
    // 'annotation_sent' never joins the bell's own list, and skips its sound
    // and in-page toast: the sender already saw an instant toast from the
    // annotate dialog itself the moment it sent, so a bell entry plus a sound
    // plus another toast would just pile three more copies onto that same
    // news. Only the OS-level push notification fires for it below - the one
    // that shows up outside the browser tab entirely, which the in-page toast
    // cannot do.
    if (notification.type === 'annotation_sent') {
      if (isPushNotificationEnabled()) showPushNotification(notification);
      return;
    }

    setNotifications(prev => [notification, ...prev]);

    const soundType = getSoundTypeForNotification(notification.type);
    playNotificationSound(soundType);

    // Show browser push notification - the one that appears outside the site itself.
    if (isPushNotificationEnabled()) {
      showPushNotification(notification);
    }

    // Show toast notification
    showToast({
      type: notification.type,
      title: notification.title,
      message: notification.message,
      icon: null,
      variant: getToastVariant(notification.priority),
      duration: getToastDuration(notification.priority),
      dismissible: true,
      action: notification.action_url ? {
        label: notification.action_label || 'View',
        onClick: () => {
          if (notification.action_url) {
            window.location.href = notification.action_url;
          }
        },
      } : undefined,
    });
  }, []);

  const hydrateNotifications = useCallback((incoming: Notification[]) => {
    const fresh = incoming.filter((n) => n.type !== 'annotation_sent');
    if (!fresh.length) return;
    setNotifications((prev) => {
      const existingIds = new Set(prev.map((n) => n.id));
      const toAdd = fresh.filter((n) => !existingIds.has(n.id));
      if (!toAdd.length) return prev;
      return [...toAdd, ...prev].sort(
        (a, b) => (b.created_at?.toMillis?.() ?? 0) - (a.created_at?.toMillis?.() ?? 0)
      );
    });
  }, []);

  // Mark as read
  const markAsRead = useCallback((notificationId: string) => {
    setNotifications(prev =>
      prev.map(n =>
        n.id === notificationId
          ? { ...n, read: true, read_at: { toDate: () => new Date() } as any }
          : n
      )
    );
  }, []);

  // Mark all as read
  const markAllAsRead = useCallback(() => {
    setNotifications(prev =>
      prev.map(n => ({
        ...n,
        read: true,
        read_at: { toDate: () => new Date() } as any,
      }))
    );
  }, []);

  // Dismiss notification
  const dismissNotification = useCallback((notificationId: string) => {
    setNotifications(prev => prev.filter(n => n.id !== notificationId));
  }, []);

  // Clear all notifications
  const clearAllNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  // Show toast
  const showToast = useCallback((toast: Omit<ToastData, 'id'>) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const newToast: ToastData = { ...toast, id };

    setToasts(prev => [...prev, newToast]);
  }, []);

  // Dismiss toast
  const dismissToast = useCallback((toastId: string) => {
    setToasts(prev => prev.filter(t => t.id !== toastId));
  }, []);

  const value: NotificationContextValue = {
    notifications,
    unreadCount,
    toasts,
    addNotification,
    hydrateNotifications,
    markAsRead,
    markAllAsRead,
    dismissNotification,
    clearAllNotifications,
    showToast,
    dismissToast,
  };

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

// Helper functions

function getSoundTypeForNotification(type: NotificationType): 'default' | 'message' | 'meeting' | 'alert' | 'success' {
  switch (type) {
    case 'upcoming_meeting':
      return 'meeting';
    case 'new_message':
      return 'message';
    case 'patient_alert':
    case 'form_issue':
      return 'alert';
    case 'session_completed':
    case 'annotation_sent':
      return 'success';
    default:
      return 'default';
  }
}

function getToastVariant(priority: Notification['priority']): ToastData['variant'] {
  switch (priority) {
    case 'urgent':
      return 'error';
    case 'high':
      return 'warning';
    case 'low':
      return 'info';
    case 'normal':
    default:
      return 'info';
  }
}

function getToastDuration(priority: Notification['priority']): number {
  switch (priority) {
    case 'urgent':
      return 0; // Don't auto-dismiss
    case 'high':
      return 10000; // 10 seconds
    case 'normal':
      return 6000; // 6 seconds
    case 'low':
    default:
      return 4000; // 4 seconds
  }
}

/**
 * Browser Push Notifications
 *
 * Utilities for requesting permission and sending browser push notifications.
 * Uses the Web Notifications API.
 */

'use client';

import type { Notification as NotificationData, NotificationType } from '@/types/notifications';

/**
 * Check if browser push notifications are supported
 */
export function isPushNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

/**
 * Get current notification permission status
 */
export function getNotificationPermission(): NotificationPermission {
  if (!isPushNotificationSupported()) {
    return 'denied';
  }
  return Notification.permission;
}

/**
 * Request notification permission from the user
 */
export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!isPushNotificationSupported()) {
    return 'denied';
  }

  if (Notification.permission === 'granted') {
    return 'granted';
  }

  if (Notification.permission === 'denied') {
    return 'denied';
  }

  try {
    const permission = await Notification.requestPermission();
    return permission;
  } catch (error) {
    console.error('Error requesting notification permission:', error);
    return 'denied';
  }
}

/**
 * Show a browser push notification
 */
export function showPushNotification(
  notificationData: NotificationData
): globalThis.Notification | null {
  if (!isPushNotificationSupported()) {
    console.warn('Push notifications not supported');
    return null;
  }

  if (Notification.permission !== 'granted') {
    console.warn('Notification permission not granted');
    return null;
  }

  try {
    const options: NotificationOptions = {
      body: notificationData.message,
      icon: getNotificationIcon(notificationData.type),
      badge: '/icons/badge-icon.png',
      tag: notificationData.id, // Prevents duplicate notifications
      requireInteraction: notificationData.priority === 'urgent' || notificationData.priority === 'high',
      // vibrate: getVibrationPattern(notificationData.priority), // Not supported in TypeScript defs
      data: {
        notificationId: notificationData.id,
        actionUrl: notificationData.action_url,
      },
    };

    const notification = new Notification(notificationData.title, options);

    // Handle click
    notification.onclick = () => {
      window.focus();
      if (notificationData.action_url) {
        window.location.href = notificationData.action_url;
      }
      notification.close();
    };

    // Auto-close after a delay
    const autoCloseDelay = getAutoCloseDelay(notificationData.priority);
    if (autoCloseDelay > 0) {
      setTimeout(() => {
        notification.close();
      }, autoCloseDelay);
    }

    return notification;
  } catch (error) {
    console.error('Error showing push notification:', error);
    return null;
  }
}

/**
 * Get icon for notification type
 */
function getNotificationIcon(type: NotificationType): string {
  const iconMap: Record<NotificationType, string> = {
    upcoming_meeting: '/icons/calendar.png',
    new_join_request: '/icons/user-plus.png',
    new_message: '/icons/message.png',
    session_completed: '/icons/check-circle.png',
    patient_alert: '/icons/alert-triangle.png',
    program_change: '/icons/edit.png',
    form_issue: '/icons/alert-circle.png',
    annotation_sent: '/icons/check-circle.png',
  };

  return iconMap[type] || '/icons/notification.png';
}

/**
 * Get vibration pattern based on priority
 */
function getVibrationPattern(priority: NotificationData['priority']): number[] {
  switch (priority) {
    case 'urgent':
      return [200, 100, 200, 100, 200]; // Long vibration pattern
    case 'high':
      return [200, 100, 200]; // Medium vibration pattern
    case 'normal':
      return [200]; // Single vibration
    case 'low':
    default:
      return []; // No vibration
  }
}

/**
 * Get auto-close delay based on priority (0 = no auto-close)
 */
function getAutoCloseDelay(priority: NotificationData['priority']): number {
  switch (priority) {
    case 'urgent':
      return 0; // Don't auto-close
    case 'high':
      return 10000; // 10 seconds
    case 'normal':
      return 6000; // 6 seconds
    case 'low':
    default:
      return 4000; // 4 seconds
  }
}

/**
 * Close all open notifications
 */
export function closeAllNotifications(): void {
  // Note: This only works if notifications were created by this script
  // Browser doesn't provide access to all notifications
  console.log('Attempting to close all notifications');
}

/**
 * Check if push notifications are enabled in user settings
 */
export function isPushNotificationEnabled(): boolean {
  if (typeof window === 'undefined') return false;

  const preference = localStorage.getItem('push_notifications_enabled');
  return preference === 'true';
}

/**
 * Set push notification preference
 */
export function setPushNotificationEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem('push_notifications_enabled', enabled.toString());
}

/**
 * Initialize push notifications (request permission if needed)
 */
export async function initializePushNotifications(): Promise<boolean> {
  if (!isPushNotificationSupported()) {
    return false;
  }

  if (!isPushNotificationEnabled()) {
    return false;
  }

  const permission = await requestNotificationPermission();
  return permission === 'granted';
}

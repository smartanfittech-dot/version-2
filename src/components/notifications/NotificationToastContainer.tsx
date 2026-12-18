/**
 * Notification Toast Container
 *
 * Container for all active toast notifications.
 * Positioned in the bottom-right corner of the screen.
 */

'use client';

import React from 'react';
import { NotificationToast } from './NotificationToast';
import { useNotifications } from './NotificationProvider';

export function NotificationToastContainer() {
  const { toasts, dismissToast } = useNotifications();

  if (!toasts || toasts.length === 0) {
    return null;
  }

  return (
    <div
      className="pointer-events-none fixed inset-0 z-50 flex flex-col items-end justify-end p-6"
      aria-live="polite"
      aria-atomic="false"
    >
      {toasts.map((toast) => (
        <NotificationToast
          key={toast.id}
          toast={toast}
          onDismiss={() => dismissToast(toast.id)}
        />
      ))}
    </div>
  );
}

/**
 * Notification Badge
 *
 * Badge showing unread notification count.
 * Displays on the bell icon in the header.
 */

'use client';

import React from 'react';

interface NotificationBadgeProps {
  count: number;
  max?: number; // Maximum number to display before showing "99+"
  size?: 'sm' | 'md' | 'lg';
  variant?: 'default' | 'primary' | 'danger';
}

export function NotificationBadge({
  count,
  max = 99,
  size = 'md',
  variant = 'danger'
}: NotificationBadgeProps) {
  if (count <= 0) {
    return null;
  }

  const displayCount = count > max ? `${max}+` : count.toString();
  const sizeClasses = getSizeClasses(size);
  const variantClasses = getVariantClasses(variant);

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full font-semibold tabular-nums ${sizeClasses} ${variantClasses}`}
      aria-label={`${count} unread notifications`}
    >
      {displayCount}
    </span>
  );
}

function getSizeClasses(size: NotificationBadgeProps['size']): string {
  switch (size) {
    case 'sm':
      return 'min-w-[16px] h-4 px-1 text-[10px]';
    case 'lg':
      return 'min-w-[28px] h-7 px-2 text-sm';
    case 'md':
    default:
      return 'min-w-[20px] h-5 px-1.5 text-xs';
  }
}

function getVariantClasses(variant: NotificationBadgeProps['variant']): string {
  switch (variant) {
    case 'primary':
      return 'bg-sr-primary text-white';
    case 'default':
      return 'bg-gray-500 text-white';
    case 'danger':
    default:
      return 'bg-red-500 text-white';
  }
}

/**
 * Notification badge with pulsing animation for urgent notifications
 */
export function PulsingNotificationBadge(props: NotificationBadgeProps) {
  if (props.count <= 0) {
    return null;
  }

  return (
    <span className="relative inline-flex">
      <NotificationBadge {...props} />
      <span className="absolute -right-0.5 -top-0.5 flex h-3 w-3">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75"></span>
        <span className="relative inline-flex h-3 w-3 rounded-full bg-red-500"></span>
      </span>
    </span>
  );
}

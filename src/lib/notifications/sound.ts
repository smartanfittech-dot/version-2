/**
 * Notification Sound System
 *
 * Utilities for playing notification sounds (Slack-like).
 * Supports different sound types for different notification categories.
 */

'use client';

import type { NotificationSoundType, NotificationSound, NOTIFICATION_SOUNDS } from '@/types/notifications';

// Sound cache to avoid reloading audio files
const audioCache = new Map<string, HTMLAudioElement>();

/**
 * Play a notification sound
 */
export function playNotificationSound(
  soundType: NotificationSoundType = 'default',
  volume?: number
): void {
  // Check if sound is enabled in user settings
  const soundEnabled = getSoundPreference();
  if (!soundEnabled) {
    return;
  }

  // Check quiet hours
  if (isQuietHours()) {
    return;
  }

  const soundConfig = getSoundConfig(soundType);
  if (!soundConfig) {
    console.warn(`No sound configuration found for type: ${soundType}`);
    return;
  }

  try {
    const audio = getOrCreateAudio(soundConfig.file_path);
    audio.volume = volume !== undefined ? volume : soundConfig.volume;

    // Play the sound
    audio.currentTime = 0; // Reset to start
    audio.play().catch((error) => {
      console.error('Error playing notification sound:', error);
    });
  } catch (error) {
    console.error('Error in playNotificationSound:', error);
  }
}

/**
 * Get or create audio element from cache
 */
function getOrCreateAudio(filePath: string): HTMLAudioElement {
  let audio = audioCache.get(filePath);

  if (!audio) {
    audio = new Audio(filePath);
    audio.preload = 'auto';
    audioCache.set(filePath, audio);
  }

  return audio;
}

/**
 * Get sound configuration for a notification type
 */
function getSoundConfig(soundType: NotificationSoundType): NotificationSound | null {
  const sounds: Record<NotificationSoundType, NotificationSound> = {
    default: {
      type: 'default',
      file_path: '/sounds/notification-default.mp3',
      volume: 0.5,
    },
    message: {
      type: 'message',
      file_path: '/sounds/message.mp3',
      volume: 0.4,
    },
    meeting: {
      type: 'meeting',
      file_path: '/sounds/meeting-reminder.mp3',
      volume: 0.6,
    },
    alert: {
      type: 'alert',
      file_path: '/sounds/alert.mp3',
      volume: 0.7,
    },
    success: {
      type: 'success',
      file_path: '/sounds/success.mp3',
      volume: 0.3,
    },
  };

  return sounds[soundType] || null;
}

/**
 * Get user's sound preference from localStorage
 */
function getSoundPreference(): boolean {
  if (typeof window === 'undefined') return false;

  const preference = localStorage.getItem('notification_sound_enabled');
  return preference === null || preference === 'true'; // Default to enabled
}

/**
 * Set user's sound preference
 */
export function setSoundPreference(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem('notification_sound_enabled', enabled.toString());
}

/**
 * Check if current time is within quiet hours
 */
function isQuietHours(): boolean {
  if (typeof window === 'undefined') return false;

  const quietHoursStr = localStorage.getItem('notification_quiet_hours');
  if (!quietHoursStr) return false;

  try {
    const quietHours = JSON.parse(quietHoursStr);
    if (!quietHours.enabled) return false;

    const now = new Date();
    const currentHour = now.getHours();

    const start = quietHours.start_hour;
    const end = quietHours.end_hour;

    // Handle overnight quiet hours (e.g., 22:00 to 08:00)
    if (start > end) {
      return currentHour >= start || currentHour < end;
    } else {
      return currentHour >= start && currentHour < end;
    }
  } catch (error) {
    console.error('Error parsing quiet hours:', error);
    return false;
  }
}

/**
 * Set quiet hours
 */
export function setQuietHours(enabled: boolean, startHour: number, endHour: number): void {
  if (typeof window === 'undefined') return;

  localStorage.setItem('notification_quiet_hours', JSON.stringify({
    enabled,
    start_hour: startHour,
    end_hour: endHour,
  }));
}

/**
 * Preload all notification sounds
 */
export function preloadNotificationSounds(): void {
  if (typeof window === 'undefined') return;

  const soundTypes: NotificationSoundType[] = ['default', 'message', 'meeting', 'alert', 'success'];

  soundTypes.forEach((soundType) => {
    const soundConfig = getSoundConfig(soundType);
    if (soundConfig) {
      getOrCreateAudio(soundConfig.file_path);
    }
  });
}

/**
 * Test a notification sound
 */
export function testNotificationSound(soundType: NotificationSoundType = 'default'): void {
  playNotificationSound(soundType, 0.5);
}

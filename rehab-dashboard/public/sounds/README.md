# Notification Sounds

This directory contains audio files for notification sounds in the Smartan Rehab Dashboard.

## Required Sound Files

The notification system requires the following MP3 files:

### 1. `default.mp3`
**Used for**: General notifications
- new_join_request
- form_issue

**Characteristics**: Subtle, professional tone

---

### 2. `urgent.mp3`
**Used for**: High-priority notifications
- patient_alert (high priority)

**Characteristics**: Attention-grabbing but not alarming

---

### 3. `success.mp3`
**Used for**: Positive notifications
- session_completed

**Characteristics**: Pleasant, uplifting tone

---

### 4. `message.mp3`
**Used for**: Communication notifications
- new_message

**Characteristics**: Friendly, conversational tone

---

### 5. `alert.mp3`
**Used for**: Time-sensitive notifications
- upcoming_meeting
- program_change

**Characteristics**: Clear, informative tone

---

## Sound Requirements

- **Format**: MP3
- **Duration**: 0.5 - 2 seconds recommended
- **Volume**: Normalized to prevent jarring sounds
- **File Size**: Under 50KB per file recommended

## Quiet Hours

The notification system respects quiet hours (configurable in user settings):
- Default quiet hours: 10 PM - 7 AM
- Sounds are muted during quiet hours
- Visual notifications still appear

## Testing Sounds

To test notification sounds:

1. Open browser console
2. Run: `new Audio('/sounds/default.mp3').play()`
3. Verify sound plays correctly

## Implementation

Sounds are played by `src/lib/notifications/sound.ts`:

```typescript
import { playNotificationSound } from '@/lib/notifications/sound';

// Play a sound
await playNotificationSound('default');
```

## Licensing

Ensure all sound files are properly licensed for commercial use. Recommended sources:
- freesound.org (CC0 or CC-BY licensed)
- zapsplat.com (free sound effects)
- Custom sound design

---

**Note**: Until sound files are added, the notification system will fail gracefully (no sound played, notification still displayed).

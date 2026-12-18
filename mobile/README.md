# Smartan Rehab - Patient Mobile App

## Overview

The patient-facing mobile application for Smartan Rehab. Built with React Native / Expo for iOS and Android.

---

## Features

- 📱 **Today's Workout**: View and complete prescribed exercises
- 🎥 **Demo Videos**: Watch exercise demonstrations
- 📝 **Session Logging**: Track sets, reps, duration, and pain levels
- 💬 **Feedback**: Report pain or issues to your physio
- 📊 **Progress Tracking**: View adherence, streaks, and recovery trends
- 🏆 **Achievements**: Celebrate milestones and consistency
- 🔔 **Reminders**: Get notified about scheduled workouts

---

## Tech Stack

- **React Native**: Cross-platform mobile framework
- **Expo**: Development tooling and managed workflow
- **TypeScript**: Type-safe development
- **React Navigation**: Navigation library
- **React Query**: Data fetching and caching
- **Zustand**: State management

---

## Getting Started

### Prerequisites

- Node.js 18+
- Expo CLI
- iOS Simulator (Mac) or Android Emulator

### Installation

1. **Navigate to mobile directory**
   ```bash
   cd mobile
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Start Expo development server**
   ```bash
   npm start
   ```

4. **Run on device/simulator**
   ```bash
   # iOS
   npm run ios

   # Android
   npm run android
   ```

---

## Project Structure

```
mobile/
├── src/
│   ├── screens/          # Screen components
│   ├── components/       # Reusable components
│   ├── navigation/       # Navigation configuration
│   ├── api/              # API client
│   ├── hooks/            # Custom hooks
│   ├── store/            # State management
│   ├── utils/            # Utilities
│   └── types/            # TypeScript types
├── assets/               # Images, fonts, etc.
├── app.json              # Expo configuration
└── package.json
```

---

## Development

### Running on Device

1. Install Expo Go app on your phone
2. Scan QR code from terminal
3. App will load on your device

### Building for Production

```bash
# Build for iOS
eas build --platform ios

# Build for Android
eas build --platform android
```

---

## Design Considerations

- **Offline Support**: Allow session logging even without internet
- **Accessibility**: VoiceOver/TalkBack support for visually impaired
- **Performance**: Smooth video playback and animations
- **Battery Efficiency**: Optimize for long workout sessions

---

## API Integration

The mobile app connects to the main backend API:

```typescript
const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

// Example: Fetch today's program
const program = await fetch(`${API_BASE_URL}/api/patients/program`, {
  headers: {
    'Authorization': `Bearer ${accessToken}`,
  },
});
```

---

## Next Steps

1. Set up React Native / Expo project
2. Implement authentication flow
3. Build workout screen with video player
4. Create session logging UI
5. Implement pain/feedback reporting
6. Add progress tracking charts
7. Set up push notifications
8. Test on iOS and Android devices

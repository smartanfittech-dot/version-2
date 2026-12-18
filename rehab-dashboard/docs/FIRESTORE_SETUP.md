# Firestore Security Rules & Indexes

Documentation for all Firestore collections, security rules, and indexes for the Smartan Rehab Dashboard.

## Security Rules Overview

All security rules are defined in `firestore.rules` and deployed to Firebase Cloud Firestore.

### Key Principles

1. **Server-First Architecture**: Most write operations go through Server Actions using the Admin SDK, which bypasses security rules
2. **Real-time Listeners**: Client-side components use real-time listeners for live updates, protected by read-only rules
3. **User Isolation**: Users can only access their own data or data they're authorized to see through workspace membership or care team relationships

---

## Collection Rules

### User Notifications

**Path**: `users/{userId}/notifications/{notificationId}`

**Purpose**: Real-time notifications for users (physios, doctors, patients)

**Rules**:
```javascript
match /users/{userId}/notifications/{notificationId} {
  allow get: if signedIn() && uid() == userId;
  allow list: if signedIn() && uid() == userId && request.query.limit <= 50;
  allow write: if false; // Server-only writes
}
```

**Usage**:
- Client: Real-time listener in `NotificationListener.tsx`
- Server: Created via Admin SDK in notification server actions
- Query: Filtered by `dismissed == false`, ordered by `created_at DESC`, limit 50

**Index Required**: See [Indexes](#notification-indexes)

---

### Patient Metrics

**Path**: `patient_metrics/{patientId}`

**Purpose**: Aggregated weekly metrics for patient progress tracking

**Rules**:
```javascript
match /patient_metrics/{patientId} {
  allow read: if signedIn(); // Care team can read
  allow write: if false; // Server-only (Cloud Functions)
}
```

**Usage**:
- Client: Server Component fetches in `patients/[patientId]/page.tsx`
- Server: Updated nightly by Cloud Function (to be implemented)
- Components: `PatientOverviewEnhanced`, `WeeklyComparisonTable`, `ProgressChart`

**Data Structure**:
```typescript
interface PatientMetrics {
  patient_id: string;
  workspace_id: string;
  weekly_metrics: WeekMetrics[];
  current_phase: ProgramPhase;
  alerts: ProgressAlert[];
  updated_at: Timestamp;
}
```

---

### Patient Programs

**Path**: `patient_programs/{patientId}_{weekStart}`

**Purpose**: Weekly exercise programs assigned to patients

**Rules**:
```javascript
match /patient_programs/{programId} {
  allow read: if signedIn(); // Care team can read
  allow write: if false; // Server-only
}
```

**Usage**:
- Client: Loaded in `VisualProgramPlanner.tsx`
- Server: Created via `planner-actions.ts` server actions
- Components: `WeeklyCalendarGrid`, `ExerciseCard`

---

### Program Templates

**Path**: `program_templates/{templateId}`

**Purpose**: Reusable exercise program templates for physios

**Rules**:
```javascript
match /program_templates/{templateId} {
  allow read: if signedIn(); // Any physio can read
  allow write: if false; // Server-only
}
```

**Usage**:
- Client: Loaded in program planner template selector
- Server: Created when physio saves program as template

---

### Session Annotations

**Path**: `session_annotations/{sessionId}_{exerciseId}`

**Purpose**: Video annotations, pose overlays, and feedback for exercise sessions

**Rules**:
```javascript
match /session_annotations/{annotationId} {
  allow read: if signedIn(); // Care team can read
  allow write: if false; // Server-only
}
```

**Usage**:
- Client: Loaded in `VideoAnnotationModal.tsx`
- Server: Created via `annotation-actions.ts` server actions
- Components: `VideoPlayerWithAnnotations`, `AnnotationToolbar`, `PoseOverlay`

**Data Structure**:
```typescript
interface SessionAnnotation {
  session_id: string;
  exercise_id: string;
  annotations: Annotation[]; // Pen, text, arrow, circle, highlight
  quick_messages: { template: string; sent_at: Timestamp }[];
  overlay_config: { show_skeleton: boolean; show_angles: boolean };
  metrics_snapshot: { max_heel_height: number; angle_at_peak: number };
}
```

---

### Message Templates

**Path**: `message_templates/{templateId}`

**Purpose**: Quick reply templates for messaging and annotations

**Rules**:
```javascript
match /message_templates/{templateId} {
  allow read: if signedIn(); // Any user can read
  allow write: if false; // Server-only
}
```

**Usage**:
- Client: Loaded in `MessagePanel`, `EnhancedMessageComposer`
- Server: Seeded with default templates, usage tracking updated server-side

**Seed Data**:
- "Great work this week! 💪"
- "Slow the movement down at the bottom"
- "Focus on keeping your knee aligned"
- "Let's adjust your program based on this"
- (6 more templates)

---

### Patient Feedback

**Path**: `patient_feedback/{patientId}`

**Purpose**: Patient-submitted feedback on pain, difficulty, and session notes

**Rules**:
```javascript
match /patient_feedback/{patientId} {
  allow read: if signedIn(); // Care team and patient can read
  allow write: if signedIn() && uid() == patientId; // Patient writes own
}
```

**Usage**:
- Client: Patient mobile app writes, physio dashboard reads
- Server: Linked to messages via `message-actions.ts`
- Components: `PatientFeedbackCard` in messaging

---

### Planner State

**Path**: `planner_state/{physioId}`

**Purpose**: UI state for program planner (filters, collapsed state, last patient)

**Rules**:
```javascript
match /planner_state/{physioId} {
  allow read, write: if signedIn() && uid() == physioId;
}
```

**Usage**:
- Client: Written by `VisualProgramPlanner.tsx` on state changes
- Purpose: Persist UI preferences across sessions

---

### Channels (Enhanced Messaging)

**Path**: `channels/{channelId}`

**Subpath**: `channels/{channelId}/messages/{messageId}`

**Rules**: Already defined in workspace-based rules (lines 129-139)

**Usage**:
- Client: Real-time listener in `MessagingView.tsx`
- Server: Messages created via `message-actions.ts`
- Components: `EnhancedMessageComposer`, `MessageWithMedia`

**Index Required**: See [Indexes](#channel-indexes)

---

## Indexes

### Notification Indexes

**Collection**: `notifications` (subcollection under users)

**Fields**:
- `dismissed` (ASCENDING)
- `created_at` (DESCENDING)

**Query**:
```typescript
query(
  collection(db, `users/${userId}/notifications`),
  where('dismissed', '==', false),
  orderBy('created_at', 'desc'),
  limit(50)
)
```

**Status**: ✅ Deployed

---

### Channel Indexes

**Collection**: `channels`

**Fields**:
- `participant_uids` (ARRAY_CONTAINS)
- `last_message_at` (DESCENDING)

**Query**:
```typescript
query(
  collection(db, 'channels'),
  where('participant_uids', 'array-contains', userId),
  orderBy('last_message_at', 'desc')
)
```

**Status**: ✅ Deployed

---

### Patient Metrics Indexes

**Collection**: `patient_metrics`

**Fields**:
- `patient_id` (ASCENDING)
- `updated_at` (DESCENDING)

**Query**: Used for fetching latest metrics per patient

**Status**: ✅ Deployed

---

### Session Annotations Indexes

**Collection**: `session_annotations`

**Fields**:
- `session_id` (ASCENDING)
- `exercise_id` (ASCENDING)

**Query**: Used for fetching all annotations for a specific exercise in a session

**Status**: ✅ Deployed

---

## Deployment

### Deploy Rules Only
```bash
cd a:\webapps\rehab-dashboard
firebase deploy --only firestore:rules
```

### Deploy Indexes Only
```bash
firebase deploy --only firestore:indexes
```

### Deploy Both
```bash
firebase deploy --only firestore
```

---

## Security Considerations

### What's Protected

1. **User Data Isolation**: Users can only read their own notifications, planner state
2. **Write Protection**: All critical writes go through Server Actions with Admin SDK
3. **Query Limits**: List queries have max limits (50 for notifications, 100 for channels)
4. **Workspace Isolation**: Workspace-based collections require membership validation

### What's NOT Protected (by design)

1. **Patient Metrics**: Any signed-in user can read (care team validation on server)
2. **Exercise Library**: Public to all authenticated users
3. **Message Templates**: Public to all authenticated users

These are intentionally open for read because:
- Care team validation is complex and done server-side
- Exercise library is meant to be shared across workspace
- Templates are non-sensitive reference data

### Migration Notes

If you have existing data in these collections, ensure:
1. All documents follow the expected schema
2. Indexes are built before deploying rules (rules deploy is instant, indexes take time)
3. Test with Firebase Emulator first: `firebase emulators:start`

---

## Testing Rules

### With Firebase Emulator

```bash
firebase emulators:start --only firestore
```

The emulator uses the rules from `firestore.rules` automatically.

### With Rules Playground

Firebase Console → Firestore → Rules → Rules Playground

Test queries like:
```
// User reading their own notifications
Collection: users/{userId}/notifications
Operation: list
Auth: Logged in as {userId}
```

---

## Troubleshooting

### "Missing or insufficient permissions" Error

**Symptom**: Client-side real-time listener fails with permissions error

**Common Causes**:
1. Rules not deployed: Run `firebase deploy --only firestore:rules`
2. User not authenticated: Check `auth.currentUser` is not null
3. Query exceeds limit: Check query has `limit()` ≤ allowed limit
4. Path mismatch: Verify collection path matches rules exactly

**Example Fix**:
```typescript
// ❌ Wrong - no limit
const q = query(collection(db, 'notifications'), orderBy('created_at'));

// ✅ Correct - has limit ≤ 50
const q = query(
  collection(db, `users/${userId}/notifications`),
  where('dismissed', '==', false),
  orderBy('created_at', 'desc'),
  limit(50)
);
```

### Index Not Found Error

**Symptom**: Query fails with "The query requires an index"

**Solution**:
1. Firebase Console → Firestore → Indexes
2. Click the auto-generated link in the error message
3. OR manually deploy: `firebase deploy --only firestore:indexes`
4. Wait for index to build (can take minutes for large collections)

---

## Production Checklist

- [x] Security rules deployed
- [x] Composite indexes deployed
- [ ] Cloud Function for metrics aggregation deployed
- [ ] Storage rules for annotated clips configured
- [ ] Notification sound files uploaded to `/public/sounds/`
- [ ] Test all queries with production data
- [ ] Monitor Firestore usage in Firebase Console

---

## Related Documentation

- [INTEGRATION_SUMMARY.md](../INTEGRATION_SUMMARY.md) - Feature integration overview
- [SCHEMA.md](./SCHEMA.md) - Complete data model documentation
- [firestore.rules](../firestore.rules) - Current security rules
- [firestore.indexes.json](../firestore.indexes.json) - Current indexes

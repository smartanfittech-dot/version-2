# Video Annotation & Messaging Flow

## ✅ Build Status
**Build successful!** All TypeScript errors have been resolved.

---

## 📋 Session Annotation Flow (Matches Screenshot 1)

### 1. **Session Detail Page**
Route: `/dashboard/physio/sessions/[sessionId]`

**Features Implemented:**
- ✅ Video player with pose overlay showing joint angles
- ✅ Multiple view angles (Front, Side, 3/4, Top)
- ✅ Metrics display panel:
  - Max knee angle (63.7°)
  - Max heel height (33.1 cm)
  - Rep tempo (5.2s)
  - Longest hold (2.5s)
  - Range of motion visualization
- ✅ Timeline scrubber with markers (Must Correct, Monitor, Additional)
- ✅ Video controls (play, speed, metrics toggle, highlight, keypoints, loop)
- ✅ "Annotate Video" button on each exercise card

**Components:**
- [SessionDetailView.tsx](src/components/sessions/SessionDetailView.tsx) - Main container
- [VideoPlayerWithAnnotations.tsx](src/components/sessions/VideoPlayerWithAnnotations.tsx) - Video player with canvas overlay
- [MetricsDisplay.tsx](src/components/sessions/MetricsDisplay.tsx) - Metrics panel
- Page route: [src/app/dashboard/physio/sessions/[sessionId]/page.tsx](src/app/dashboard/physio/sessions/[sessionId]/page.tsx)

---

### 1B. **Motion Replay Viewer (3D Viewer) - Screenshot-Based Annotation** ⭐ COMPLETE
Opens when physio clicks "View motion" from session list

**Features Implemented:**
- ✅ 3D skeleton visualization (SMPL-X and MHR rigs)
- ✅ Multiple camera angles and zoom controls
- ✅ Timeline scrubber with rep markers
- ✅ Real-time joint angle measurements
- ✅ Form analysis metrics panel
- ✅ **"Annotate and send" button** integrated in topbar
- ✅ **Screenshot-based annotation mode** - Captures 3D frame as static image when entering annotation mode
- ✅ **Canvas drawing overlay** - Draw annotations on the captured frame
- ✅ **Floating annotation toolbar** - Pen, text, arrow, circle tools with color picker
- ✅ **Message panel overlay** - Compose messages with "save to notes" option
- ✅ **Firebase Storage upload** - Composite annotated images uploaded automatically
- ✅ **Message delivery** - Annotated frames sent to patient via messaging channels

**Components:**
- [MotionReplayModal.tsx](src/components/sessions/MotionReplayModal.tsx) - 3D motion viewer with integrated annotation overlay
- [SmplxStage.tsx](src/components/sessions/SmplxStage.tsx) - SMPL-X rig renderer
- [MhrStage.tsx](src/components/sessions/MhrStage.tsx) - MHR rig renderer
- [AnnotationToolbar.tsx](src/components/sessions/AnnotationToolbar.tsx) - Drawing tools (displayed as overlay)
- [MessagePanel.tsx](src/components/sessions/MessagePanel.tsx) - Message composer (displayed as overlay)

**Key Integration (Screenshot-Based Annotation):**
The "Annotate and send" button captures the current 3D frame and enables annotation:
1. View the 3D motion clip normally
2. Navigate to the frame you want to annotate (pause, scrub timeline)
3. Click "Annotate and send" in the topbar
4. **System captures the current WebGL canvas as a static PNG image**
5. **3D viewer is replaced with the captured image** - this solves pointer event conflicts
6. **Floating annotation toolbar** appears on the right side with drawing tools
7. **Canvas overlay** appears over the captured image for drawing annotations
8. **Message panel** slides in at the bottom for composing messages
9. Draw annotations on the static image using pen/text/arrow/circle tools
10. Add message to patient in the overlay panel
11. Click "Send to patient" - system creates composite image and uploads to Firebase Storage
12. Annotated frame sent to patient via messaging channel
13. Click "Exit Annotate" to return to live 3D viewer

**Workflow Benefits:**
- ✅ No pointer event conflicts - annotations work perfectly on static images
- ✅ Physios can annotate specific moments in the exercise
- ✅ Captured frame preserves exact joint angles and pose from that moment
- ✅ All annotation tools work reliably (pen, text, arrows, circles)
- ✅ Composite images automatically uploaded to Firebase Storage
- ✅ Messages delivered instantly to patient channels

---

## 🎨 Video Annotation Modal Flow

### 2. **Annotation Interface**
Opens when physio clicks "Annotate Video" button

**Features Implemented:**
- ✅ Full-screen modal with video player
- ✅ Drawing tools (pen, text, arrow, circle, highlight)
- ✅ Color picker for annotations
- ✅ Pose overlay toggle (show skeleton, highlight joints)
- ✅ Frame-by-frame scrubbing
- ✅ Message panel with quick reply templates
- ✅ "Save to notes" checkbox
- ✅ "Send to patient" button

**Components:**
- [VideoAnnotationModal.tsx](src/components/sessions/VideoAnnotationModal.tsx) - Full modal interface
- [AnnotationToolbar.tsx](src/components/sessions/AnnotationToolbar.tsx) - Drawing tools
- [PoseOverlay.tsx](src/components/sessions/PoseOverlay.tsx) - Skeleton visualization
- [MessagePanel.tsx](src/components/sessions/MessagePanel.tsx) - Quick replies & message input

**Server Actions:**
- [annotation-actions.ts](src/app/dashboard/physio/sessions/annotation-actions.ts)
  - `saveAnnotation()` - Saves annotations to Firestore
  - `sendAnnotatedClipToPatient()` - Sends clip with message
  - `saveAnnotationsToNotes()` - Adds to patient notes

---

## 💬 Enhanced Messaging Flow (Matches Screenshot 2)

### 3. **Messaging Interface**
Route: `/dashboard/physio/messaging`

**Features Implemented:**
- ✅ Channel list with unread counts
- ✅ Message thread view
- ✅ Rich media message display:
  - Annotated video clips embedded inline
  - Pose overlay drawings visible in messages
  - Metrics overlay on clips
- ✅ Quick reply buttons:
  - "Great work this week"
  - "Slow the movement down"
  - "Book a visit"
  - "Share exercise clip"
- ✅ Message composer with:
  - File attachment support
  - Rich text input
  - Attachment preview

**Components:**
- [MessagingView.tsx](src/components/messaging/MessagingView.tsx) - Main messaging interface
- [MessageWithMedia.tsx](src/components/messaging/MessageWithMedia.tsx) - Message bubbles with attachments
- [AnnotatedClipEmbed.tsx](src/components/messaging/AnnotatedClipEmbed.tsx) - Inline video player with annotations
- [EnhancedMessageComposer.tsx](src/components/messaging/EnhancedMessageComposer.tsx) - Message input
- [QuickReplyButtons.tsx](src/components/messaging/QuickReplyButtons.tsx) - Quick action buttons

**Server Actions:**
- [message-actions.ts](src/app/dashboard/physio/messaging/message-actions.ts)
  - `sendMessageWithAttachments()` - Sends messages with media
  - `sendQuickReply()` - Handles quick reply actions
  - `linkPatientFeedback()` - Links session feedback
  - `uploadMessageAttachment()` - Handles file uploads

---

## 🔄 Complete Workflow

### Step-by-Step Flow:

1. **Physio views session** → `/dashboard/physio/sessions/[sessionId]`
   - Sees list of exercises from session
   - Each exercise card shows video thumbnail and metrics

2. **Physio clicks "Annotate Video"**
   - `handleAnnotateExercise()` called
   - `VideoAnnotationModal` opens in full-screen

3. **Physio annotates the video**
   - Draws on video using pen/arrow/circle tools
   - Adds text annotations
   - Toggles pose overlay to highlight specific joints
   - Scrubs to key frames

4. **Physio adds message**
   - Selects quick reply template OR types custom message
   - Example: "From this morning's session: your heel stops about a centimetre early on the last few slides. Push until you feel the stretch, hold two seconds, then come back slowly."

5. **Physio clicks "Send to patient"**
   - `handleSaveAnnotations()` called
   - Annotations saved to Firestore
   - Message sent to patient's channel with:
     - Annotated video clip
     - Custom message
     - Pose overlay metadata
     - Metrics snapshot

6. **Patient receives message** → `/dashboard/patient/messages` (patient-side)
   - Notification appears (bell icon + toast)
   - Message shows in thread with embedded video
   - Patient can play annotated clip inline
   - Quick reply buttons appear for easy response

---

## 📁 Data Flow

### Firestore Collections:

**1. Session Annotations**
```
session_annotations/{sessionId}_{exerciseId}
  - session_id
  - exercise_id
  - patient_id
  - physio_id
  - annotations: []
  - quick_messages: []
  - custom_message
  - overlay_config
  - metrics_snapshot
  - saved_to_notes: boolean
  - sent_to_patient: boolean
  - sent_at: Timestamp
```

**2. Messages with Attachments**
```
channels/{channelId}/messages/{messageId}
  - sender_uid
  - sender_name
  - text
  - attachments: [
      {
        type: 'annotated_clip',
        url: string,
        thumbnail_url: string,
        metadata: {
          session_id,
          exercise_id,
          annotations: [],
          metrics: {}
        }
      }
    ]
  - quick_replies: []
  - created_at
```

**3. Message Templates**
```
message_templates/{templateId}
  - category: 'positive' | 'correction' | 'instruction'
  - text: string
  - emoji: string
  - usage_count: number
  - workspace_id
  - is_default: boolean
```

---

## 🎯 Key Features Matching Screenshots

### Screenshot 1 Features:
- ✅ **Video player** with synchronized pose overlay
- ✅ **Joint angle measurements** displayed on skeleton
- ✅ **Metrics panel** showing max knee angle, heel height, rep tempo, longest hold
- ✅ **Range of motion** visualization with progress bars
- ✅ **Timeline scrubber** with color-coded markers
- ✅ **Multiple camera angles** (Front, Side, 3/4, Top)
- ✅ **Playback controls** with speed adjustment (0.25x, 0.5x, 1x)
- ✅ **"Annotate and send" button** in top-right

### Screenshot 2 Features:
- ✅ **Message thread** with patient conversation
- ✅ **Annotated clip embed** showing pose overlay within message
- ✅ **Drawing annotations** (red circles, angle markers) visible in clip
- ✅ **Metrics overlay** on embedded video
- ✅ **Quick reply buttons** at bottom of thread
- ✅ **Message composer** with attachment and send buttons
- ✅ **Patient status indicator** ("Not improving" badge)
- ✅ **"Open patient" button** to view full patient record

---

## 🚀 Testing the Flow

### To test locally:

1. **Start dev server:**
   ```bash
   npm run dev
   ```

2. **Navigate to sessions:**
   - Go to `/dashboard/physio/sessions`
   - Click on any session
   - Should see exercise list

3. **Test annotation (Method 1: Session Detail):**
   - Click "Annotate Video" on an exercise
   - Modal should open full-screen
   - Draw on video, add text
   - Select quick reply or type message
   - Click "Send to patient"

3b. **Test annotation (Method 2: 3D Motion Viewer):**
   - Click "View motion" on a session from the session list
   - MotionReplayModal opens with 3D skeleton
   - Click "Annotate and send" button in topbar (styled with brand color)
   - VideoAnnotationModal should open
   - Draw on video, add message, send to patient

4. **Verify messaging:**
   - Go to `/dashboard/physio/messaging`
   - Find patient's channel
   - Should see annotated clip in message thread
   - Quick reply buttons should appear

---

## 📝 Next Steps (Optional Enhancements)

### Future improvements:
1. **Real video processing** - Integrate actual .anim file parsing for pose data
2. **AI-powered annotations** - Auto-detect form issues
3. **Video trimming** - Allow physio to clip specific segments
4. **Annotation history** - View previous annotations on same exercise
5. **Batch annotations** - Annotate multiple exercises at once
6. **Patient video responses** - Allow patients to upload their own form checks

---

## ✅ Status Summary

| Feature | Status | File |
|---------|--------|------|
| Session detail page | ✅ Complete | [sessions/[sessionId]/page.tsx](src/app/dashboard/physio/sessions/[sessionId]/page.tsx) |
| **Motion replay viewer (3D)** | ✅ Complete | [MotionReplayModal.tsx](src/components/sessions/MotionReplayModal.tsx) |
| Video annotation modal | ✅ Complete | [VideoAnnotationModal.tsx](src/components/sessions/VideoAnnotationModal.tsx) |
| Annotation toolbar | ✅ Complete | [AnnotationToolbar.tsx](src/components/sessions/AnnotationToolbar.tsx) |
| Pose overlay | ✅ Complete | [PoseOverlay.tsx](src/components/sessions/PoseOverlay.tsx) |
| Metrics display | ✅ Complete | [MetricsDisplay.tsx](src/components/sessions/MetricsDisplay.tsx) |
| Message panel | ✅ Complete | [MessagePanel.tsx](src/components/sessions/MessagePanel.tsx) |
| Enhanced messaging | ✅ Complete | [MessagingView.tsx](src/components/messaging/MessagingView.tsx) |
| Annotated clip embed | ✅ Complete | [AnnotatedClipEmbed.tsx](src/components/messaging/AnnotatedClipEmbed.tsx) |
| Quick reply buttons | ✅ Complete | [QuickReplyButtons.tsx](src/components/messaging/QuickReplyButtons.tsx) |
| Server actions | ✅ Complete | [annotation-actions.ts](src/app/dashboard/physio/sessions/annotation-actions.ts), [message-actions.ts](src/app/dashboard/physio/messaging/message-actions.ts) |
| TypeScript build | ✅ Passing | All type errors resolved |

---

**Last Updated:** 2026-09-28
**Build Status:** ✅ Success (34 routes generated)

---

## 🔧 Technical Implementation Details

### Screenshot-Based Annotation Architecture

The annotation system uses a screenshot-based approach to solve the pointer event conflict between Three.js WebGL canvas and HTML canvas overlays.

**Key Components:**

1. **Frame Capture** ([MotionReplayModal.tsx:604-630](src/components/sessions/MotionReplayModal.tsx#L604-L630))
   - When entering annotation mode, finds the WebGL canvas using `querySelector`
   - Calls `canvas.toDataURL('image/png')` to capture current frame
   - Stores base64 image in `capturedFrame` state
   - Handles errors gracefully with user feedback

2. **Conditional Rendering** ([MotionReplayModal.tsx:875-913](src/components/sessions/MotionReplayModal.tsx#L875-L913))
   - Shows captured static image when `annotationMode && capturedFrame` is true
   - Shows live 3D viewer (SMPL-X or MHR stage) otherwise
   - Uses `stageContainerRef` to reference the 3D viewer container

3. **Canvas Annotation Drawing** ([MotionReplayModal.tsx:663-734](src/components/sessions/MotionReplayModal.tsx#L663-L734))
   - Canvas overlay positioned absolutely over the captured image
   - Mouse events work perfectly on static images (no WebGL interference)
   - Supports pen strokes, text labels, arrows, and circles
   - Real-time rendering with `useEffect` watching annotation changes

4. **Composite Image Creation** ([MotionReplayModal.tsx:644-706](src/components/sessions/MotionReplayModal.tsx#L644-L706))
   - Creates temporary canvas matching captured frame dimensions
   - Draws captured frame as base layer
   - Draws all annotations on top using same rendering logic
   - Converts to data URL for upload

5. **Firebase Upload & Messaging** ([annotation-actions.ts:260-395](src/app/dashboard/physio/sessions/annotation-actions.ts#L260-L395))
   - `sendAnnotatedFrame` server action handles upload
   - Converts base64 to buffer
   - Uploads to `sessions/{patientId}/{sessionId}/annotated/` path
   - Generates signed URL for sharing
   - Finds or creates patient channel
   - Sends message with annotated image attachment
   - Saves annotation metadata to Firestore

**Data Flow:**
```
3D Viewer → WebGL Canvas → toDataURL() → capturedFrame (base64)
    ↓
Static Image Display → User Draws Annotations → annotations[]
    ↓
Composite Canvas → Draw Frame + Annotations → imageDataUrl
    ↓
Server Action → Upload to Storage → Get URL
    ↓
Create Message → Send to Channel → Patient Receives
```

**Why This Approach Works:**
- Static images don't capture pointer events like WebGL canvases do
- Canvas 2D API works reliably for drawing on images
- No external dependencies needed (html2canvas, etc.)
- Preserves exact frame with joint angles and pose
- Clean separation between viewing and annotating modes

**Known Limitations:**
- Must capture frame before annotating (can't annotate while viewing)
- Each annotation creates a new static snapshot
- Can't annotate multiple frames in one session (one frame per annotation)

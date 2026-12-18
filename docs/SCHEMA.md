# Firestore schema

Every collection: who owns it, what it holds, and how it is queried.
For how the pieces behave together, see [`ARCHITECTURE.md`](ARCHITECTURE.md).

**Ownership key**

| Owner | Meaning |
|---|---|
| **App** | Written by the mobile app. The dashboard reads it only |
| **Shared** | Both sides write, under the rules in [`MOBILE_CONTRACT.md`](MOBILE_CONTRACT.md) |
| **Server** | Written only by Next.js server actions |
| **Functions** | Written only by Cloud Functions |

Types use TypeScript notation. `Timestamp` is a Firestore timestamp. Field names use
`snake_case`, except inside app-owned documents, which keep the app's conventions.

---

## Map

```
users ──┬── physios/{uid}          one physiotherapist, holding their join_code
        │         │
        │         └── join_codes/{SMA-REHAB-nnn}   issued from counters/physio_join_code
        │
        ├── users.physios[]        the join request and its status
        ├── users.doctors[]        the version 1 doctor link
        │
        └── rehab_programs/{uid}_{date}   the plan the mobile app reads
                  │
                  └── rehab_workouts/{id} the starter exercise catalogue
```

## Index of collections

| Path | Owner | Purpose |
|---|---|---|
| `users/{uid}` | App | Patient profile |
| `users/{uid}/notifications/{id}` | Server | User notifications (upcoming meetings, join requests, messages, etc.) |
| `gym_sessions/{id}` | App | Recorded sessions |
| `join_codes/{CODE}` | Server | Maps a code to a physio and workspace |
| `counters/{name}` | Server | Monotonic sequences, e.g. practice-code numbering |
| `rehab_programs/{patientUid}_{YYYY-MM-DD}` | Server (app reads) | One patient's plan for one day |
| `patient_programs/{patientId}_{weekStart}` | Server | Weekly exercise programs with daily assignments |
| `program_templates/{id}` | Server | Reusable program templates |
| `planner_state/{physioId}` | Server | Planner UI state (filters, collapsed state, etc.) |
| `rehab_workouts/{exerciseId}` | Server, read-only | Starter library (version 1 catalogue) |
| `physios/{uid}` | Server | Physio role record |
| `doctors/{uid}` | Server | Doctor role record |
| `patient_metrics/{patientId}` | Functions | Aggregated patient metrics and progress alerts |
| `session_annotations/{sessionId}_{exerciseId}` | Server | Video annotations with drawings, text, and pose overlays |
| `message_templates` | Server | Quick reply templates for video annotations and messaging |
| `patient_feedback/{patientId}` | Shared | Patient-submitted session feedback (pain, difficulty, notes) |
| `channels/{channelId}` | Server | Messaging channels between physios and patients |
| `channels/{channelId}/messages/{id}` | Server | Enhanced messages with media attachments and quick replies |

---

## App-owned

### `users/{uid}`

The patient profile. **Never written by the dashboard.**

| Field | Type | Dashboard use |
|---|---|---|
| `name` | string | Display (copied into links and summaries) |
| `email` | string | Invite matching |
| `phone` | string | Invite matching (confirm field name with app team) |
| `physio_uid` | string | **Legacy.** Read only during migration |
| `joinRequests/{doctorId}.status` | 0, 2, −1 | **Legacy.** Read only during the transition period |

**Joining a physiotherapist.** A patient who enters a practice code gets an entry in the
`physios` array on this same document, written by the app. It mirrors `doctors`, which has
always worked this way.

```ts
{
  physios: [
    {
      physio_uid: string
      join_code: string          // e.g. 'SMA-REHAB-001'
      status: 2 | 0 | -1         // pending | approved | rejected
      requested_at: Timestamp
    }
  ]
  physio_uids: string[]          // flat companion - see below
  physio_uid: string             // legacy, or a doctor assignment - approving does not write it
}
```

`physio_uids` is not redundant. Firestore cannot query a field inside an array of maps, so
it is the only way to find a patient by physiotherapist without reading every user
document. The app maintains it; if an append to `physios` ever misses it, that request is
invisible to the physiotherapist and the patient waits forever with no error raised
anywhere.

The dashboard rewrites only the one array entry whose `physio_uid` is the deciding
physiotherapist, inside a transaction - the array cannot be patched in place, so a plain
read-modify-write would drop any entry the app appended in between.

Patients assigned before practice codes existed have a `physio_uid` and **no `physios`
entry**. They are joined; code that filters on status must treat a missing entry as
approved, or every existing caseload empties.

**Queries:**

| Screen | Query |
|---|---|
| Waiting to join | `physio_uids array-contains uid`, then `physios[].status == 2` in memory |
| My patients | `physio_uids array-contains uid` and `physio_uid == uid` together, then `isPhysioPatient` in memory |

Neither needs a composite index: `array-contains` and a single equality both use the
automatic single-field indexes.

### `gym_sessions/{id}`

A recorded session. **Fields to confirm with the app team.** The dashboard needs:

| Field | Type | Needed for |
|---|---|---|
| patient uid | string | Everything |
| start time | Timestamp | Matching to a program day |
| device time zone | string (IANA) | Local date. Falls back to the patient's link time zone |
| exercise ids | string[] | Matching to prescribed exercises |
| per-exercise reps | map | Quality signal |
| Storage paths | string | Replay: `gym_sessions/{uid}/{timestamp}/videos/` and `/output/` |

---

## Joining

### `join_codes/{CODE}`

The document id **is** the code, and there are two live formats:

| Format | Example | Issued by |
|---|---|---|
| Practice code | `SMA-REHAB-001` | every physio, from their dashboard (`getOrIssuePhysioCode`) |
| Legacy code | `K7Q2MX` | 6 chars from `23456789ABCDEFGHJKLMNPQRSTUVWXYZ`. No longer issued - the code that created these was removed with the workspace feature - but existing ones still resolve |

Both resolve from the same collection, by id. A patient may type either, so input is
canonicalised before the lookup - see `canonicalPhysioCode` in `src/shared/physioCode.ts`
and the algorithm published to the app team in [`MOBILE_CONTRACT.md`](MOBILE_CONTRACT.md).

```ts
{
  physio_uid: string
  workspace_id: string         // legacy; '' for every code issued now
  physio_name: string          // shown in the app before joining
  practice_name: string
  active: boolean              // false after rotation or when the physio is removed
  created_at: Timestamp
}
```

Read by the app with `get` only. Listing is denied, so codes can't be enumerated by the
app - but a practice code is sequential, so the public `/join/{code}` page IS walkable.
It exposes only `physio_name` and `practice_name`, and is served `noindex`.

`physio_name` and `practice_name` are **snapshots taken when the code is issued** and are
never refreshed. A physio who later renames themselves or their clinic keeps the old
values here until someone reissues the code.

Retired, not deleted: `removePhysio` sets `active: false` so a printed QR resolves to
"this code isn't active" rather than pointing at a physio who can no longer sign in.

### `counters/{name}`

Monotonic sequences. One document per sequence.

```ts
// counters/physio_join_code
{ next: number }              // the NEXT number to issue; starts at 1
```

Bumped inside the same transaction that creates a `join_codes` document, so a code is
never issued twice and never skips. The sequence is global rather than per-practice, which
is what makes `SMA-REHAB-001` unique product-wide - and also what makes practice codes
enumerable.

## Roles

### `physios/{uid}` and `doctors/{uid}`

The existence of the document is the role.

```ts
// physios/{uid}
{
  name: string
  email: string
  default_workspace_id: string
  join_code?: string           // e.g. 'SMA-REHAB-001', denormalised from join_codes
  created_at: Timestamp
}

// Version 1 records predate the fields above and instead carry:
//   physio_name, physio_email, physio_clinic, physio_specialization, status
// Code that reads a physio for display must handle both - see resolveCodeFields
// in src/lib/patients/physioCodes.ts.

// doctors/{uid}
{
  name: string
  email: string
  specialty?: string
  notify_defaults: { instant: boolean, digest: 'daily' | 'weekly' | 'off', digest_day?: 0-6 }
  created_at: Timestamp
}
```

## Library and plans

### `rehab_programs/{patientUid}_{YYYY-MM-DD}`

A **record**. It stores full copies of each exercise, so later library edits never
rewrite what a patient was told. The path stays top-level because the app reads it.

```ts
{
  patient_id: string
  program_date: string         // 'YYYY-MM-DD' in the patient's time zone
  physio_id: string
  workspace_id: string         // new in version 2; additive
  status: string
  exercise_ids: string[]
  exercises: Array<{
    instanceId: string
    exerciseId: string
    name: string
    muscle: string
    position: string
    sets: number
    reps: number
    notes?: string
    image: string
    timeOfDay?: 'morning' | 'afternoon' | 'evening'  // which session; absent on older days
  }>
  // The same rows split by session. `exercises` is their ordered union.
  sessions: {
    morning?: Array<…same row shape…>
    afternoon?: Array<…>
    evening?: Array<…>
  }
  updated_at: Timestamp
}
```

Rules kept from version 1: one exercise at most once per day, and applying a
template adds only the missing exercises.

**Queries:** week view `patient_id == p, program_date >= from, program_date <= to` ·
missed-session job `workspace_id == ws, program_date == d`

| | `rehab_programs` | `templates` |
|---|---|---|
| Stores | Full copies | Ids only |
| Answers | What was this patient told on 14 Sep? | What should the next knee patient get? |
| After a library edit | Unchanged | Updated |

### `rehab_workouts/{exerciseId}`

The version 1 global catalogue, kept read-only as the **starter library**. Physios copy
entries from it into their own workspace.

---

## Enhanced Features

### `patient_metrics/{patientId}`

Aggregated metrics for patient progress tracking. Written by Cloud Functions during nightly aggregation.

```ts
{
  patient_id: string
  workspace_id: string
  weekly_metrics: Array<{
    week_start: string         // YYYY-MM-DD (Monday)
    knee_flexion_avg: number
    knee_extension_avg: number
    form_score_avg: number
    reps_completed: number
    sessions_completed: number
  }>
  current_phase: {
    phase_name: string
    start_date: string
    target_flexion: number
    target_extension: number
    adherence_pct: number
    improvement_pct: number
  }
  alerts: Array<{
    type: 'warning' | 'info' | 'success'
    message: string
    detected_at: Timestamp
    metrics_reference: object
  }>
  updated_at: Timestamp
}
```

**Queries:** `patient_id == p` for patient overview

### `patient_programs/{patientId}_{weekStart}`

Weekly exercise programs. Replaces the single-day `rehab_programs` for the visual planner.

```ts
{
  patient_id: string
  physio_id: string
  workspace_id: string
  week_start: string           // YYYY-MM-DD (Monday)
  daily_programs: Array<{
    date: string               // YYYY-MM-DD
    day_of_week: string
    exercises: Array<{
      exercise_id: string
      name: string
      sets: number
      reps: number
      duration_sec?: number
      notes?: string
      completed?: boolean
      completed_at?: Timestamp
    }>
  }>
  template_id?: string         // If created from template
  notes?: string
  notified_at?: Timestamp      // When patient was notified
  created_at: Timestamp
  updated_at: Timestamp
}
```

**Queries:** `patient_id == p, week_start >= from, week_start <= to`

### `program_templates/{id}`

Reusable weekly program templates.

```ts
{
  name: string
  description?: string
  created_by: string           // Physio UID
  workspace_id: string
  weekly_program: Array<{
    day_of_week: number        // 0-6 (Monday-Sunday)
    exercises: Array<{
      exercise_id: string
      sets: number
      reps: number
      duration_sec?: number
      notes?: string
    }>
  }>
  tags: string[]
  usage_count: number
  created_at: Timestamp
  updated_at: Timestamp
}
```

**Queries:** `workspace_id == ws, ORDER BY usage_count DESC`

### `session_annotations/{sessionId}_{exerciseId}`

Video annotations for session review and patient feedback.

```ts
{
  session_id: string
  exercise_id: string
  patient_id: string
  physio_id: string
  annotations: Array<{
    id: string
    type: 'pen' | 'text' | 'arrow' | 'circle' | 'highlight'
    timestamp_ms: number
    frame: number
    paths?: Array<{x: number, y: number}>[]  // For pen strokes
    text?: string
    position?: {x: number, y: number}
    center?: {x: number, y: number}
    radius?: number
    start?: {x: number, y: number}
    end?: {x: number, y: number}
    color: string
    created_by: string
    created_at: Timestamp
  }>
  quick_messages: Array<{
    template: string
    sent_at: Timestamp
  }>
  custom_message?: string
  overlay_config: {
    show_skeleton: boolean
    show_angles: boolean
    highlighted_joints: string[]
    angle_precision: number
  }
  metrics_snapshot: {
    max_heel_height: number
    longest_hold: number
    angle_at_peak: number
    avg_form_score: number
  }
  saved_to_notes: boolean
  sent_to_patient: boolean
  sent_at?: Timestamp
  created_at: Timestamp
  updated_at: Timestamp
}
```

Coordinates use normalized values (0-1) to work across different video sizes.

### `message_templates`

Quick reply templates for annotations and messaging.

```ts
{
  category: 'positive' | 'correction' | 'instruction'
  text: string
  emoji?: string
  usage_count: number
  workspace_id: string
  created_at: Timestamp
}
```

### `users/{uid}/notifications/{id}`

Real-time notifications for patients and physios.

```ts
{
  type: 'upcoming_meeting' | 'new_join_request' | 'new_message' |
        'session_completed' | 'patient_alert' | 'program_change' | 'form_issue'
  priority: 'normal' | 'high' | 'urgent'
  recipient_uid: string
  recipient_role: 'physio' | 'doctor' | 'patient'
  title: string
  message: string
  icon?: string
  action_url?: string
  action_label?: string
  metadata: object           // Type-specific data
  read: boolean
  read_at?: Timestamp
  dismissed: boolean
  dismissed_at?: Timestamp
  created_at: Timestamp
  expires_at?: Timestamp
}
```

**Queries:** `recipient_uid == u, read == false, ORDER BY created_at DESC`

### `patient_feedback/{patientId}`

Patient-submitted feedback linked to messaging channels.

```ts
{
  patient_id: string
  feedback_items: Array<{
    session_id: string
    pain_level?: number        // 0-10
    difficulty_level?: number  // 1-5
    notes?: string
    submitted_at: Timestamp
  }>
  discussion_channel_id: string
  updated_at: Timestamp
}
```

### `channels/{channelId}/messages/{id}`

Enhanced messaging with rich media attachments.

```ts
{
  sender_uid: string
  sender_name: string
  content: string
  attachments: Array<{
    type: 'video' | 'image' | 'annotated_clip' | 'exercise' | 'file' | 'feedback'
    url: string
    thumbnail_url?: string
    metadata: {
      session_id?: string
      exercise_id?: string
      annotations?: Annotation[]
      duration_ms?: number
      pain_level?: number
      difficulty_level?: number
    }
  }>
  quick_replies?: Array<{
    id: string
    text: string
    icon?: string
    action?: {
      type: 'book_visit' | 'share_exercise' | 'send_encouragement'
      exercise_id?: string
    }
  }>
  reply_count: number
  latest_reply_at?: Timestamp
  read: boolean
  created_at: Timestamp
}
```

---

## Activity and attention

## Audit

## Status codes

`join_requests.status` keeps the app's numeric codes:

| Value | Meaning |
|---|---|
| `2` | pending |
| `0` | approved |
| `-1` | rejected |

All dashboard-owned statuses are strings.

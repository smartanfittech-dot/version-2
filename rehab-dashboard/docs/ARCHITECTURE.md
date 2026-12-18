# Architecture

How Smartan Rehab version 2 fits together, how access is decided, and how it is meant to
scale. Field-level detail is in [`SCHEMA.md`](SCHEMA.md).

## Contents

1. [Principles](#principles)
2. [System overview](#system-overview)
3. [Tenancy and roles](#tenancy-and-roles)
4. [Authentication](#authentication)
5. [Access control](#access-control)
6. [Core flows](#core-flows)
7. [Read models](#read-models)
8. [Realtime](#realtime)
9. [Scaling](#scaling)
10. [Audit and observability](#audit-and-observability)
11. [Migrating from version 1](#migrating-from-version-1)
12. [Open questions](#open-questions)

---

## Principles

1. **The workspace is the tenant.** Every piece of practice data carries a
   `workspace_id` or lives under `workspaces/{workspaceId}`.
2. **The mobile app's contract doesn't move.** `users` and `gym_sessions` are read,
   never written. New behaviour goes into collections the dashboard owns.
3. **The server writes, the browser listens.** All writes go through server actions or
   Cloud Functions. The browser opens rules-protected listeners only where live updates
   matter: chat, notifications and the patient list.
4. **Precompute what lists need.** A list screen reads one small summary document per
   row. It never aggregates sessions on page load.
5. **Fan out on write.** An alert is written to each recipient's inbox when it happens,
   so reading an inbox is one cheap query.
6. **Everything is paginated and idempotent.** No unbounded reads. Every background job
   can safely run twice.

---

## System overview

```mermaid
flowchart LR
  subgraph Clients
    APP[Mobile app<br/>patients]
    WEB[Web dashboard<br/>physios and doctors]
  end

  subgraph Vercel
    NEXT[Next.js 16<br/>server components<br/>server actions]
  end

  subgraph Firebase
    AUTH[Auth]
    FS[(Firestore)]
    ST[(Storage)]
    FN[Cloud Functions<br/>triggers and schedules]
    CT[Cloud Tasks]
  end

  EXT[SendGrid · Twilio]

  APP -- reads plan, writes sessions<br/>and join requests --> FS
  APP --> ST
  WEB -- live listeners --> FS
  WEB --> NEXT
  NEXT -- Admin SDK --> FS
  NEXT --> AUTH
  FS -- document events --> FN
  FN --> CT --> FN
  FN --> FS
  FN --> EXT
  NEXT --> EXT
```

| Component | Responsibility |
|---|---|
| Mobile app | Patient experience. Owned by the app team |
| Next.js on Vercel | Pages, server actions, validation, invitations, planning |
| Firestore | All data. One database, one region |
| Cloud Functions | Anything triggered by the app's writes, or by time: events, summaries, alerts, missed sessions, digests |
| Cloud Tasks | Spreads large jobs into small ones so no single function run grows with the number of patients |
| Storage | Exercise images, session recordings, chat and page attachments |

---

## Tenancy and roles

```mermaid
flowchart TB
  P[Physio account] -- member of --> W[Workspace]
  W -- owns --> LIB[Exercises and templates]
  W -- owns --> CH[Channels and pages]
  PT[Patient account] -- patient_links --> W
  D[Doctor account] -- care_team, per patient --> PT
```

- **Workspace.** Created at physio sign-up. Holds members, the exercise library,
  templates, channels, pages, summaries and events.
- **Members.** `workspaces/{id}/members/{uid}` with role `owner` or `physio`. A practice
  starts with one owner. The model already supports colleagues joining later without
  a schema change.
- **Patient link.** `patient_links/{patientUid}` connects a patient to one workspace and
  one assigned physio. A patient belongs to one practice at a time.
- **Care team.** `care_team/{patientUid}_{doctorUid}` gives one doctor access to one
  patient.

### Resolving roles

A role is still collection membership, with no custom claims:

```
physios/{uid} exists   →  can use physio workspaces (membership decides which)
doctors/{uid} exists   →  can use the doctor inbox
neither                →  patient (mobile app only; the web dashboard refuses them)
```

`resolveRoles()` reads both documents in parallel and returns **all** roles held. A
person can be a physio in their own practice and a doctor for a colleague's patient.
Someone holding both roles gets a role switcher in the sidebar. The chosen role is kept
in the `active_role` hint cookie, and the server still checks the real role on every
request.

---

## Authentication

Unchanged from version 1:

```
browser  signInWithEmailAndPassword()          → ID token
         POST /api/auth/session
server   verifyIdToken() → createSessionCookie()
         Set-Cookie: smartan_session   httpOnly   the credential
                     active_role       readable   a routing hint only
```

The hint cookie decides where the user is sent, never what they can see. There is no
`localStorage` copy of the session.

**Physio sign-up** adds one step. The browser creates the Auth user, then a server
action creates `physios/{uid}`, the workspace, the owner membership and the join code
in a single transaction. Before inviting anyone, the physio must verify their email.

The **browser SDK is signed in as well**, so live listeners can pass Firestore rules.
The session cookie stays the authority for the server. If the two ever disagree, the
client signs out of both.

---

## Access control

| Layer | Where | Trust |
|---|---|---|
| Routing | `src/proxy.ts` | Optimistic. Reads the `active_role` hint |
| Server | `src/lib/access/scope.ts` | Authoritative for everything the server reads or writes |
| Rules | `firestore.rules` | Authoritative for live listeners and the mobile app |

### Server helpers

```ts
requireRole('physio' | 'doctor')        // verifies the session cookie and the role record
requireWorkspace(workspaceId)           // + membership in that workspace
assertPatientAccess(scope, patientUid)  // + the patient is reachable from this scope
```

`assertPatientAccess` works the same way at any scale. It never loads a list of
patients:

```ts
export async function assertPatientAccess(scope: Scope, patientUid: string) {
  if (scope.role === 'physio') {
    const link = await adminDb.doc(`patient_links/${patientUid}`).get();
    if (link.get('status') !== 'active' || link.get('workspace_id') !== scope.workspaceId) {
      throw new ForbiddenError();
    }
    return { workspaceId: scope.workspaceId };
  }
  const row = await adminDb.doc(`care_team/${patientUid}_${scope.uid}`).get();
  if (row.get('status') !== 'active') throw new ForbiddenError();
  return { workspaceId: row.get('workspace_id') as string };
}
```

The Admin SDK bypasses rules, so these helpers are the only thing protecting patient
data on the server. Code review rule: **no Firestore query in `lib/` without a scope
argument.**

Documents fetched by id, such as an exercise, are checked after the read: their
`workspace_id` must match the scope.

---

## Core flows

### Physio sign-up

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Server action
  participant F as Firestore
  B->>B: createUserWithEmailAndPassword
  B->>S: completePhysioSignup(idToken, name, timezone)
  S->>F: transaction
  Note over F: physios/{uid}<br/>workspaces/{ws}<br/>workspaces/{ws}/members/{uid}<br/>join_codes/{CODE}
  S-->>B: session cookie, redirect to /w/{ws}
```

### Patient joins

```mermaid
sequenceDiagram
  participant A as Mobile app
  participant F as Firestore
  participant Fn as Functions
  participant W as Physio dashboard
  A->>F: get join_codes/{CODE}
  A->>F: create join_requests/{patient}_{physio} (status 2)
  F->>Fn: onJoinRequestCreated
  Fn->>F: pending invite for this phone or email?
  alt matches an invite
    Fn->>F: approve, create patient_links
  else no match
    Fn->>F: notification for the physio
    W->>F: physio approves (server action)
    Note over F: join_requests status 0<br/>patient_links active<br/>patient channel and summary created
  end
  A-->>A: listener shows Joined
```

When a physio adds a patient by phone or email, an SMS or email goes out containing
the app link **and the join code**, and a `patient_invites` document is recorded. If
the request that follows comes from that phone or email, it is approved automatically.
Approval always creates the patient's channel and summary in the same transaction.

### Doctor invitation

1. From a patient's **Care team** tab, the physio enters a doctor's email.
2. The server creates `invitations/{id}` holding the **hash** of a random token, then
   emails the link.
3. No `care_team` rows are written yet. They are keyed by the doctor's uid, which may
   not exist until the invitation is accepted.
4. The doctor opens the link. The server hashes the token and looks the invitation up.
5. On accept, the server creates the Auth user and `doctors/{uid}` if they don't exist,
   then writes an active `care_team` row for each patient in the invitation.
6. Revoking an invitation or removing a doctor sets a status. Nothing is deleted, so the
   record of who had access survives.

### Planning

Unchanged in behaviour. The planner writes `rehab_programs/{patientUid}_{YYYY-MM-DD}`
with snapshot exercises, now stamped with `workspace_id`. Saving a day writes a
`plan_updated` event, which the summary job uses to know how many sessions were
planned.

### Session recorded → alerts

```mermaid
flowchart LR
  S[App writes gym_sessions] --> T[onSessionCreated]
  T --> E[events/session_completed_{sessionId}]
  T --> Q[Quality check<br/>lib anim]
  Q -- drop detected --> E2[events/quality_drop_{sessionId}]
  E --> SUM[Update patient summary]
  E2 --> SUM
  SUM -- attention changed --> CT[Copy to care_team rows]
  E2 --> N[Notify doctors with instant alerts on,<br/>and the assigned physio]
```

### Missed sessions

A scheduled function runs **every hour**. In each run it only handles workspaces
where local midnight has just passed, using `workspaces.timezone` or the patient's own
time zone when set. For each of those workspaces it enqueues one Cloud Task. The task
walks the workspace's active patients in pages of 200 and compares yesterday's
`rehab_programs` with that patient's `gym_sessions` for the same local date. A planned
day with no session writes `events/session_missed_{patient}_{date}`.

Two consecutive misses make the event high severity.

### Digests

A daily scheduled function enqueues one task per doctor whose digest is due (daily, or
weekly on their chosen day). The task reads that doctor's `care_team` rows, which
already carry the attention fields, and sends one email.

### Signals available today

| Signal | Source | Severity |
|---|---|---|
| Session completed | `gym_sessions` created | info |
| Session missed | Nightly comparison | warning, high after two in a row |
| Adherence below 60% over 7 days | Patient summary | warning |
| Movement quality drop | `lib/anim` rep count and range of motion against prescription | high |
| Physio flag | Button on the patient page | high |
| Pain score | **Not available yet.** Added when the app records it | high when 7 or more |

---

## Read models

Documents kept up to date by functions so that screens stay cheap:

| Read model | Written by | Powers |
|---|---|---|
| `workspaces/{ws}/patient_summaries/{patient}` | Event handlers, summary rebuild | Patient table and board, home "needs attention" |
| Attention fields on `care_team` rows | Copied from the summary when attention changes | Doctor inbox, digests |
| `workspaces/{ws}.stats` | Batched counter job every minute | Sidebar badges |
| Last message fields on `channels` | Message writes | Channel list ordering and previews |
| `notifications/{uid}/items` | Fan-out on write | Notification bell |

### Attention score

```
high    (rank 2)  open flag, or missed_streak >= 2, or quality drop in the last 7 days
medium  (rank 1)  adherence_7d < 0.6, or no session for 4 days while a plan exists
normal  (rank 0)  everything else
```

The thresholds are in `functions/src/shared/attention.ts`. Summaries can be rebuilt from
events at any time with `scripts/rebuild-summaries.mjs`, so a threshold change never
needs a data fix.

---

## Realtime

| Screen | Listener | Why |
|---|---|---|
| Channel or thread | Last 50 messages, then paginate back | Chat |
| Sidebar | Own `channel_reads` and channel `last_message_at` | Unread markers |
| Bell | Own unread notifications, limit 20 | Alerts |
| Patient table | Summaries, first page only | Attention changes appear live |
| Everything else | None | Server-rendered, refreshed after actions |

Listeners are opened in client components with the browser SDK and are always
limited. Writes, including sending a message, still go through server actions, so
validation and audit logging stay in one place.

---

## Scaling

The design aims to keep every screen's cost independent of practice size.

### Firestore limits and how they are handled

| Limit | Handling |
|---|---|
| A document holds at most 1 MiB | No unbounded arrays. Care teams, members, messages and page history are separate documents. Page bodies live apart from page metadata |
| About 1 sustained write per second per document | No counters in hot documents. Workspace stats are batched once a minute |
| Hotspots when many writes per second have increasing indexed values | Auto-generated ids for high-volume collections. Index exemptions for timestamp fields that are never queried |
| New collections should ramp traffic gradually (the 500/50/5 rule) | Bulk jobs are spread out through Cloud Tasks with a rate limit |
| A batch or transaction holds at most 500 writes | Migration and fan-out code chunks at 400 |
| `in` queries accept at most 30 values | Never used for access. Access is always a direct document read |

### Practices

- **Cursor pagination** everywhere (`startAfter`), never `offset`.
- **Deterministic ids** for derived documents (`session_completed_{sessionId}`), so a
  retried trigger does nothing the second time.
- **Cloud Tasks for fan-out.** A scheduler enqueues, and tasks do bounded work.
- **`getAll()` in chunks of 100** when resolving many documents by id.
- **Denormalise display names** (patient name, workspace name) onto rows that need them.
  A rename triggers a background update.
- **One region** for Firestore, Functions and Vercel.

### When Firestore alone isn't enough

| Need | Add |
|---|---|
| Full-text search across patients, pages and messages | Typesense or Algolia, fed by the Firebase extension or a trigger |
| Reporting and outcomes analytics | Firestore → BigQuery streaming export |
| Very large practices | Nothing structural. Tenancy already isolates workspaces |

### Cost awareness

Every screen should state its read budget in a comment near its data loader. Targets:
workspace home under 60 reads, patient page under 40, doctor inbox under 30 for the
first page.

---

## Audit and observability

- **Audit log.** `workspaces/{ws}/audit/{id}` is append-only and written only by the
  server. It records sign-ins to a workspace, patient record views, plan changes,
  approvals, invitations, access changes and exports. Doctors' views are logged under
  the patient's workspace.
- **Structured logs.** Functions and server actions log JSON with `workspace_id`,
  `actor_uid` and `request_id`, never patient names or notes.
- **Error tracking.** Sentry (or similar) on web and functions, with patient data
  scrubbed.
- **Rules tests.** `npm run test:rules` runs in CI and must pass before any rules deploy.

Health data is regulated in most markets. Confirm which laws apply where you launch
before storing real patient data, and choose the Firestore region to match any data
residency requirements.

---

## Migrating from version 1

`scripts/migrate-v2.mjs` runs in stages. Each stage is a dry run until `--commit`, is
safe to re-run, and prints what it would do.

1. **Workspaces.** For every `physios/{uid}`: create a workspace, owner membership and
   join code.
2. **Library.** Copy `rehab_workouts` into each workspace's `exercises`, keeping the same
   ids so existing template references still resolve. Copy `program_templates` into each
   workspace whose physio used them. `rehab_workouts` stays as the read-only starter
   library.
3. **Links.** For every `users` document with `physio_uid`, create `patient_links` and a
   patient summary. Patients approved by a doctor with no physio are **listed, not
   guessed**, for manual assignment.
4. **Care team.** Every approved `users.joinRequests/{doctorId}` becomes an active
   `care_team` row for the patient's workspace.
5. **Programs.** Stamp `workspace_id` on `rehab_programs`, in pages of 400.
6. **Channels.** Create a patient channel for each active link.
7. **Summaries.** Rebuild from the last 30 days of programs and sessions.

Run it on staging with a copy of production data first. The legacy
`prisma/schema.prisma` is deleted in the same release.

### Transition period

Older app versions still send doctor codes. Until the app team confirms that old
versions are gone, the doctor inbox keeps a **Legacy join requests** panel that reads
`users.joinRequests`. Approving there also creates the `patient_links` document.

---

## Open questions

| Question | Owner | Blocks |
|---|---|---|
| Exact `gym_sessions` fields: patient uid field name, timestamp and time zone, exercise ids, per-exercise reps | App team | Missed sessions, quality signal |
| Does the app merge or overwrite `users` documents? Does it read `physio_uid`? | App team | Whether `physio_uid` is mirrored |
| Does the app read `rehab_workouts` directly? | App team | Moving the catalogue |
| Can old app versions be forced to update? | App team | End of the transition period |
| Pain score after each session | App team | Pain alerts |
| Launch market and applicable health-data law | Product | Region, retention, consent flows |

# Smartan Rehab

**Recovery. Guided. Measured.**

A workspace for physiotherapists to run their rehab practice. It feels like Notion
and Slack, and is built for clinical work.

A physiotherapist signs up and gets a workspace. In it they build an exercise
library, plan each patient's week, and talk about each patient in a dedicated
thread. Patients join from the mobile app with the physio's join code and follow
their plan there. Doctors are invited to individual patients. They can see those
patients' progress and are notified when something needs their attention.

> **This README describes version 2.** Version 1 was doctor-led: the doctor owned the
> clinic and the catalogue and approved patients. Version 2 is physio-led. The
> version 1 README is kept at [`docs/README-v1.md`](docs/README-v1.md) for reference.
> [What changed](#what-changed-from-version-1) is summarised below.

---

## Contents

1. [Who does what](#who-does-what)
2. [What changed from version 1](#what-changed-from-version-1)
3. [Stack](#stack)
4. [Documentation](#documentation)
5. [Getting started](#getting-started)
6. [Environment variables](#environment-variables)
7. [Repository layout](#repository-layout)
8. [Scripts](#scripts)
9. [Deploying](#deploying)
10. [Conventions and gotchas](#conventions-and-gotchas)

---

## Who does what

| Role | How they get in | What they can do |
|---|---|---|
| **Physiotherapist** | Signs up at `/sign-up` | Owns a workspace. Approves patients, builds exercises and templates, plans weeks, invites doctors, writes notes, chats in patient threads |
| **Doctor** | Accepts an invitation from a physio | Sees only the patients they were invited to, across every practice that invited them. Receives alerts and digests. Can post in those patients' threads |
| **Patient** | Mobile app, using the physio's join code | Follows their plan and records sessions. The mobile app is built and owned by a separate team |

A doctor's account is **global**. Access is granted **one patient at a time**. A doctor
invited by three practices has one login and one inbox covering all three.

---

## What changed from version 1

| Area | Version 1 | Version 2 |
|---|---|---|
| Owner | Doctor | Physiotherapist, through a workspace |
| First account | `npm run set-role` | Self sign-up |
| Patient joins with | Doctor's `docID` | Physio's 6-character join code |
| Patient approved by | Doctor | Physiotherapist |
| Caseload boundary | `users.physio_uid` | `patient_links/{patientUid}` |
| Exercise catalogue | One global `rehab_workouts` | Per workspace, plus a read-only starter library |
| Doctor access | The whole clinic | Per patient, through `care_team` |
| Notifications | Join requests only | Alerts, digests, mentions and join requests |
| New | — | Patient threads (Slack-style), pages and notes (Notion-style), attention scoring, audit log |

Unchanged: Firebase Auth with session cookies, role-as-collection-membership,
snapshot programs versus reference templates, and one exercise per day.

---

## Stack

| Layer | Choice | Notes |
|---|---|---|
| Framework | **Next.js 16.2** (App Router, Turbopack) | See [Conventions](#conventions-and-gotchas) |
| Language | TypeScript, React 19 | |
| Auth | Firebase Auth + server session cookies | No custom claims |
| Database | Cloud Firestore | Server writes through the Admin SDK; the browser uses rules-protected live listeners |
| Background work | **Cloud Functions for Firebase (2nd gen)** + Cloud Tasks | Triggers, schedulers, fan-out. Requires the Blaze plan |
| Files | Firebase Storage | Exercise images, session recordings, attachments |
| Email | Resend | Invitations, digests |
| SMS | Twilio | Patient invitations |
| UI primitives | Radix UI, `cmdk`, `dnd-kit` | Command palette, menus, drag and drop |
| Editor | BlockNote (TipTap based) | Notion-style block editor for pages |
| 3D / motion | three.js, react-three-fiber | Session replay from `.anim` files |
| Hosting | Vercel (web), Firebase (functions, rules, indexes) | Keep all regions on the same continent |

Node **>= 20.9** (`.nvmrc` pins the version).

---

## Documentation

| Document | Read it when |
|---|---|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | You need to know how the pieces fit, how access works, or how it scales |
| [`docs/SCHEMA.md`](docs/SCHEMA.md) | You are reading or writing any Firestore collection |
| [`docs/DESIGN.md`](docs/DESIGN.md) | You are building UI |
| [`docs/MOBILE_CONTRACT.md`](docs/MOBILE_CONTRACT.md) | You are changing anything the mobile app reads or writes. **Share it with the app team** |
| [`firestore.rules`](firestore.rules) | Before any rules deploy. The rules are shared with the mobile app |
| [`firestore.indexes.json`](firestore.indexes.json) | When a query asks for a new index |

---

## Getting started

```bash
npm install
npm --prefix functions install
cp .env.example .env              # fill in the values below
npm run dev                       # http://localhost:3000
```

To run against the Firebase emulators instead of a live project:

```bash
npm run emulators                 # Auth, Firestore, Storage, Functions
NEXT_PUBLIC_USE_EMULATORS=1 npm run dev
```

Open `/sign-up` to create a physiotherapist. A workspace and a join code are created
with the account. There are no seeded accounts.

Use **three Firebase projects**: `smartan-dev`, `smartan-staging` and `smartan-prod`.
Never point a local server at production.

---

## Environment variables

All variables live in `.env` at the **project root**. A `.env` inside `src/` is ignored.

### Firebase client (public)

`NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`,
`NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`,
`NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID`

These are compiled into the browser bundle, which is expected. Firestore rules protect
the data, not these keys.

`NEXT_PUBLIC_USE_EMULATORS` set to `1` connects the browser SDK to local emulators.

### Firebase Admin (secret)

| Variable | Notes |
|---|---|
| `FIREBASE_PROJECT_ID` | |
| `FIREBASE_CLIENT_EMAIL` | From the service-account JSON |
| `FIREBASE_PRIVATE_KEY` | **One line, with literal `\n` escapes.** `readPrivateKey()` reports a truncated key by name |

### Email and SMS

| Variable | Notes |
|---|---|
| `RESEND_API_KEY` | API key with send access |
| `RESEND_FROM_EMAIL` | A sender on a domain verified with Resend |
| `RESEND_FROM_NAME` | e.g. `Smartan Rehab` |
| `APP_URL` | Absolute base URL for links in emails. Left as `localhost` in production, every invitation link breaks |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | |
| `TWILIO_FROM` or `TWILIO_MESSAGING_SERVICE_SID` | |
| `SMS_DEFAULT_COUNTRY_CODE` | Used to normalise phone numbers to E.164 |

### Cloud Functions

Functions read secrets through Firebase secret storage, not `.env`:

```bash
firebase functions:secrets:set RESEND_API_KEY
firebase functions:secrets:set TWILIO_AUTH_TOKEN
```

`functions/.env.<project>` holds non-secret values such as `APP_URL` and `REGION`.

---

## Repository layout

```
.
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   │   ├── sign-in/                    Everyone signs in here
│   │   │   ├── sign-up/                    PUBLIC — physiotherapist sign-up
│   │   │   └── invite/[token]/             PUBLIC — doctor or colleague accepts
│   │   ├── api/auth/session/               POST creates the session, DELETE signs out
│   │   ├── w/[workspaceId]/                Physio workspace (Notion/Slack shell)
│   │   │   ├── layout.tsx                  requireWorkspace() once for every page below
│   │   │   ├── page.tsx                    Home: needs attention, join requests, today
│   │   │   ├── patients/                   Table and board views
│   │   │   │   └── [patientId]/            Plan · Sessions · Thread · Notes · Care team
│   │   │   ├── planner/                    The week planner
│   │   │   ├── library/exercises/          Workspace exercise catalogue
│   │   │   ├── library/templates/          Program templates
│   │   │   ├── channels/[channelId]/       Team channels
│   │   │   ├── pages/[pageId]/             Notion-style pages
│   │   │   └── settings/                   Workspace, members, join code, notifications
│   │   └── doctor/                         Doctor shell (cross-workspace)
│   │       ├── page.tsx                    Inbox: needs attention, then everyone
│   │       ├── patients/[patientId]/       Read-only plan and sessions, plus thread
│   │       └── settings/
│   │
│   ├── components/
│   │   ├── shell/                          Sidebar, top bar, command palette, right panel
│   │   ├── ui/                             Primitives built on Radix, themed by tokens
│   │   ├── patients/  planner/  library/
│   │   ├── chat/                           Message list, composer, thread panel
│   │   └── pages/                          BlockNote editor, page tree
│   │
│   ├── lib/                                Server only, guarded by `server-only`
│   │   ├── firebase/admin.ts               Lazy Admin SDK
│   │   ├── firebase/client.ts              Browser SDK and live listeners
│   │   ├── auth/session.ts                 Session cookies, resolveRoles
│   │   ├── access/scope.ts                 requireRole, requireWorkspace, assertPatientAccess
│   │   ├── workspaces/                     Sign-up, members, join codes
│   │   ├── patients/                       Join requests, links, invites, summaries
│   │   ├── care-team/                      Doctor invitations and access
│   │   ├── rehab/                          Exercises, templates, programs
│   │   ├── chat/  pages/  notifications/
│   │   ├── audit/log.ts                    Append-only audit entries
│   │   └── anim/                           .anim parsing, kinematics, rep segmentation
│   │
│   ├── shared/                             Import-free constants and types, safe for client
│   ├── styles/tokens.css                   Design tokens (see DESIGN.md)
│   └── proxy.ts                            Route hints (formerly middleware.ts)
│
├── functions/                              Cloud Functions (own package.json)
│   └── src/
│       ├── triggers/                       onSessionCreated, onJoinRequestCreated, ...
│       ├── schedules/                      missedSessions, digests, summaryRebuild
│       ├── tasks/                          Cloud Tasks handlers for fan-out
│       └── shared/                         Attention scoring, event writers
│
├── scripts/                                Maintenance (dry run until --commit)
├── firestore.rules                         SHARED with the mobile app
├── firestore.indexes.json
├── storage.rules
├── firebase.json
└── docs/
```

Server actions live next to the route that uses them, in `actions.ts`.

---

## Scripts

```bash
npm run dev                 # web dev server
npm run build
npm run lint
npm run typecheck
npm run test                # unit tests
npm run test:rules          # Firestore rules tests against the emulator
npm run emulators

npm run roles               # list who holds which role
npm run join-code -- <workspaceId> --rotate --commit
```

Migration and maintenance (all dry run until `--commit`):

```bash
node scripts/migrate-v2.mjs                 # version 1 → version 2, see ARCHITECTURE.md
node scripts/migrate-v2.mjs --commit
node scripts/rebuild-summaries.mjs <workspaceId> --commit
node scripts/storage.mjs list | replace | assign | rename | restore | pull
```

---

## Deploying

### Web (Vercel)

1. Add every variable above in Vercel → Settings → Environment Variables.
2. Set `APP_URL` to the real URL.
3. Set the Vercel function region to match the Firestore region.

### Firebase

```bash
firebase deploy --only firestore:indexes      # first: queries fail until indexes build
firebase deploy --only functions
firebase deploy --only firestore:rules        # last, and only after the checks below
```

> **The rules file is shared with the mobile app.** A deploy replaces every rule in the
> project. Before deploying, check that the app-owned section of `firestore.rules`
> matches what is live in Firebase Console → Firestore → Rules, and run
> `npm run test:rules`. Agree any change to app-owned rules with the app team first.

### Keep `firebase-admin` on v13

`firebase-admin@14` pulls in `jose@6`, which is ESM-only and fails on Vercel with
`ERR_REQUIRE_ESM`. The symptom is a 500 from `/api/auth/session`. The pin is intentional.

If a `GET` to a `POST`-only route returns **500 instead of 405**, the module failed at
import time.

---

## Conventions and gotchas

**Next.js 16 is different.** `middleware.ts` is now `proxy.ts`. `cookies()`,
`headers()` and route `params` are async. `export const dynamic` is gone. Check
`node_modules/next/dist/docs/` before assuming an API.

**Every server action checks access itself.** Call `requireWorkspace()` or
`assertPatientAccess()` at the top. A server action is reachable on its own URL,
whichever page rendered the button.

**The Admin SDK ignores Firestore rules.** Every server query must be scoped by
workspace or by care team. The helpers in `lib/access/scope.ts` exist so that you never
write a bare query.

**Never write fields into `users` or `gym_sessions`.** They belong to the mobile app. See
[`docs/MOBILE_CONTRACT.md`](docs/MOBILE_CONTRACT.md).

**Programs are snapshots, templates are references.** Renaming an exercise updates
templates and never rewrites a past program. See [`docs/SCHEMA.md`](docs/SCHEMA.md).

**Every list is paginated with cursors.** No `offset`, no unbounded `get()`.

**Functions must be idempotent.** Triggers can run more than once. Write derived
documents with deterministic ids and `create()`.

**Firestore `Timestamp` cannot cross to a client component.** Convert to ISO strings in
the data layer.

**Server-only values stay server-side.** A constant shared with the client goes in
`src/shared/`, which imports nothing server-side.

**Don't run `next build` while `next dev` is running.** They share `.next/`.

**Add `loading.tsx` to every route that awaits Firestore**, so a skeleton streams
immediately.

**Keep Vercel, Firestore and Functions in the same region.** It is the difference between
about 60 ms and 600 ms per page.

# Smartan Rehab

**Recovery. Guided. Measured.**

A rehabilitation platform connecting doctors, physiotherapists and patients. Doctors
own the clinic and the exercise catalogue, physiotherapists plan each patient's week,
and patients follow the plan in the mobile app.

> **Note on history:** an earlier README described Prisma, PostgreSQL and NextAuth.
> None of that is used. The platform runs entirely on **Firebase** (Auth, Firestore,
> Storage). The old file is kept at [`docs/README-legacy-2026-07.md`](docs/README-legacy-2026-07.md)
> for reference only — do not follow its setup steps. A vestigial `prisma/schema.prisma`
> also remains on disk and is not wired to anything.

---

## Contents

1. [Stack](#stack)
2. [Getting started](#getting-started)
3. [Environment variables](#environment-variables)
4. [How Firebase is used](#how-firebase-is-used)
5. [Firestore data model](#firestore-data-model)
6. [Authentication and roles](#authentication-and-roles)
7. [Folder structure](#folder-structure)
8. [Feature walkthrough](#feature-walkthrough)
9. [Scripts](#scripts)
10. [Deploying to Vercel](#deploying-to-vercel)
11. [Conventions and gotchas](#conventions-and-gotchas)

---

## Stack

| Layer | Choice | Notes |
|---|---|---|
| Framework | **Next.js 16.2** (App Router, Turbopack) | Not the Next.js you may know — see [Conventions](#conventions-and-gotchas) |
| Language | TypeScript, React 19 | |
| Auth | **Firebase Auth** + server session cookies | No NextAuth |
| Database | **Cloud Firestore** | No SQL, no ORM |
| File storage | **Firebase Storage** | Exercise images, session videos, patient faces |
| Email | **SendGrid** v3 REST | Physiotherapist invitations |
| SMS | Twilio | Patient invitations (optional) |
| 3D / animation | three.js, react-three-fiber | Session replay from `.anim` files |
| Hosting | Vercel | |

Node **>= 20.9** (`.nvmrc` pins the version used).

---

## Getting started

```bash
npm install
cp .env.example .env     # then fill in the values — see below
npm run dev              # http://localhost:3000
```

There are no seeded demo accounts. Every account is a real Firebase Auth user whose
role comes from a Firestore document — see [Authentication and roles](#authentication-and-roles).
To create the first doctor, use `npm run set-role`.

---

## Environment variables

All of these live in `.env` at the **project root**. Next.js only reads `.env` from the
root — a `.env` inside `src/` is silently ignored.

### Firebase client (browser, public)

| Variable | Where to find it |
|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Firebase Console → Project settings → Your apps |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | same |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | same |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | same |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | same |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | same |

`NEXT_PUBLIC_` values are compiled into the browser bundle. That is expected — Firebase
client keys are not secrets; Firestore rules are what protect the data.

### Firebase Admin (server, secret)

| Variable | Notes |
|---|---|
| `FIREBASE_PROJECT_ID` | |
| `FIREBASE_CLIENT_EMAIL` | From the service-account JSON |
| `FIREBASE_PRIVATE_KEY` | **Single line, with literal `\n` escapes.** A truncated PEM is the most common setup failure; `readPrivateKey()` checks for the BEGIN/END lines and says so explicitly |

### SendGrid (physiotherapist invitations)

| Variable | Notes |
|---|---|
| `SENDGRID_API_KEY` | Restricted key with **Mail Send** permission only |
| `SENDGRID_FROM_EMAIL` | Must be a **verified sender** (Single Sender Verification, or an authenticated domain) |
| `SENDGRID_FROM_NAME` | Display name shown in the inbox, e.g. `Smartan Rehab` |
| `APP_URL` | Absolute base for the invite link, e.g. `https://your-app.vercel.app`. Falls back to `VERCEL_URL`, then `http://localhost:3000` |

`APP_URL` is the one that silently breaks invitations: left as `localhost:3000` in
production, every invite email links somewhere the recipient cannot reach.

### Twilio (optional, patient SMS)

`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` or
`TWILIO_MESSAGING_SERVICE_SID`, `SMS_DEFAULT_COUNTRY_CODE`.

---

## How Firebase is used

Three Firebase products, each with a clear job.

### 1. Firebase Auth — who the user is

Sign-in happens in the **browser** with the Firebase client SDK, which returns an ID
token. That token is immediately traded for an httpOnly **session cookie**:

```
browser: signInWithEmailAndPassword()  →  idToken
      ↓  POST /api/auth/session
server:  adminAuth.verifyIdToken(idToken)
         adminAuth.createSessionCookie(...)
         Set-Cookie: smartan_session (httpOnly, secure, sameSite=lax)
                     user_role       (readable by the proxy)
```

#### The same thing in words

1. The user types an email and password into the sign-in page.
2. The **browser** hands those to Firebase directly. Our server never sees the password
   — that is the point of using Firebase Auth rather than checking passwords ourselves.
3. Firebase hands back an **ID token**: a short-lived proof of "this really is that
   user". It lasts about an hour.
4. The browser immediately posts that token to our own `/api/auth/session`.
5. Our server asks Firebase "is this token genuine?" (`verifyIdToken`), and if so asks
   Firebase for a **session cookie** — a longer-lived credential we control.
6. That cookie is set as `httpOnly`, meaning JavaScript in the page cannot read it.
   Only the browser and our server can. The ID token is then thrown away.
7. From then on, every page load sends the cookie automatically, and the server
   re-verifies it before answering.

The ID token is never stored. There is no `localStorage` copy of the session — an
earlier version had one, it drifted out of sync with the cookie, and the result was an
infinite redirect loop: the page thought the user was signed out and redirected to
sign-in, while the proxy read the cookie, thought they were signed in, and redirected
back. Keeping exactly one source of truth is what fixed it.

#### Why there are two cookies

```
  smartan_session   httpOnly ✓   THE CREDENTIAL
                                 Verified by Firebase on every request.
                                 Cannot be read or faked from the browser.

  user_role         httpOnly ✗   A HINT, NOTHING MORE
                                 Says "doctor" or "physio" in plain text.
                                 Anyone can edit it in devtools.
```

The second one exists purely for speed. When someone opens `/dashboard`, the proxy
needs to know where to send them. Verifying the session cookie properly means a round
trip to Firebase — slow, on every navigation. So the proxy peeks at `user_role`
instead and redirects immediately.

The obvious objection: *can't a patient just edit that cookie to say "doctor"?* Yes —
and it gains them nothing. It only changes which URL they are sent to. The moment the
doctor page actually loads, `requireRole('doctor')` verifies the real session cookie
server-side and bounces them straight back out.

So the rule is: **`user_role` decides where you are pointed, never what you are allowed
to see.**

### 2. Cloud Firestore — the data

Accessed **only from the server** through the Admin SDK. Client components never talk
to Firestore directly; they call server actions.

`src/lib/firebase/admin.ts` initialises the Admin SDK **lazily**, behind a `Proxy`:

```ts
export const adminAuth: Auth = lazy(realAuth);
export const adminDb: Firestore = lazy(realDb);
```

This matters. Initialising at module scope meant that a missing or malformed env var
threw while the module was being imported, which Next.js turns into an opaque HTML 500
with no usable message. Deferring it to first use turns the same mistake into a clear
`AdminConfigError` naming the variable.

### 3. Firebase Storage — files

| Prefix | Contents |
|---|---|
| `rehab_workouts/` | Exercise illustrations (`.webp`, 1200px wide) |
| `gym_sessions/{uid}/{timestamp}/videos/` | Recorded session video |
| `gym_sessions/{uid}/{timestamp}/output/` | `.anim.bin.br` motion data for replay |
| `user_faces/{uid}/` | Patient profile photo |

Images are served through **download-token URLs**
(`?alt=media&token=…`) rather than by making the bucket public.

> **Overwriting an object mints a new token, which invalidates the old URL.** Anything
> holding that URL must be updated in the same pass. `scripts/storage.mjs` does this —
> use it instead of the Firebase Console:
>
> ```bash
> node scripts/storage.mjs list
> node scripts/storage.mjs replace <file> <path> --commit
> node scripts/storage.mjs assign  <file> <doc-id> <path> --commit
> ```
>
> Every write is a dry run until `--commit`, and previous bytes are backed up to
> `.storage-backup/`.

---

## Firestore data model

| Collection | Key | Purpose |
|---|---|---|
| `users` | Auth uid | **Patients.** Shared with the mobile app — it owns this shape |
| `doctors` | Auth uid | Doctor role record |
| `physios` | Auth uid | Physiotherapist role record |
| `physio_invitations` | auto id | Pending/accepted/revoked physio invitations |
| `rehab_workouts` | **exercise id** | The exercise catalogue (doctor-authored) |
| `rehab_programs` | `{patientId}_{date}` | One patient's exercises for one day |
| `program_templates` | auto id | Reusable named sets of exercises |
| `gym_sessions` | auto id | Completed patient sessions |

### How the collections fit together

```
                        ┌───────────────────┐
                        │  doctors/{uid}    │  a doctor
                        └─────────┬─────────┘
                    owns the      │      invites
                    catalogue     │      physios
            ┌─────────────────────┴─────────────────────┐
            ▼                                           ▼
  ┌───────────────────┐                     ┌───────────────────────┐
  │ rehab_workouts/   │                     │ physio_invitations/   │
  │   {exerciseId}    │                     │   {id}                │
  │                   │                     │  pending → accepted   │
  │ name, muscle,     │                     └───────────┬───────────┘
  │ position, image   │                      on accept, │ creates
  └─────────┬─────────┘                                 ▼
            │                               ┌───────────────────────┐
     referenced by id                       │   physios/{uid}       │
            │                               └───────────┬───────────┘
            ▼                                           │ plans for
  ┌───────────────────────┐                             │
  │ program_templates/{id}│                             ▼
  │  exercise_ids[] only  │             ┌──────────────────────────────┐
  │  (a blueprint — reads │────────────▶│ rehab_programs/              │
  │   the live catalogue) │  applied to │   {patientId}_{YYYY-MM-DD}   │
  └───────────────────────┘   a day     │                              │
                                        │  exercises[] = FULL COPIES   │
  ┌───────────────────────┐             │  (a record — frozen in time) │
  │   users/{uid}         │◀────────────└──────────────────────────────┘
  │   the patient         │   one doc per patient, per day
  │   physio_uid ─────────┼──▶ points back at physios/{uid}
  └───────────────────────┘     THIS is the caseload boundary
```

Read that middle column twice — `program_templates` and `rehab_programs` both hold
exercises, but in opposite ways, and that is the single most important idea in the
data model. The next section explains why.

### `rehab_workouts` — the catalogue

The **document id *is* the exercise id**, so `programs` can fetch by id with no query.

```
exercise_id, exercise_name, muscle_position, position, exercise_img, reps
```

`position` is one of `standing` | `sitting` | `lying` (`src/lib/rehab/positions.ts`).

### `rehab_programs` — what a patient was actually given

```
patient_id, program_date, physio_id, status, updated_at,
exercise_ids[],
exercises[] = { instanceId, exerciseId, name, muscle, position, sets, reps, notes, image }
```

**`exercises[]` is a snapshot, not a reference.** It stores a *copy* of each exercise's
name and image. This is deliberate: a program is a clinical record of what a patient was
told to do, and renaming or re-illustrating a catalogue entry afterwards must not
rewrite history.

`program_templates` is the exact opposite — it stores only `exercise_ids[]` and resolves
names and images at read time, because a template is a blueprint and *should* track the
current catalogue.

#### Why, told as a story

Suppose on Monday a doctor creates an exercise called **"Straight Leg Raise"** with a
photo of someone on a plinth. A physiotherapist prescribes it to a patient for Monday,
and also adds it to a template called "Knee — Week 1".

On Friday the doctor realises the name was wrong. It was never a straight leg raise;
it was a **single** leg raise, and they upload a better photo too.

Now ask what *should* happen to each of the two places that exercise appears:

```
                       Monday's program            The template
                       (what the patient           ("Knee — Week 1")
                        was actually told)

Before the edit    →   "Straight Leg Raise"        "Straight Leg Raise"
                        old photo                   old photo

After the edit     →   "Straight Leg Raise"        "Single Leg Raise"
                        old photo                   new photo
                        ↑                            ↑
                        UNCHANGED                    UPDATED
                        This is a record of          This is a plan for
                        what happened. Monday        future patients. It
                        cannot be rewritten          should use today's
                        five days later.             best information.
```

That is the whole reason for the split:

| | `rehab_programs` | `program_templates` |
|---|---|---|
| Stores | full copies of each exercise | only `exercise_ids[]` |
| Answers | "what was this patient told to do on 14 Sep?" | "what should I give the next knee patient?" |
| When the catalogue changes | **nothing changes** | **updates automatically** |
| Analogy | a printed prescription already handed over | a recipe you keep improving |

A practical consequence: if you delete an exercise from `rehab_workouts`, every
template quietly drops it (the id no longer resolves), but every past program still
shows it exactly as it was given. That is intended, not a bug.

**One exercise appears at most once per day.** The planner refuses a duplicate and
points at the existing row; `snapshot()` collapses any that still arrive, keeping the
first occurrence.

In plain terms: a physiotherapist does not prescribe "Calf Raise" twice on the same
Tuesday. If they want more work, they raise the sets or the reps on the entry that is
already there. So dragging an exercise onto a day that already has it is treated as a
slip — the app says so, flashes the row you already have, and changes nothing:

```
Tuesday already contains:  Calf Raise · 3 × 10

You drag "Calf Raise" onto Tuesday again
        │
        ▼
   ┌─────────────────────────────────────────────────────────┐
   │ "Calf Raise is already in 2026-09-16.                   │
   │  Change its sets and reps there instead."               │
   └─────────────────────────────────────────────────────────┘
        │
        ▼
   the existing row flashes amber for 2.5s — nothing is added
```

The same rule is applied in four places, because there are four ways to add to a day:
dragging from the catalogue, dragging a whole template, dragging a row from another
day, and the Add button. Applying a template tops up only the exercises the day is
missing and reports how many it skipped.

### `users` — patients

Owned by the mobile app, so the field names are its conventions, not ours. The pieces
this dashboard relies on:

```
name, email, physio_uid, joinRequests/{doctorId}.status
```

`status` uses numeric codes (`src/lib/patients/registry.ts`):

| Value | Meaning |
|---|---|
| `0` | approved / joined |
| `2` | pending |
| `-1` | rejected |

`physio_uid` is the assignment link. A physiotherapist sees exactly the patients whose
`physio_uid` is their own uid — that field *is* the security boundary for the caseload.

---

## Authentication and roles

**A role is collection membership.** There are no Firebase custom claims.

```
/doctors/{uid} exists  →  role is doctor
/physios/{uid} exists  →  role is physio
otherwise              →  role is patient
```

`resolveRole()` in `src/lib/auth/session.ts` reads both documents in parallel; doctor
wins if somehow both exist.

#### Why not Firebase custom claims?

Firebase can attach a `role` field directly to an account ("custom claims"). The usual
approach. We deliberately do not use it.

With claims, granting someone the physio role is **two** operations: create their
`/physios/{uid}` record *and* set the claim. Those can disagree — a claim set but no
record, or a record with no claim — and worse, a changed claim only takes effect after
the user's token refreshes, which can be up to an hour. You end up debugging "why does
this person still see the old dashboard?"

Here there is only one operation:

```
   create /physios/{uid}   ────▶   they ARE a physiotherapist
   delete /physios/{uid}   ────▶   they are not, immediately
```

The document *is* the role. Nothing to keep in sync, nothing to forget, and revocation
takes effect on the very next request. The cost is one extra Firestore read per
request, which `resolveRole()` keeps cheap by reading `/doctors/{uid}` and
`/physios/{uid}` in parallel.

### Two layers of access control

| Layer | File | Trust |
|---|---|---|
| Routing | `src/proxy.ts` | Optimistic. Reads the forgeable `user_role` cookie to avoid a round trip |
| Authorisation | `requireRole()` in `src/lib/data/scope.ts` | Real. Re-verifies the session cookie server-side |

**Every server action calls `requireRole()` itself.** A server action is reachable on
its own URL regardless of which page rendered the button, so guarding the page is not
enough.

> `src/proxy.ts` is what other Next.js versions call `middleware.ts`. This version
> renamed it.

---

## Folder structure

```
.
├── src/
│   ├── app/
│   │   ├── (auth)/                     Route group — branded split-screen auth shell
│   │   │   ├── sign-in/physio/         Sign-in (physiotherapists and doctors)
│   │   │   └── invite/[token]/         PUBLIC — physio accepts an invitation
│   │   ├── api/auth/session/           POST = create session, DELETE = sign out
│   │   ├── dashboard/
│   │   │   ├── layout.tsx              Verifies the session once for all dashboards
│   │   │   ├── doctor/                 Doctor-only routes
│   │   │   │   ├── patients/           Patient CRUD + invitations
│   │   │   │   ├── physiotherapists/   Physio roster + invitations
│   │   │   │   ├── rehab-workouts/     Exercise catalogue (create/edit/delete)
│   │   │   │   └── templates/          Program templates
│   │   │   └── physio/
│   │   │       ├── rehab-program/      The week planner
│   │   │       ├── patients/           Assigned caseload only
│   │   │       └── ...
│   │   └── layout.tsx
│   │
│   ├── components/dashboard/
│   │   ├── DashboardChrome.tsx         Sidebar, header, notifications, user block
│   │   ├── views/                      One file per screen, all client components
│   │   │   ├── overview.tsx            Dashboard home + hero banner
│   │   │   ├── rehabProgram.tsx        The week planner (drag & drop)
│   │   │   ├── programTemplates.tsx    Template builder
│   │   │   ├── workouts.tsx            Exercise catalogue
│   │   │   ├── patients.tsx / people.tsx
│   │   │   └── ...
│   │   └── widgets.tsx, ui.tsx         Shared Panel / buttons / colour tokens
│   │
│   ├── lib/                            All server-side logic. `server-only` guarded
│   │   ├── firebase/admin.ts           Lazy Admin SDK  ← read this first
│   │   ├── firebase/client.ts          Browser SDK
│   │   ├── auth/session.ts             Session cookies, resolveRole
│   │   ├── auth/clientSession.ts       signIn/signOut from the browser
│   │   ├── data/scope.ts               requireRole, getScope
│   │   ├── rehab/workouts.ts           Catalogue CRUD
│   │   ├── rehab/programs.ts           Day assignment + week reads
│   │   ├── rehab/templates.ts          Templates
│   │   ├── patients/registry.ts        Patients from /users
│   │   ├── physios/invitations.ts      SendGrid invitation flow
│   │   ├── email/sendgrid.ts           SendGrid v3 over fetch
│   │   └── anim/                       .anim parsing, kinematics, rep segmentation
│   │
│   ├── config/
│   │   ├── rbac.ts                     ROLES, dashboard paths
│   │   └── sidebarConfig.ts            Nav per role
│   ├── proxy.ts                        Route protection (was middleware.ts)
│   └── types/
│
├── scripts/                            Node maintenance scripts (see below)
├── public/images/                      Branding, hero banners, exercise stills
├── docs/                               Access control, database notes, walkthrough
└── mobile/                             Patient app (separate)
```

Server actions live next to the route that uses them, e.g.
`src/app/dashboard/doctor/physiotherapists/actions.ts`.

---

## Feature walkthrough

### Doctor

- **Patients** — full CRUD plus invite, resend and revoke. Patients join by entering
  the doctor's `docID` as a join code; requests land as `status: 2` and the doctor
  approves from the notification bell.
- **Physiotherapists** — roster, edit, remove (which unassigns their patients), and the
  invitation flow below.
- **Rehab Exercises** — the catalogue. The image field takes a URL; upload the file
  first with `scripts/storage.mjs`.
- **Program Templates** — reusable sets grouped beginner / intermediate / advanced.

### Physiotherapist

- **Rehab Program** — the week planner. Pick a patient, see Mon–Sun, drag exercises or
  whole templates onto a day, set sets and reps per row, reorder, copy a day, clear a
  day. Days save individually or all at once.
- **My Patients** — only those whose `physio_uid` matches.

### Physiotherapist invitation flow

Modelled on the org-admin service. **No account is created until the invitee accepts**,
so a mistyped address costs an expired invitation rather than an orphaned account that
already holds the physio role.

```
Doctor clicks Invite
  └─ physio_invitations/{id}   status: pending, 32-byte token, expires in 24h
     └─ SendGrid  →  {APP_URL}/invite/<token>?type=physio

Physio opens the link
  ├─ verified server-side before the page renders
  ├─ sets a password (or just confirms their name if the email already has an account)
  └─ accept →  creates the Auth user
               creates /physios/{uid}          ← this is what grants the role
               marks the invitation accepted, blanks the token
               signs them in and lands on /dashboard/physio
```

Resending mints a **new** token, so the old link stops working. Revoking is a status
change, never a delete, so the record of who was invited survives.

---

## Scripts

```bash
npm run dev            # dev server
npm run build          # production build
npm run lint

npm run set-role       # grant doctor/physio to an existing account
npm run roles          # list who holds which role
npm run link-doctor    # link a patient to a doctor
npm run build:hero     # regenerate the dashboard hero banners
```

Storage and catalogue maintenance (all writes need `--commit`):

```bash
node scripts/storage.mjs list
node scripts/storage.mjs replace <file> <storage-path> --commit   # same path, fixes all refs
node scripts/storage.mjs assign  <file> <doc-id> <path> --commit  # new path for one exercise
node scripts/storage.mjs rename  <doc-id> "<new name>" --commit
node scripts/storage.mjs restore <storage-path> --commit
node scripts/storage.mjs pull    <storage-path> <local-file>
```

---

## Deploying to Vercel

1. **Every environment variable above must be added in Vercel** → Settings →
   Environment Variables. `.env` is local only and is not deployed.
2. Set `APP_URL` to the real deployment URL.
3. `FIREBASE_PRIVATE_KEY` must be a single line with `\n` escapes.

### Keep `firebase-admin` on v13

`firebase-admin@14` pulls `jwks-rsa@4 → jose@6`, which is **ESM-only**. On Vercel's
Node runtime this throws at request time:

```
ERR_REQUIRE_ESM: require() of ES Module .../jose/dist/webapi/index.js
from .../jwks-rsa/src/utils.js not supported
```

The symptom is a 500 from `/api/auth/session` and "Unable to start your session" in the
UI. `firebase-admin@13` uses `jose@4` (CommonJS) and works. The pin is intentional.

A useful signal when debugging this class of failure: if a `GET` to an endpoint that
only implements `POST` returns **500 instead of 405**, the module failed to load — the
problem is import-time, not in your handler.

---

## Conventions and gotchas

### This is not the Next.js you know

Next.js 16 has breaking changes. Read `node_modules/next/dist/docs/` before assuming an
API. In particular:

- `middleware.ts` is now **`proxy.ts`**
- `cookies()`, `headers()` and route `params` are **async** — `await` them
- `export const dynamic` is gone; use `connection()` or read a cookie

### Server / client boundary

- Anything importing `@/lib/firebase/admin` is server-only and must stay out of client
  components. `server-only` enforces it at build time.
- Do not import a *value* from a `server-only` module into a client component. A shared
  constant needs its own import-free file — `src/lib/rehab/positions.ts` exists for
  exactly this reason.
- Firestore `Timestamp` objects cannot cross to a client component. Convert to ISO
  strings in the data layer.

### Don't run `next build` while `next dev` is running

They share `.next/`, so the production build overwrites what the dev server is serving.
The symptom is a blank page with "Style sheet could not be loaded" and pending chunk
requests. Restart the dev server, or `rm -rf .next` first.

### Perceived performance

A page that `await`s Firestore renders nothing until the query returns — roughly 300 ms
per round trip, and invite verification does two sequentially. Add a `loading.tsx` so
Next can stream a skeleton immediately; see
`src/app/(auth)/invite/[token]/loading.tsx`.

If the whole app feels slow in production, check that the **Vercel function region and
the Firestore region are on the same continent**. That is a setting, not a code problem,
and it is the difference between ~60 ms and ~600 ms per page.

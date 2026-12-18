# Physio practice code — patient onboarding moves from doctor to physio

Date: 2026-09-23

## Goal

A patient today joins a **doctor** by typing that doctor's `docID` into the
mobile app; the doctor accepts or declines. Move that whole flow to the
**physiotherapist**, and give every physio a code of their own that they can
hand out:

1. Every physio has a code — `SMA-REHAB-001` — issued once and stable.
2. The code sits in a box on `/dashboard/physio`, with **Copy** and **Show QR**.
3. Scanning the QR opens a public landing page that hands the code to the app.
4. The physio approves or declines the patients who arrive that way.
5. The doctor's patient-approval screens are deleted.

## Decisions taken in brainstorming

- **Version 1 dashboard.** This lands in `/dashboard/physio`, where sign-in
  actually delivers a physio (`getDashboardPath`). The version 2 workspace app
  (`/w/[workspaceId]`) has its own join-code system; it is **not** touched, and
  its existing `K7Q2MX`-style codes must keep working.
- **QR points at a landing page**, not at a bare code and not at a web
  onboarding form. There is no patient-facing web app in this repo and building
  patient auth is out of scope.
- **`SMA-REHAB-001` is the real code**, not a display alias — it is the
  `join_codes` document id and what the patient types.
- **The doctor keeps physio assignment.** Only approval goes away.
- **Existing physios are assigned codes too**, by a backfill script.

## Constraints

- `users/{uid}` is written by the mobile app. The dashboard reads it and adds
  only the fields it owns. That rule does not change here.
- `join_codes` / `join_requests` are **shared with the app** and governed by
  `docs/MOBILE_CONTRACT.md`. Changing the code format is a contract change the
  app team must ship; this spec includes the doc update and a rollout path that
  does not break in the meantime.
- One new npm dependency: `qrcode-generator` (2.0.4, MIT, zero dependencies).
  The repo otherwise hand-rolls SVG, but a QR encoder is not worth hand-rolling.

## Data model

### `src/shared/physioCode.ts` — pure, no Firestore

- `formatPhysioCode(n: number): string` → `SMA-REHAB-001`. Zero-padded to 3;
  above 999 it simply grows (`SMA-REHAB-1000`).
- `normalisePhysioCode(input)` → uppercase, strip spaces and hyphens, so
  `sma rehab 001` and `SMAREHAB001` both resolve.
- `isPhysioCode(input)` → matches `SMAREHAB<digits>` after normalising.

Kept separate from `src/shared/joinCode.ts`, which keeps describing the v2
6-character format. `isValidJoinCode` / `normaliseJoinCode` there are currently
**unused inside this repo** — they exist as the written contract the app
implements — so widening them to accept either shape is a documentation change,
not a behavioural one. Resolution by document id means both generations work
without any validator on our side.

### `join_codes/{CODE}` — existing collection, unchanged shape

```
physio_uid, workspace_id, physio_name, practice_name, active, created_at
```

`workspace_id` is `''` for a v1 physio with no workspace. This is safe against
the existing `validJoinCode` rule in `firestore.rules`, which compares the
code's `workspace_id` to the request's — `'' == ''` holds. No rules change is
needed: `join_codes` already allows `get` for any signed-in user, and the
landing page reads it through the Admin SDK server-side, which rules do not
gate.

### `counters/physio_join_code`

`{ next: number }`. Bumped in a transaction; the sequence is global, not
per-clinic, so `SMA-REHAB-001` is unique across the product.

### `physios/{uid}.join_code`

The issued code, denormalised onto the physio record so the dashboard reads it
in one `get` rather than querying `join_codes` by `physio_uid`.

## Modules

### `src/lib/patients/physioCodes.ts`

- `issuePhysioCode(physio): Promise<string>` — transaction: read
  `physios/{uid}`; if it already has `join_code`, return it unchanged
  (**idempotent** — a double-click or a retried render cannot mint a second
  code). Otherwise bump the counter, create `join_codes/{CODE}` and write
  `physios/{uid}.join_code` in the same transaction, so a failure cannot leave
  a physio pointing at a code document that does not exist.
- `getOrIssuePhysioCode(uid)` — what the dashboard calls.

### `src/lib/patients/physioOnboarding.ts`

The v1-native counterpart to the v2 `joinRequests.ts`, keyed on `physio_uid`
rather than `workspace_id` so it works for physios with no workspace.

- `listPhysioJoinRequests(physioUid)` — `join_requests` where
  `physio_uid == uid` and `status == 2`, newest first. Needs a new composite
  index on `(physio_uid ASC, status ASC, created_at DESC)` in
  `firestore.indexes.json`, alongside the `workspace_id` one the v2 query uses.
- `approvePhysioJoinRequest(physioUid, patientUid)` — batch: set
  `users/{patientUid}.physio_uid = physioUid` (which is exactly what
  `listPhysioPatients` already reads, so the patient appears on the caseload
  immediately) and set the request to status 0.
- `rejectPhysioJoinRequest(physioUid, patientUid)` — request to status -1. Not
  final: the contract lets the app re-request by setting status back to 2.

Both re-read the request and verify `physio_uid` matches the caller before
writing, so one physio cannot decide another's request. A missing request and a
request belonging to someone else return the **same** message, so ids cannot be
probed for existence — the convention already used in `registry.ts`.

### `src/lib/qr/svg.ts`

Wraps `qrcode-generator`: `qrSvg(text): string` → a self-contained `<svg>` with
`viewBox`, no fixed pixel size, error-correction level M. Rendered on the
server and passed down as a string; the client only toggles visibility.

## UI

### `PracticeCodeCard` + `WaitingToJoinCard`

A full-width two-column row on `/dashboard/physio`, **between the hero banner
and the stat tiles**:

```
╔═════════════════════════════════════════════╗
║  Good afternoon, Ganesh        [hero image] ║
╚═════════════════════════════════════════════╝
┌─────────────────────┐┌──────────────────────┐
│ YOUR PRACTICE CODE  ││ WAITING TO JOIN  (2) │
│   [Copy] [Show QR]  ││                      │
│                     ││  (A) Arun    ✓   ✕   │
│  SMA-REHAB-001      ││  (J) Jebin   ✓   ✕   │
│                     ││                      │
│  Patients enter     ││                      │
│  this in the app    ││                      │
└─────────────────────┘└──────────────────────┘
┌────┐┌────┐┌────┐┌────┐┌────┐┌────┐
│ My ││Comp││Upco││Adhr││Pend││Actv│
└────┘└────┘└────┘└────┘└────┘└────┘
```

Both cards use the existing dashboard language — `rounded-2xl border
border-gray-100 shadow-sm`, emerald accents — so they read as part of
`overview.tsx` rather than bolted on. Stacks to one column below `lg`.

- **Copy** writes to the clipboard and flips to "Copied" for 2s. Falls back to
  selecting the text when `navigator.clipboard` is unavailable (http origins).
- **Show QR** opens a modal: the QR, the code beneath it, the landing URL, and
  **Download PNG** (canvas-rendered from the SVG) so it can be printed for a
  clinic wall. Closes on backdrop click and on Escape.
- **Waiting to join** shows name, when they asked, and Accept / Decline running
  the server actions. Empty state is a quiet line, not an empty box.

### Deleted from the doctor

| File | Change |
|---|---|
| `app/dashboard/doctor/patients/page.tsx` | drop `listJoinRequests`, `requests`, `approve`/`reject` |
| `app/dashboard/doctor/patients/actions.ts` | delete `approveRequestAction`, `rejectRequestAction`; keep `assignPatientAction` |
| `app/dashboard/layout.tsx` | drop the requests query and `decideRequest` |
| `app/dashboard/request-actions.ts` | delete |
| `components/dashboard/NotificationBell.tsx` | delete |
| `components/dashboard/DashboardChrome.tsx` | drop the bell and its props |
| `lib/patients/registry.ts` | delete `listJoinRequests`, `approveRequest`, `rejectRequest`, `setRequestStatus`, `JOIN_STATUS` if unused |
| `components/dashboard/views/patients.tsx` | drop the requests panel; update "doctor ID" copy |
| `components/dashboard/views/overview.tsx` | update "doctor ID" empty-state copy |

`PatientsView`'s `requests` and `manage.approve` / `manage.reject` props go
with them; `manage.assign` stays.

## The landing page

`/join/[code]`, added to `PUBLIC_ROUTES` in `src/proxy.ts`.

- Resolves the code through `join_codes` (both formats), showing the physio and
  practice name so the patient can confirm they have the right person — the
  same confirmation step the mobile contract asks the app for.
- **Open in the Smartan app** deep-links with the code prefilled, with App
  Store and Play links beneath as the fallback.
- An unknown or retired code renders "This code isn't active — ask your
  physiotherapist for their current one", not a 404. A 404 would read as "the
  page is broken" when the real answer is "the code was rotated".

**Open item.** The app's URL scheme and the two store URLs are not knowable
from this repo. They go in `src/config/mobileApp.ts` as documented
placeholders, overridable by `NEXT_PUBLIC_APP_SCHEME`,
`NEXT_PUBLIC_IOS_APP_URL` and `NEXT_PUBLIC_ANDROID_APP_URL`. The page ships
working apart from those three strings; the mobile team supplies them.

## Backfill

`scripts/backfill-physio-codes.mjs`, in the style of the existing scripts:
reads every `physios` document, issues a code for each one that has none, and
prints a table of `uid → code`. Idempotent, so re-running is safe.

`/dashboard/physio` also calls `getOrIssuePhysioCode` on render, so a physio
created after the backfill still sees a code rather than an empty box. This is
a write during a server render — accepted deliberately, because the
alternative is a "Generate my code" button on a screen where the code is
supposed to already exist. It is a single guarded read in the normal case.

## Rollout and the mobile contract

`docs/MOBILE_CONTRACT.md` gains a section: codes are now
`SMA-REHAB-<n>`, the alphabet restriction no longer applies to them, input
should be uppercased with spaces and hyphens stripped, and **the app must keep
accepting the old 6-character codes** because v2 workspaces still hold them.
**Until the app ships that change, the new codes do not work in the app by
any route** — the deep link hands the app a code its current validation
rejects, exactly as typing it would. The dashboard box, the QR and the landing
page are all shippable now, but a patient cannot complete onboarding with a
`SMA-REHAB-` code until the app accepts the format. Flagged rather than worked
around; if that blocks the release, the alternative is the branded-prefix
option (`SMA-REHAB-K7Q2MX`) rejected during brainstorming, which has the same
problem, or keeping v2's 6-character codes, which does not.

## Testing

The repo has no test runner. This adds `node --test` (built in, no dependency)
for the pure module, wired to `npm test`:

- `src/shared/physioCode.test.ts` — formatting at 1 / 99 / 999 / 1000,
  normalising spaced and unhyphenated input, rejecting the v2 format and junk.

Everything else is verified with `npx tsc --noEmit`, `npx eslint`, `npx next
build`, and a manual walkthrough. `scripts/simulate-join.mjs` already stands in
for the mobile app — it creates a patient account and a join request against a
code — so the approval half can be exercised end to end without the app:

    node scripts/simulate-join.mjs SMA-REHAB-001 "Test Patient" --commit

Checked by hand: the physio dashboard shows a code, Copy copies, the QR opens
and downloads, the simulated patient appears in Waiting to Join and moves onto
the caseload when accepted, the doctor's screens no longer offer approval, and
`/join/SMA-REHAB-001` resolves while a junk code shows the inactive message.

# Mobile app contract

For the mobile app team. This describes what the app reads and writes after Smartan Rehab
version 2, the four changes the app needs, and what we need to know from you.

**Summary:** patients now join a **physiotherapist** with a practice code instead of a
doctor's id. The physio approves them. Nothing else in the app has to change.

---

## What changes for patients

| | Before | After |
|---|---|---|
| Code entered | Doctor's `docID` | Physio's practice code, e.g. `SMA-REHAB-001` (see **Code formats - action needed**) |
| Approved by | Doctor | Physiotherapist |
| Clinician shown in the app | Doctor | Physiotherapist and practice name |

---

## Collections the app uses

| Collection | App access | Change |
|---|---|---|
| `users/{uid}` | Read and write, as today | **The join request lives here**, in the `physios` array, exactly as the app already writes it. The dashboard rewrites only the one entry whose `physio_uid` is the deciding physiotherapist, plus `physio_uids` and `updated_at`. Approving does not write `physio_uid`: the approved entry is the membership. Nothing else on this document is touched by the dashboard |
| `gym_sessions/{id}` | Write, as today | None |
| Storage `gym_sessions/…`, `user_faces/…` | Write, as today | None |
| `rehab_programs/{uid}_{date}` | Read, as today | Gains a `workspace_id` field. Ignore it |
| `join_codes/{CODE}` | **Get by id** | New |

---

## The four changes

### 1. Look up the code

```ts
const id = canonicalise(input);   // defined under "Code formats - action needed"
if (!id) {
  // show: "That doesn't look like a code. Check it and try again."
  return;
}

const snap = await getDoc(doc(db, 'join_codes', id));
if (!snap.exists() || snap.data().active !== true) {
  // show: "This code isn't active. Ask your physiotherapist for their current code."
}
```

There are now **two** code formats, so do not reject characters as the patient types:
`SMA-REHAB-001` contains `0`, `1` and hyphens, all of which the old alphabet excludes.
Canonicalise what they typed into a document id instead — see **Code formats - action
needed** below. Listing `join_codes` is denied; always fetch by id.

### 2. Confirm with the patient

Show `physio_name` and `practice_name` from the code document, and ask the patient to
confirm before sending a request.

### 3. Send the request

**This is what the app already does** - no change needed here, it is recorded so
both sides agree. The request is an entry in the `physios` array on the
patient's own `users` document, mirroring `doctors`:

```ts
{
  physios: [
    { physio_uid, join_code: 'SMA-REHAB-001', status: 2, requested_at },
    ...
  ],
  physio_uids: [physio_uid, ...],   // flat companion, see below
  physio_uid: '...'                 // legacy only - patients assigned before practice codes
}
```

**`physio_uids` is load-bearing.** Firestore cannot query inside an array of
maps, so the dashboard finds waiting patients with
`where('physio_uids', 'array-contains', physioUid)` and filters on status in
memory. **Keep adding the physio's uid to `physio_uids` whenever you append to
`physios`.** If that is ever missed, the patient's request becomes invisible to
their physiotherapist and they will wait forever with no error anywhere.

**Merge, never overwrite.** This document holds the patient's whole profile.

To ask again after a rejection, set that entry's `status` back to `2` with a
fresh `requested_at`, and a new `join_code` if the physiotherapist has since
issued one.

### 4. Show the result

Read the entry in `physios` whose `physio_uid` is the physiotherapist they
asked, and show its `status`:

| `status` | Show |
|---|---|
| `2` | Waiting for your physiotherapist to approve |
| `0` | Joined, and show the physio and practice as the patient's clinician |
| `-1` | Not approved, with an option to ask again or enter a different code |
| no entry | They have no physiotherapist yet - offer the code entry screen |

One case to be careful with: patients assigned before practice codes existed
have a `physio_uid` and **no `physios` entry at all**. They are joined. Treat a
missing entry on a patient who already has a `physio_uid` as joined, not as
"never asked".

---

## Code formats — action needed

There are two live code formats, and **the app must accept both**:

| Format | Example | Where it comes from |
|---|---|---|
| Practice code | `SMA-REHAB-001` | every physiotherapist, from their dashboard |
| Workspace code | `K7Q2MX` | practices created through workspace sign-up |

The old rule — 6 characters from `23456789ABCDEFGHJKLMNPQRSTUVWXYZ` — **no longer
describes every code**. `SMA-REHAB-001` contains `0`, `1` and hyphens, and is longer
than 6 characters, so an app that validates against that alphabet will reject a
perfectly good code as the patient types it.

What the app should do instead:

1. Uppercase the input and strip spaces and hyphens.
2. If the result matches `SMAREHAB<digits>`, take the digits, **drop any leading
   zeros**, then pad with leading zeros back up to a minimum of three, and build
   the id as `SMA-REHAB-` plus that. So `SMA-REHAB-1`, `SMA-REHAB-01`,
   `SMA-REHAB-001` and `SMA-REHAB-0001` all resolve to the same id,
   `SMA-REHAB-001`, while `SMA-REHAB-1000` stays `SMA-REHAB-1000`. A bare number
   with no `SMA-REHAB` prefix is not a code, and falls through to step 4.
3. Otherwise, if the result is 6 characters from `23456789ABCDEFGHJKLMNPQRSTUVWXYZ`,
   use it as the id unchanged, as today.
4. Otherwise, reject it.

In code:

```ts
function canonicalise(input: string): string | null {
  const bare = input.trim().toUpperCase().replace(/[\s-]/g, '');

  const practice = /^SMAREHAB(\d{1,9})$/.exec(bare);
  if (practice) {
    // Number() drops leading zeros from the captured digits, so SMA-REHAB-1,
    // SMA-REHAB-01, SMA-REHAB-001 and SMA-REHAB-0001 all yield the same id.
    return `SMA-REHAB-${String(Number(practice[1])).padStart(3, '0')}`;
  }

  if (/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/.test(bare)) return bare;

  return null;
}
```

Until this ships, a patient cannot join using a `SMA-REHAB-` code by typing it **or**
by scanning the QR — the QR deep-links the app with the same code the app would
reject. The dashboard, the QR and the `/join` landing page are already live.

---

## Rules that apply to the app

```
join_codes/{code}
  get      signed in
  list     denied
```

**The join request is governed by your `users/{uid}` rules, not ours.** Because it lives on
the patient's own document, the write is an ordinary profile update from the rules' point
of view. Whatever currently lets a patient write their own `users` document already lets
them write the `physios` array - including setting an entry's `status` to `0` and
approving themselves.

Worth deciding whether that matters to you. A rule can allow appending a pending entry
while refusing any status other than `2` from the client. We cannot write it for you: the
`users` rules are yours, they are not in our repository, and a rules deploy replaces every
rule in the project.

The full rules file is shared between both teams. **Any change to rules for `users`,
`gym_sessions` or `rehab_programs` is agreed between the teams before deploy**, because a
deploy replaces every rule in the project.

---

## Rollout

**The legacy doctor-approval panel has been removed from the dashboard.** An earlier
draft of this document promised to keep it until you told us old app versions were out
of use. That is no longer what the code does, and we would rather say so than leave the
promise standing.

What follows from that:

- Until the app ships practice-code support, **there is no working admission path**. A
  patient who enters a doctor's `docID` in the current app still creates the old record,
  and no dashboard screen can approve it any more.
- So **the dashboard deploy has to be sequenced with the app release**, not shipped
  ahead of it.
- Any patient left pending on the old doctor-code flow when the dashboard deploys
  **cannot be admitted from any screen**. They will need to re-request with their
  physiotherapist's practice code once the app supports it.

**Question for you:** when can the app release ship, and how many patients are typically
pending on the doctor-code flow at any one time? Those two answers decide when we deploy
and whether we need a one-off script to clear the pending set.

---

## What we need from you

| # | Question | Why |
|---|---|---|
| 1 | **BLOCKING.** Does the app update `users` documents with a merge, or overwrite the whole document? | `users.physio_uid` is now the only record that a patient belongs to a physiotherapist, so a whole-document overwrite silently drops them off that physiotherapist's caseload. Also decides whether we can ever safely mirror other fields there |
| 2 | Does the app read `users.physio_uid`? | If so, we keep writing it as a copy |
| 3 | The exact fields on `gym_sessions`: patient uid field name, start time, time zone, exercise ids, reps per exercise | Missed-session detection and movement-quality alerts |
| 4 | Does the app read `rehab_workouts` directly? | We are moving the catalogue into each practice |
| 5 | Where is the patient's phone number stored, and in what format? | Matching SMS invitations. We use E.164 (`+919876543210`) |
| 6 | Can old versions be forced to update? | Ending the transition period |
| 7 | Could a future release ask for a pain score (0 to 10) after each session? | Pain alerts for doctors. We have a slot ready for it |

### Suggested for a later release

If you add a pain score, write it on the session document as `pain_score: number` (0 to
10) and optionally `pain_note: string`. The dashboard will turn a score of 7 or more into
a high-priority alert with no further changes on your side.

# Physio Practice Code Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every physiotherapist a `SMA-REHAB-001` code shown on their dashboard with Copy and Show QR, move patient approval from the doctor to the physio, and add a public `/join/[code]` landing page that scans reach.

**Architecture:** A pure formatting module (`src/shared/physioCode.ts`) is the only place the code's shape is defined. A Firestore module issues one code per physio from a global counter, in a single transaction, writing the existing shared `join_codes/{CODE}` document the mobile app already reads. The physio dashboard renders the code box and the waiting-patients panel as a slot injected between the hero and the stat tiles of the existing `OverviewView`. The doctor's approval code is deleted last, once the physio side works.

**Tech Stack:** Next.js 16.2.12 (App Router, server components + server actions), React 19, Firestore via `firebase-admin`, Tailwind 4, `qrcode-generator` 2.0.4 (new, MIT, zero dependencies), `node --test` with Node 24's native TypeScript stripping.

**Spec:** `docs/superpowers/specs/2026-09-23-physio-join-code-design.md` — read it before Task 1.

## Global Constraints

- **Do not touch the version 2 workspace app** (`src/app/w/**`, `src/lib/workspaces/**`, `src/lib/patients/joinRequests.ts`, `src/lib/patients/links.ts`). Its `K7Q2MX`-style codes must keep working.
- **`users/{uid}` is owned by the mobile app.** The only field this work writes there is `physio_uid` (plus `updated_at`), which `src/lib/patients/registry.ts` already writes.
- **`join_codes` and `join_requests` are shared with the app** under `docs/MOBILE_CONTRACT.md`. Field names and the numeric `status` values (2 pending, 0 approved, -1 rejected) are fixed — use `JOIN_STATUS` from `src/shared/status.ts`, never a literal.
- **Code format is exactly `SMA-REHAB-` + the number zero-padded to at least 3 digits**: `SMA-REHAB-001`, `SMA-REHAB-1000`. The document id in `join_codes` is the hyphenated form.
- **Every Firestore path goes in `src/shared/collections.ts`**, never a string literal at the call site.
- **One new npm dependency only:** `qrcode-generator`. No icon, chart or UI libraries — icons are inlined in `src/components/icons.tsx` in the existing 24×24 stroke style.
- **Firestore transactions must perform all reads before any write.**
- **A request that does not exist and a request belonging to another physio return the same error message**, so ids cannot be probed for existence (the convention in `registry.ts`).
- **Never `git add -A` or `git add .`** — stage the exact paths the task names. The working tree carries unrelated edits under `src/app/(auth)/` that must not be swept into a commit.
- **Commit after every task.** End commit messages with:
  `Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>`

## Review Focus

Input classes the spec implies but which no task's happy path exercises. Each has a test pinned to the task that owns the code.

1. **Two physios opening their dashboards at the same moment** — the counter must not hand both the same number, and a physio must never end up with two codes. (Task 3)
2. **A code typed lowercase, spaced, or unpadded** — `sma rehab 1` must resolve to `SMA-REHAB-001`, because people retype codes off paper. (Task 1)
3. **An unknown, retired or junk code at `/join`** — must render "this code isn't active", never a crash and never a 404 that reads as a broken site. (Task 8)
4. **`navigator.clipboard` unavailable** — on a plain-http origin the Copy button must degrade, not throw and leave the UI stuck. (Task 7)
5. **A join request whose `physio_uid` is not the caller** — approving it must be refused, or one physio could steal another's patient. (Task 5)

---

### Task 1: The code format module and the test harness

**Files:**
- Create: `src/shared/physioCode.ts`
- Create: `src/shared/physioCode.test.mts`
- Modify: `tsconfig.json` (add `allowImportingTsExtensions`)
- Modify: `package.json` (add the `test` script)

**Interfaces:**
- Consumes: nothing.
- Produces: `formatPhysioCode(n: number): string`, `normalisePhysioCode(input: string): string`, `canonicalPhysioCode(input: string): string | null`, `isPhysioCode(input: string): boolean`, `PHYSIO_CODE_PREFIX: string`.

Node 24 strips TypeScript natively, so tests need no dependency. The test file must be `.mts` (so Node treats it as ESM) and must import with an explicit `.ts` extension, which TypeScript only allows with `allowImportingTsExtensions`. `tsconfig.json` already includes `**/*.mts`.

- [ ] **Step 1: Enable `.ts` extension imports**

In `tsconfig.json`, add one line inside `compilerOptions`, after the `paths` block:

```json
    "paths": {
      "@/*": ["./src/*"]
    },
    "allowImportingTsExtensions": true
```

- [ ] **Step 2: Add the test script**

In `package.json`, add to `scripts`, after `"lint": "eslint",`:

```json
    "test": "node --test \"src/**/*.test.mts\"",
```

- [ ] **Step 3: Write the failing test**

Create `src/shared/physioCode.test.mts`:

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatPhysioCode,
  normalisePhysioCode,
  canonicalPhysioCode,
  isPhysioCode,
} from './physioCode.ts';

test('formats with at least three digits', () => {
  assert.equal(formatPhysioCode(1), 'SMA-REHAB-001');
  assert.equal(formatPhysioCode(42), 'SMA-REHAB-042');
  assert.equal(formatPhysioCode(999), 'SMA-REHAB-999');
  assert.equal(formatPhysioCode(1000), 'SMA-REHAB-1000');
});

test('normalising strips case, spaces and hyphens', () => {
  assert.equal(normalisePhysioCode('  sma-rehab-001 '), 'SMAREHAB001');
  assert.equal(normalisePhysioCode('sma rehab 001'), 'SMAREHAB001');
});

// Review Focus 2: people retype codes off paper.
test('canonicalises retyped codes back to the document id', () => {
  for (const input of [
    'SMA-REHAB-001',
    'sma-rehab-001',
    'sma rehab 001',
    'SMAREHAB001',
    'SMA-REHAB-1',
    'SMA-REHAB-0001',
  ]) {
    assert.equal(canonicalPhysioCode(input), 'SMA-REHAB-001', input);
  }
  assert.equal(canonicalPhysioCode('SMA-REHAB-1000'), 'SMA-REHAB-1000');
});

test('rejects anything that is not a physio code', () => {
  for (const input of ['', 'K7Q2MX', 'SMA-REHAB-', 'SMA-REHAB-ABC', 'REHAB-001']) {
    assert.equal(canonicalPhysioCode(input), null, input);
    assert.equal(isPhysioCode(input), false, input);
  }
  assert.equal(isPhysioCode('sma rehab 1'), true);
});
```

- [ ] **Step 4: Run the test to verify it fails**

Run: `npm test`
Expected: FAIL — `Cannot find module './physioCode.ts'`

- [ ] **Step 5: Write the implementation**

Create `src/shared/physioCode.ts`:

```ts
/**
 * Physiotherapist practice codes.
 *
 * A patient types this into the mobile app, or reaches it by scanning their
 * physiotherapist's QR. The document id in `join_codes` is the hyphenated
 * form - `SMA-REHAB-001` - so `canonicalPhysioCode` exists to turn whatever a
 * patient actually typed back into that id.
 *
 * Shared with the app team; see docs/MOBILE_CONTRACT.md. Version 2 workspace
 * codes (`K7Q2MX`) are a different shape and are handled by
 * `src/shared/joinCode.ts` - this module rejects them.
 */

export const PHYSIO_CODE_PREFIX = 'SMA-REHAB-';

/** Padded to three digits, then allowed to grow: 001 ... 999, 1000. */
export function formatPhysioCode(n: number): string {
  return `${PHYSIO_CODE_PREFIX}${String(n).padStart(3, '0')}`;
}

/** Uppercase and strip spacing, so "sma rehab 001" and "SMAREHAB001" match. */
export function normalisePhysioCode(input: string): string {
  return input.trim().toUpperCase().replace(/[\s-]/g, '');
}

/* Capped at 9 digits: beyond that the Number() below loses precision, and a
   longer string is not a code anyone issued. */
const PATTERN = /^SMAREHAB(\d{1,9})$/;

/**
 * The `join_codes` document id for whatever the patient typed, or null.
 *
 * `Number()` then `padStart` collapses 1, 01, 001 and 0001 onto the same id,
 * so a dropped leading zero still finds the right physiotherapist.
 */
export function canonicalPhysioCode(input: string): string | null {
  const match = PATTERN.exec(normalisePhysioCode(input));
  if (!match) return null;
  return `${PHYSIO_CODE_PREFIX}${String(Number(match[1])).padStart(3, '0')}`;
}

export function isPhysioCode(input: string): boolean {
  return canonicalPhysioCode(input) !== null;
}
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `npm test`
Expected: PASS, 4 tests.

- [ ] **Step 7: Typecheck and lint**

Run: `npx tsc --noEmit && npx eslint src/shared/physioCode.ts src/shared/physioCode.test.mts`
Expected: no output from either.

- [ ] **Step 8: Commit**

```bash
git add tsconfig.json package.json src/shared/physioCode.ts src/shared/physioCode.test.mts
git commit -m "$(cat <<'EOF'
feat: physio practice code format module

Adds SMA-REHAB-001 formatting and canonicalisation, plus a node --test
harness using Node 24 native TypeScript stripping - no new dependency.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 2: QR SVG rendering

**Files:**
- Create: `src/lib/qr/svg.ts`
- Create: `src/lib/qr/svg.test.mts`
- Modify: `package.json`, `package-lock.json` (the dependency)

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces: `qrSvg(text: string): string` — a self-contained `<svg>` string with a `viewBox` and no fixed pixel size, so the caller sizes it with CSS.

- [ ] **Step 1: Install the encoder**

Run: `npm install qrcode-generator@2.0.4`

It ships its own types (`dist/qrcode.d.ts`) and exports the factory with `export =`, so `import qrcode from 'qrcode-generator'` works under the repo's `esModuleInterop: true`.

- [ ] **Step 2: Write the failing test**

Create `src/lib/qr/svg.test.mts`:

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { qrSvg } from './svg.ts';

test('renders a scalable self-contained svg', () => {
  const svg = qrSvg('https://example.com/join/SMA-REHAB-001');

  assert.match(svg, /^<svg /);
  assert.match(svg, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /viewBox="0 0 \d+ \d+"/);
  assert.ok(!svg.includes('width='), 'must not pin a pixel width');
  assert.match(svg, /<path d="M/);
});

test('different payloads produce different codes', () => {
  assert.notEqual(qrSvg('SMA-REHAB-001'), qrSvg('SMA-REHAB-002'));
});

test('encodes a long url without throwing', () => {
  const long = `https://rehab.example.com/join/${'SMA-REHAB-999'.repeat(8)}`;
  assert.match(qrSvg(long), /^<svg /);
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npm test`
Expected: FAIL — `Cannot find module './svg.ts'`

- [ ] **Step 4: Write the implementation**

Create `src/lib/qr/svg.ts`:

```ts
/**
 * QR rendering.
 *
 * `qrcode-generator` gives a module matrix; the SVG is built here rather than
 * with its own `createSvgTag` so the output carries no fixed pixel size and
 * can be sized entirely in CSS - the modal shows it large, a print shows it
 * larger still, from the same string.
 *
 * One `<path>` of 1x1 squares rather than one `<rect>` per module: a typical
 * code is ~1,000 dark modules, and a thousand elements is a slow DOM for a
 * picture that never changes.
 */

import qrcode from 'qrcode-generator';

/** The quiet zone the QR spec requires around the symbol, in modules. */
const MARGIN = 4;

export function qrSvg(text: string): string {
  // 0 = pick the smallest version that fits. 'M' recovers ~15%, which
  // survives a phone camera at an angle without inflating the module count.
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();

  const modules = qr.getModuleCount();
  const size = modules + MARGIN * 2;

  let path = '';
  for (let row = 0; row < modules; row += 1) {
    for (let col = 0; col < modules; col += 1) {
      if (qr.isDark(row, col)) path += `M${col + MARGIN} ${row + MARGIN}h1v1h-1z`;
    }
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" ` +
    `shape-rendering="crispEdges" role="img" aria-label="QR code">` +
    `<rect width="${size}" height="${size}" fill="#ffffff"/>` +
    `<path d="${path}" fill="#0e1f1a"/>` +
    `</svg>`
  );
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npm test`
Expected: PASS, 7 tests total.

- [ ] **Step 6: Typecheck**

Run: `npx tsc --noEmit`
Expected: no output. If it reports that `qrcode-generator` has no default export, change the import to `import * as qrcode from 'qrcode-generator'` and re-run.

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json src/lib/qr/svg.ts src/lib/qr/svg.test.mts
git commit -m "$(cat <<'EOF'
feat: QR svg rendering

Adds qrcode-generator (MIT, zero deps) and a scalable single-path SVG
renderer sized entirely in CSS.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 3: Issuing a code per physio

**Files:**
- Create: `src/lib/patients/physioCodes.ts`
- Modify: `src/shared/collections.ts` (add `COUNTERS`, `PHYSIO_CODE_COUNTER`)

**Interfaces:**
- Consumes: `formatPhysioCode`, `canonicalPhysioCode`, `PHYSIO_CODE_PREFIX` from `@/shared/physioCode`.
- Produces:
  - `getOrIssuePhysioCode(physioUid: string): Promise<string>`
  - `lookupCodeForLanding(raw: string): Promise<LandingCode | null>` where `LandingCode = { code: string; physioUid: string; physioName: string; practiceName: string }`
  - `class PhysioCodeError extends Error`

This module has no unit test: every path goes through Firestore, and the repo has no emulator wired up. Its behaviour is verified in Task 4 against real data.

- [ ] **Step 1: Add the collection paths**

In `src/shared/collections.ts`, under the `/* ---------- Server-owned, top level ---------- */` comment, after `export const CHANNEL_READS = 'channel_reads';`:

```ts

/** Monotonic sequences. One document per sequence, `{ next: number }`. */
export const COUNTERS = 'counters';

/** The sequence behind SMA-REHAB-nnn. Global, so codes are unique product-wide. */
export const PHYSIO_CODE_COUNTER = 'physio_join_code';
```

- [ ] **Step 2: Write the module**

Create `src/lib/patients/physioCodes.ts`:

```ts
/**
 * Smartan Rehab - physiotherapist practice codes.
 *
 * Every physiotherapist has one code, `SMA-REHAB-001`, which a patient types
 * into the mobile app or reaches by scanning a QR. The code IS the document id
 * in `join_codes`, the collection the app already fetches by id - so this adds
 * a second kind of code to an existing shared collection rather than a second
 * collection.
 *
 * Issuing is idempotent and transactional. A physio who already has a code
 * gets it back unchanged, so a double-click, a retried render or a re-run of
 * the backfill script cannot mint a second code or strand a `join_codes`
 * document with no physio pointing at it.
 */

import 'server-only';

import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import {
  COUNTERS,
  JOIN_CODES,
  PHYSIOS,
  PHYSIO_CODE_COUNTER,
} from '@/shared/collections';
import { normaliseJoinCode } from '@/shared/joinCode';
import { canonicalPhysioCode, formatPhysioCode } from '@/shared/physioCode';

export class PhysioCodeError extends Error {}

export interface LandingCode {
  code: string;
  physioUid: string;
  physioName: string;
  practiceName: string;
}

/**
 * This physiotherapist's code, issuing one the first time.
 *
 * All reads happen before any write, which Firestore requires of a
 * transaction. The `join_codes` document is read too: if the counter has
 * somehow drifted onto a code that already exists, this fails loudly rather
 * than overwriting another practice's code and silently pointing their
 * patients somewhere new.
 */
export async function getOrIssuePhysioCode(physioUid: string): Promise<string> {
  const physioRef = adminDb.collection(PHYSIOS).doc(physioUid);
  const counterRef = adminDb.collection(COUNTERS).doc(PHYSIO_CODE_COUNTER);

  return adminDb.runTransaction(async (tx) => {
    const physio = await tx.get(physioRef);
    if (!physio.exists) {
      throw new PhysioCodeError('That physiotherapist record no longer exists.');
    }

    const existing = physio.get('join_code');
    if (typeof existing === 'string' && existing) return existing;

    const counter = await tx.get(counterRef);
    const raw = counter.get('next');
    const next = typeof raw === 'number' && raw >= 1 ? raw : 1;
    const code = formatPhysioCode(next);

    const codeRef = adminDb.collection(JOIN_CODES).doc(code);
    const taken = await tx.get(codeRef);
    if (taken.exists) {
      throw new PhysioCodeError(
        `Join code ${code} is already taken; the counter is out of step.`
      );
    }

    tx.set(counterRef, { next: next + 1 }, { merge: true });
    tx.set(codeRef, {
      physio_uid: physioUid,
      // Empty for a version 1 physio with no workspace. The firestore.rules
      // check compares this to the request's field, and '' == '' holds.
      workspace_id: String(physio.get('workspace_id') ?? ''),
      physio_name: String(physio.get('physio_name') ?? ''),
      practice_name: String(physio.get('physio_clinic') ?? ''),
      active: true,
      created_at: Timestamp.now(),
    });
    tx.set(physioRef, { join_code: code }, { merge: true });

    return code;
  });
}

/**
 * Resolve whatever a scan or a typed code gave us, for the landing page.
 *
 * Tries the practice-code shape first, then the version 2 six-character
 * shape, because both generations of code are live and both are ids in this
 * same collection.
 */
export async function lookupCodeForLanding(raw: string): Promise<LandingCode | null> {
  const candidates = [canonicalPhysioCode(raw), normaliseJoinCode(raw)].filter(
    (id): id is string => Boolean(id)
  );

  for (const id of candidates) {
    const doc = await adminDb.collection(JOIN_CODES).doc(id).get();
    if (!doc.exists || doc.get('active') !== true) continue;

    return {
      code: id,
      physioUid: String(doc.get('physio_uid') ?? ''),
      physioName: String(doc.get('physio_name') ?? ''),
      practiceName: String(doc.get('practice_name') ?? ''),
    };
  }

  return null;
}
```

- [ ] **Step 3: Typecheck and lint**

Run: `npx tsc --noEmit && npx eslint src/lib/patients/physioCodes.ts src/shared/collections.ts`
Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add src/shared/collections.ts src/lib/patients/physioCodes.ts
git commit -m "$(cat <<'EOF'
feat: issue a practice code per physiotherapist

Idempotent transactional issue from a global counter, written to the
existing shared join_codes collection.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 4: Backfill script, and proving the issuer works

**Files:**
- Create: `scripts/backfill-physio-codes.mjs`
- Modify: `package.json` (add the `backfill:codes` script)

**Interfaces:**
- Consumes: the same Firestore shape `getOrIssuePhysioCode` writes. The script reimplements the transaction in plain JS because `scripts/` runs outside the Next module graph and cannot import `server-only` modules — `scripts/simulate-join.mjs` does the same.
- Produces: nothing other tasks import.

This task is where Task 3's behaviour is actually verified, against real data.

- [ ] **Step 1: Write the script**

Create `scripts/backfill-physio-codes.mjs`:

```js
/**
 * Give every existing physiotherapist a practice code.
 *
 * Physios created before practice codes existed have no `join_code`, so their
 * dashboard would have nothing to show. This walks the collection and issues
 * one for each that needs it.
 *
 * Idempotent: a physio who already has a code is skipped, so re-running after
 * a partial failure is safe.
 *
 *   node scripts/backfill-physio-codes.mjs            # dry run
 *   node scripts/backfill-physio-codes.mjs --commit
 */

import { readFileSync } from 'node:fs';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

function loadEnv() {
  const text = readFileSync(new URL('../.env', import.meta.url), 'utf8');
  for (const line of text.split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (m) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
}
loadEnv();

if (!getApps().length) {
  initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    }),
  });
}

const db = getFirestore();
const commit = process.argv.includes('--commit');

/** Must match formatPhysioCode in src/shared/physioCode.ts. */
const formatCode = (n) => `SMA-REHAB-${String(n).padStart(3, '0')}`;

async function issue(physioRef) {
  return db.runTransaction(async (tx) => {
    const physio = await tx.get(physioRef);
    const existing = physio.get('join_code');
    if (typeof existing === 'string' && existing) return { code: existing, issued: false };

    const counterRef = db.collection('counters').doc('physio_join_code');
    const counter = await tx.get(counterRef);
    const raw = counter.get('next');
    const next = typeof raw === 'number' && raw >= 1 ? raw : 1;
    const code = formatCode(next);

    const codeRef = db.collection('join_codes').doc(code);
    if ((await tx.get(codeRef)).exists) {
      throw new Error(`join code ${code} already taken - counter out of step`);
    }

    tx.set(counterRef, { next: next + 1 }, { merge: true });
    tx.set(codeRef, {
      physio_uid: physioRef.id,
      workspace_id: String(physio.get('workspace_id') ?? ''),
      physio_name: String(physio.get('physio_name') ?? ''),
      practice_name: String(physio.get('physio_clinic') ?? ''),
      active: true,
      created_at: Timestamp.now(),
    });
    tx.set(physioRef, { join_code: code }, { merge: true });

    return { code, issued: true };
  });
}

const snap = await db.collection('physios').get();
console.log(`${snap.size} physiotherapist${snap.size === 1 ? '' : 's'}\n`);

let issued = 0;
for (const doc of snap.docs) {
  const name = String(doc.get('physio_name') ?? doc.id);
  const existing = doc.get('join_code');

  if (typeof existing === 'string' && existing) {
    console.log(`  skip    ${existing.padEnd(16)} ${name}`);
    continue;
  }

  if (!commit) {
    console.log(`  would issue           ${name}`);
    issued += 1;
    continue;
  }

  const result = await issue(doc.ref);
  console.log(`  issued  ${result.code.padEnd(16)} ${name}`);
  issued += 1;
}

console.log(
  `\n${issued} to issue.${commit ? '' : ' Dry run - pass --commit to write.'}`
);
process.exit(0);
```

- [ ] **Step 2: Add the npm script**

In `package.json`, after `"link-doctor": "node scripts/link-doctor.mjs",`:

```json
    "backfill:codes": "node scripts/backfill-physio-codes.mjs",
```

- [ ] **Step 3: Dry run**

Run: `npm run backfill:codes`
Expected: lists every physio with `would issue`, ends with `Dry run - pass --commit to write.` Nothing is written.

- [ ] **Step 4: Commit the backfill for real**

Run: `node scripts/backfill-physio-codes.mjs --commit`
Expected: each physio prints `issued  SMA-REHAB-001` and so on, numbering from 001.

- [ ] **Step 5: Verify idempotency — Review Focus 1**

Run: `node scripts/backfill-physio-codes.mjs --commit`
Expected: every line now reads `skip`, and the trailing count is `0 to issue.` No physio has a second code and the counter has not moved.

- [ ] **Step 6: Commit**

```bash
git add package.json scripts/backfill-physio-codes.mjs
git commit -m "$(cat <<'EOF'
feat: backfill practice codes for existing physiotherapists

Idempotent, dry run by default.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 5: Physio-side join requests

**Files:**
- Create: `src/lib/patients/physioOnboarding.ts`
- Modify: `firestore.indexes.json`

**Interfaces:**
- Consumes: `JOIN_REQUESTS`, `USERS`, `joinRequestId` from `@/shared/collections`; `JOIN_STATUS` from `@/shared/status`.
- Produces:
  - `interface PhysioJoinRequest { patientUid: string; patientName: string; code: string; createdAt: string | null }`
  - `listPhysioJoinRequests(physioUid: string, limit?: number): Promise<PhysioJoinRequest[]>`
  - `approvePhysioJoinRequest(physioUid: string, patientUid: string): Promise<string>` — returns the patient's name
  - `rejectPhysioJoinRequest(physioUid: string, patientUid: string): Promise<string>`
  - `class PhysioOnboardingError extends Error`

- [ ] **Step 1: Add the composite index**

In `firestore.indexes.json`, inside the `"indexes"` array, immediately after the existing `join_requests` entry (the one keyed on `workspace_id`), add:

```json
    {
      "collectionGroup": "join_requests",
      "queryScope": "COLLECTION",
      "fields": [
        {
          "fieldPath": "physio_uid",
          "order": "ASCENDING"
        },
        {
          "fieldPath": "status",
          "order": "ASCENDING"
        },
        {
          "fieldPath": "created_at",
          "order": "DESCENDING"
        }
      ]
    },
```

- [ ] **Step 2: Deploy the index**

Run: `npx firebase deploy --only firestore:indexes`
Expected: the new index is created. If the Firebase CLI is not configured, create it from the link Firestore prints the first time the query in Step 4 runs — the query fails with a ready-made console URL until the index exists.

- [ ] **Step 3: Write the module**

Create `src/lib/patients/physioOnboarding.ts`:

```ts
/**
 * Smartan Rehab - patients joining a physiotherapist.
 *
 * A patient enters a practice code in the mobile app, which creates
 * `join_requests/{patientUid}_{physioUid}` with status 2. The physiotherapist
 * accepts or declines here. This is the version 1 counterpart to
 * `joinRequests.ts`: it keys on `physio_uid` rather than `workspace_id`, so it
 * works for a physiotherapist who predates workspaces and has none.
 *
 * Accepting sets `users/{patientUid}.physio_uid`, which is exactly what
 * `listPhysioPatients` reads - so an accepted patient is on the caseload
 * immediately, with no second concept of membership to keep in step.
 */

import 'server-only';

import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { JOIN_REQUESTS, USERS, joinRequestId } from '@/shared/collections';
import { JOIN_STATUS } from '@/shared/status';

export class PhysioOnboardingError extends Error {}

/**
 * Same message whether the request is missing or belongs to another
 * physiotherapist, so a patient uid cannot be probed for existence.
 */
const GONE = 'That request no longer exists.';

export interface PhysioJoinRequest {
  patientUid: string;
  patientName: string;
  code: string;
  createdAt: string | null;
}

/** Everyone waiting on this physiotherapist, newest first. */
export async function listPhysioJoinRequests(
  physioUid: string,
  limit = 20
): Promise<PhysioJoinRequest[]> {
  const snap = await adminDb
    .collection(JOIN_REQUESTS)
    .where('physio_uid', '==', physioUid)
    .where('status', '==', JOIN_STATUS.pending)
    .orderBy('created_at', 'desc')
    .limit(limit)
    .get();

  return snap.docs.map((doc) => {
    const created = doc.get('created_at') as { toDate?: () => Date } | undefined;
    return {
      patientUid: String(doc.get('patient_uid') ?? ''),
      patientName: String(doc.get('patient_name') ?? 'Unnamed patient'),
      code: String(doc.get('code') ?? ''),
      createdAt: created?.toDate ? created.toDate().toISOString() : null,
    };
  });
}

/**
 * Read the request and confirm it is this physiotherapist's before deciding.
 *
 * The id is derived from both uids, so a mismatched `physio_uid` means the
 * document was tampered with rather than simply addressed wrongly - either
 * way it is refused.
 */
async function loadOwnRequest(physioUid: string, patientUid: string) {
  const ref = adminDb.collection(JOIN_REQUESTS).doc(joinRequestId(patientUid, physioUid));
  const doc = await ref.get();

  if (!doc.exists || doc.get('physio_uid') !== physioUid) {
    throw new PhysioOnboardingError(GONE);
  }

  return { ref, name: String(doc.get('patient_name') ?? 'That patient') };
}

/**
 * Accept a patient.
 *
 * Both writes go in one batch: a request marked approved with no link on the
 * patient leaves someone the app believes has joined and the practice cannot
 * see, with nothing in the UI to retry from.
 */
export async function approvePhysioJoinRequest(
  physioUid: string,
  patientUid: string
): Promise<string> {
  const { ref, name } = await loadOwnRequest(physioUid, patientUid);

  const batch = adminDb.batch();
  batch.set(
    adminDb.collection(USERS).doc(patientUid),
    { physio_uid: physioUid, updated_at: Timestamp.now() },
    { merge: true }
  );
  batch.update(ref, {
    status: JOIN_STATUS.approved,
    decided_at: Timestamp.now(),
    decided_by: physioUid,
  });
  await batch.commit();

  return name;
}

/**
 * Decline a patient.
 *
 * Not final - the mobile contract lets the app set a rejected request back to
 * pending - which is why the row is updated rather than deleted.
 */
export async function rejectPhysioJoinRequest(
  physioUid: string,
  patientUid: string
): Promise<string> {
  const { ref, name } = await loadOwnRequest(physioUid, patientUid);

  await ref.update({
    status: JOIN_STATUS.rejected,
    decided_at: Timestamp.now(),
    decided_by: physioUid,
  });

  return name;
}
```

- [ ] **Step 4: Verify against real data — Review Focus 5**

Create a pending request for a physio whose code came out of Task 4, using the existing app stand-in:

```bash
node scripts/simulate-join.mjs SMA-REHAB-001 "Test Patient" --commit
```

Then confirm the ownership check refuses another physio. In a Node REPL or a scratch `.mjs` file using the same Firebase init as the backfill script, read `join_requests` and check that the created document's `physio_uid` is the physio who owns `SMA-REHAB-001` and that its id is `<patientUid>_<physioUid>`. A request addressed with any other physio uid resolves to a different, non-existent document id, so `loadOwnRequest` throws `GONE` — which is the refusal this step is verifying.

Expected: the document exists with `status: 2` and the right `physio_uid`.

- [ ] **Step 5: Typecheck and lint**

Run: `npx tsc --noEmit && npx eslint src/lib/patients/physioOnboarding.ts`
Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add firestore.indexes.json src/lib/patients/physioOnboarding.ts
git commit -m "$(cat <<'EOF'
feat: physio-side join requests

Lists, accepts and declines patients waiting on a physiotherapist, keyed
on physio_uid so it works without a workspace.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 6: Server actions and dashboard data

**Files:**
- Create: `src/app/dashboard/physio/onboarding-actions.ts`

**Interfaces:**
- Consumes: `approvePhysioJoinRequest` / `rejectPhysioJoinRequest` / `PhysioOnboardingError` (Task 5), `requireRole` from `@/lib/data/scope`.
- Produces:
  - `interface OnboardingState { ok: boolean; message: string }`
  - `decideJoinAction(patientUid: string, accept: boolean): Promise<OnboardingState>`

Split out from Task 7 because it is the whole server half of accept/decline and a reviewer can reject it on its own — the role re-check, the error mapping and which paths get revalidated. Task 7 consumes it. Nothing renders it yet, so this task ends at a typecheck.

- [ ] **Step 1: Write the server action**

Create `src/app/dashboard/physio/onboarding-actions.ts`:

```ts
'use server';

/**
 * Accepting or declining a patient who used this physiotherapist's code.
 *
 * Reachable on its own, like any server action, so the role is re-checked here
 * rather than trusted from the page that rendered the buttons.
 */

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/data/scope';
import {
  approvePhysioJoinRequest,
  rejectPhysioJoinRequest,
  PhysioOnboardingError,
} from '@/lib/patients/physioOnboarding';

export interface OnboardingState {
  ok: boolean;
  message: string;
}

export async function decideJoinAction(
  patientUid: string,
  accept: boolean
): Promise<OnboardingState> {
  const user = await requireRole('physio');

  try {
    const name = accept
      ? await approvePhysioJoinRequest(user.uid, patientUid)
      : await rejectPhysioJoinRequest(user.uid, patientUid);

    // The caseload and the waiting list both change.
    revalidatePath('/dashboard/physio');
    revalidatePath('/dashboard/physio/patients');

    return {
      ok: true,
      message: accept ? `${name} is now one of your patients.` : `Declined ${name}.`,
    };
  } catch (error) {
    if (error instanceof PhysioOnboardingError) {
      return { ok: false, message: error.message };
    }
    console.error('[onboarding] could not record that decision', error);
    return { ok: false, message: 'Could not record that decision. Please try again.' };
  }
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: no output.

- [ ] **Step 3: Commit**

```bash
git add src/app/dashboard/physio/onboarding-actions.ts
git commit -m "$(cat <<'EOF'
feat: physio accept/decline server action

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 7: The code box and waiting-patients panel

**Files:**
- Create: `src/components/dashboard/PracticeCodeRow.tsx`
- Modify: `src/components/icons.tsx` (add `Copy`, `Check`, `QrCode`, `Share2`, `Download`)
- Modify: `src/components/dashboard/views/overview.tsx` (add the `afterHero` slot)
- Modify: `src/app/dashboard/physio/page.tsx` (fetch and render)

**Interfaces:**
- Consumes: `OnboardingState` / `decideJoinAction` (Task 6), `PhysioJoinRequest` (Task 5), `getOrIssuePhysioCode` (Task 3), `qrSvg` (Task 2).
- Produces: `PracticeCodeRow` — default export, props
  `{ code: string; joinUrl: string; qr: string; requests: PhysioJoinRequest[]; decide: (patientUid: string, accept: boolean) => Promise<OnboardingState> }`.

- [ ] **Step 1: Add the five icons**

In `src/components/icons.tsx`, after the `export const Bell = ...` block:

```tsx
export const Copy = (p: IconProps) => (
  <Svg {...p}>
    <rect x="9" y="9" width="12" height="12" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </Svg>
);

export const Check = (p: IconProps) => (
  <Svg {...p}>
    <path d="m20 6-11 11-5-5" />
  </Svg>
);

export const QrCode = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="3" width="7" height="7" rx="1" />
    <rect x="14" y="3" width="7" height="7" rx="1" />
    <rect x="3" y="14" width="7" height="7" rx="1" />
    <path d="M14 14h3v3h-3zM21 14v3M21 21h-7" />
  </Svg>
);

export const Share2 = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="18" cy="5" r="3" />
    <circle cx="6" cy="12" r="3" />
    <circle cx="18" cy="19" r="3" />
    <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
  </Svg>
);

export const Download = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3v12" />
    <path d="m7 11 5 5 5-5" />
    <path d="M4 19h16" />
  </Svg>
);
```

- [ ] **Step 2: Add the slot to OverviewView**

In `src/components/dashboard/views/overview.tsx`, extend the props (the block at line 166):

```tsx
export function OverviewView({
  role,
  name,
  overview,
  patientsHref,
  afterHero,
}: {
  role: 'physio' | 'doctor';
  name: string;
  overview: Overview;
  patientsHref: string;
  /** Rendered between the hero and the stat tiles. The physio dashboard puts
      its practice code and waiting patients here; the doctor passes nothing. */
  afterHero?: React.ReactNode;
}) {
```

Then, in the same file, insert the slot immediately before the `{/* Stat tiles */}` comment:

```tsx
      {afterHero}

      {/* Stat tiles */}
```

- [ ] **Step 3: Write the component**

Create `src/components/dashboard/PracticeCodeRow.tsx`:

```tsx
/**
 * The physiotherapist's practice code, and the patients waiting on it.
 *
 * Two cards on one row, between the hero and the stat tiles. The QR is
 * rendered on the server and arrives as an SVG string - this component only
 * decides whether it is on screen, so opening the modal costs nothing.
 */

'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, QrCode, Share2, UserPlus, X } from '@/components/icons';
import type { PhysioJoinRequest } from '@/lib/patients/physioOnboarding';
import type { OnboardingState } from '@/app/dashboard/physio/onboarding-actions';

function relative(iso: string | null): string {
  if (!iso) return '';
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString();
}

export default function PracticeCodeRow({
  code,
  joinUrl,
  qr,
  requests,
  decide,
}: {
  code: string;
  joinUrl: string;
  qr: string;
  requests: PhysioJoinRequest[];
  decide: (patientUid: string, accept: boolean) => Promise<OnboardingState>;
}) {
  const [copied, setCopied] = useState(false);
  const [shared, setShared] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const codeRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  useEffect(() => {
    if (!shared) return;
    const t = setTimeout(() => setShared(false), 2000);
    return () => clearTimeout(t);
  }, [shared]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // Escape closes the modal, which a pointer-only close button does not cover.
  useEffect(() => {
    if (!showQr) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowQr(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showQr]);

  /*
   * `navigator.clipboard` is undefined on a plain-http origin that is not
   * localhost, and can reject even where it exists. Falling back to selecting
   * the code leaves the physio one keystroke from copying it, which beats a
   * button that silently does nothing.
   */
  const copy = async () => {
    try {
      if (!navigator.clipboard) throw new Error('no clipboard');
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      const node = codeRef.current;
      if (!node) return;
      const range = document.createRange();
      range.selectNodeContents(node);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      setToast('Press Ctrl+C to copy the selected code.');
    }
  };

  /*
   * Share the join URL rather than the code: a link opens the landing page on
   * any phone, where the bare code is useful only to someone who already has
   * the app. `navigator.share` is the native sheet on a phone; on a desktop
   * browser it is usually absent, so the link is copied instead.
   */
  const share = async () => {
    const data = { title: 'Join me on Smartan Rehab', text: `My practice code is ${code}`, url: joinUrl };

    try {
      if (navigator.share) {
        await navigator.share(data);
        return;
      }
      if (!navigator.clipboard) throw new Error('no clipboard');
      await navigator.clipboard.writeText(joinUrl);
      setShared(true);
    } catch (error) {
      // A share sheet the physio dismissed is not a failure worth reporting.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setToast(`Copy this link: ${joinUrl}`);
    }
  };

  /* The SVG has no intrinsic size, so the canvas is given one here. */
  const downloadPng = () => {
    const image = new Image();
    const svg = new Blob([qr], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(svg);

    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 1024;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 1024, 1024);
        ctx.drawImage(image, 0, 0, 1024, 1024);
      }
      URL.revokeObjectURL(url);

      const link = document.createElement('a');
      link.href = canvas.toDataURL('image/png');
      link.download = `${code}.png`;
      link.click();
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      setToast('Could not build the image. Try again.');
    };
    image.src = url;
  };

  const run = (uid: string, accept: boolean) => {
    setBusyId(uid);
    decide(uid, accept)
      .then((r) => setToast(r.message))
      .catch(() => setToast('Something went wrong. Please try again.'))
      .finally(() => setBusyId(null));
  };

  const button =
    'inline-flex items-center gap-1.5 text-sm font-medium rounded-lg px-3 py-1.5 border transition-colors';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Practice code */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <p className="text-[11px] uppercase tracking-wide text-gray-400 font-medium">
            Your practice code
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={copy}
              className={`${button} ${
                copied
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-gray-200 text-gray-700 hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700'
              }`}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={share}
              className={`${button} ${
                shared
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-gray-200 text-gray-700 hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700'
              }`}
            >
              {shared ? <Check size={14} /> : <Share2 size={14} />}
              {shared ? 'Link copied' : 'Share link'}
            </button>
            <button
              type="button"
              onClick={() => setShowQr(true)}
              className={`${button} border-gray-200 text-gray-700 hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700`}
            >
              <QrCode size={14} /> Show QR
            </button>
          </div>
        </div>

        {/* Centred and in the brand green, matching the reference design. */}
        <p
          ref={codeRef}
          className="mt-5 text-center font-mono font-bold text-emerald-700 tracking-tight text-3xl sm:text-4xl break-all"
        >
          {code}
        </p>

        <p className="mt-3 text-center text-sm text-gray-500">
          Patients type this into the Smartan app, or scan your QR, to ask to join you.
        </p>
      </div>

      {/* Waiting to join */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
        <p className="text-[11px] uppercase tracking-wide text-gray-400 font-medium inline-flex items-center gap-2">
          <span className="text-emerald-600">
            <UserPlus size={14} />
          </span>
          Waiting to join
          {requests.length > 0 && (
            <span className="ml-1 rounded-full bg-emerald-50 text-emerald-700 px-2 py-0.5 text-[11px] font-semibold">
              {requests.length}
            </span>
          )}
        </p>

        {requests.length === 0 ? (
          <p className="mt-6 text-sm text-gray-500">
            No one is waiting. Share your code and new patients appear here.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-gray-50">
            {requests.map((r) => (
              <li key={r.patientUid} className="flex items-center gap-3 py-2.5">
                <span className="w-9 h-9 shrink-0 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center text-xs font-semibold">
                  {r.patientName.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-gray-900">
                    {r.patientName}
                  </span>
                  <span className="block truncate text-xs text-gray-400">
                    {relative(r.createdAt)}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={busyId === r.patientUid}
                  onClick={() => run(r.patientUid, true)}
                  className="text-xs font-medium px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40"
                >
                  Accept
                </button>
                <button
                  type="button"
                  disabled={busyId === r.patientUid}
                  onClick={() => run(r.patientUid, false)}
                  className="text-xs font-medium px-3 py-1.5 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 disabled:opacity-40"
                >
                  Decline
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {showQr && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Practice code QR"
          onClick={() => setShowQr(false)}
        >
          <div
            className="bg-white rounded-2xl p-6 w-full max-w-sm text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <p className="font-semibold text-gray-900">Scan to join</p>
              <button
                type="button"
                onClick={() => setShowQr(false)}
                aria-label="Close"
                className="text-gray-400 hover:text-gray-700"
              >
                <X size={18} />
              </button>
            </div>

            <div
              className="mt-4 mx-auto w-full max-w-[260px] [&>svg]:w-full [&>svg]:h-auto"
              dangerouslySetInnerHTML={{ __html: qr }}
            />

            <p className="mt-4 font-mono font-bold text-lg text-gray-900 break-all">
              {code}
            </p>
            <p className="mt-1 text-xs text-gray-400 break-all">{joinUrl}</p>

            <button
              type="button"
              onClick={downloadPng}
              className={`${button} mt-5 w-full justify-center border-gray-200 text-gray-700 hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700`}
            >
              <Download size={14} /> Download PNG
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed top-6 right-6 px-4 py-3 rounded-lg shadow-lg z-50 bg-emerald-500 text-white">
          {toast}
        </div>
      )}
    </div>
  );
}
```

The QR string is built by our own `qrSvg` from a URL we construct, never from user input, so `dangerouslySetInnerHTML` here is not an injection surface.

- [ ] **Step 4: Wire the physio page**

Replace `src/app/dashboard/physio/page.tsx` entirely:

```tsx
/**
 * Physiotherapist dashboard.
 *
 * Every figure is scoped to this physiotherapist's own caseload, resolved from
 * the verified session rather than the role cookie.
 *
 * The practice code is issued here on first view rather than at sign-up, so a
 * physiotherapist created before practice codes existed - or one the backfill
 * script missed - still sees a code instead of an empty box. The call is
 * idempotent, so this is a read in every case but the first.
 */

import { OverviewView } from '@/components/dashboard/views/overview';
import PracticeCodeRow from '@/components/dashboard/PracticeCodeRow';
import { requireRole } from '@/lib/data/scope';
import { getPhysioOverview } from '@/lib/data/overview';
import { getCurrentPhysioName } from '@/lib/data/dashboard';
import { getOrIssuePhysioCode } from '@/lib/patients/physioCodes';
import { listPhysioJoinRequests } from '@/lib/patients/physioOnboarding';
import { qrSvg } from '@/lib/qr/svg';
import { appUrl } from '@/lib/email/sendgrid';
import { decideJoinAction } from './onboarding-actions';

export default async function Page() {
  const user = await requireRole('physio');

  const [overview, physioName, code, requests] = await Promise.all([
    getPhysioOverview(user.uid),
    getCurrentPhysioName(user.uid),
    // A physio with no `physios` record has nothing to issue against; the rest
    // of the dashboard still works, so the box is simply left out.
    getOrIssuePhysioCode(user.uid).catch(() => ''),
    listPhysioJoinRequests(user.uid),
  ]);

  const joinUrl = code ? `${appUrl()}/join/${code}` : '';

  return (
    <OverviewView
      role="physio"
      name={physioName || user.email.split('@')[0]}
      overview={overview}
      patientsHref="/dashboard/physio/patients"
      afterHero={
        code ? (
          <PracticeCodeRow
            code={code}
            joinUrl={joinUrl}
            qr={qrSvg(joinUrl)}
            requests={requests}
            decide={decideJoinAction}
          />
        ) : null
      }
    />
  );
}
```

- [ ] **Step 5: Typecheck, lint and build**

Run: `npx tsc --noEmit && npx eslint src/components/dashboard/PracticeCodeRow.tsx src/components/dashboard/views/overview.tsx src/app/dashboard/physio/page.tsx src/components/icons.tsx && npx next build`
Expected: no errors; the build lists `/dashboard/physio`.

- [ ] **Step 6: Check it in the browser — Review Focus 4**

Run `npm run dev`, sign in as a physio and open `/dashboard/physio`. Confirm:
- the code box sits between the hero and the stat tiles, showing `SMA-REHAB-nnn`
- **Copy** flips to "Copied" and the clipboard holds the code
- **Share link** copies the join URL (desktop) or opens the native share sheet (phone), and dismissing that sheet leaves no error toast
- **Show QR** opens the modal; Escape and a backdrop click both close it; **Download PNG** saves `SMA-REHAB-nnn.png` that a phone camera resolves to the join URL
- the test patient from Task 5 appears under Waiting to join, and **Accept** moves them onto `/dashboard/physio/patients`

For the clipboard fallback, open the dashboard over the machine's LAN address (`http://<lan-ip>:3000`) rather than localhost, where `navigator.clipboard` is absent. Expected: Copy selects the code and shows "Press Ctrl+C to copy the selected code." — it must not throw or leave the button stuck.

- [ ] **Step 7: Commit**

```bash
git add src/components/icons.tsx src/components/dashboard/PracticeCodeRow.tsx src/components/dashboard/views/overview.tsx src/app/dashboard/physio/page.tsx
git commit -m "$(cat <<'EOF'
feat: practice code box and waiting patients on the physio dashboard

Copy with an http-origin fallback, a server-rendered QR revealed in a
modal, PNG download, and accept/decline for waiting patients.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 8: The public `/join/[code]` landing page

**Files:**
- Create: `src/config/mobileApp.ts`
- Create: `src/app/join/[code]/page.tsx`
- Modify: `src/proxy.ts` (add `/join` to `PUBLIC_ROUTES`)

**Interfaces:**
- Consumes: `lookupCodeForLanding` (Task 3).
- Produces: `APP_SCHEME`, `IOS_APP_URL`, `ANDROID_APP_URL`, `appJoinLink(code: string): string` from `@/config/mobileApp`.

- [ ] **Step 1: Make the route public**

In `src/proxy.ts`, add to `PUBLIC_ROUTES`, after the `'/invite',` line:

```ts
  // Where a QR scan lands. The visitor is a patient with no dashboard account.
  '/join',
```

- [ ] **Step 2: Add the mobile app config**

Create `src/config/mobileApp.ts`:

```ts
/**
 * Where the mobile app lives.
 *
 * PLACEHOLDERS. The scheme and the two store URLs are the app team's to
 * supply; nothing in this repo can know them. Set them in the environment and
 * this file needs no edit:
 *
 *   NEXT_PUBLIC_APP_SCHEME=smartanrehab
 *   NEXT_PUBLIC_IOS_APP_URL=https://apps.apple.com/app/id...
 *   NEXT_PUBLIC_ANDROID_APP_URL=https://play.google.com/store/apps/details?id=...
 *
 * A store URL left empty simply hides its button, so the landing page is
 * correct - not broken - until they arrive.
 */

export const APP_SCHEME = process.env.NEXT_PUBLIC_APP_SCHEME?.trim() || 'smartanrehab';
export const IOS_APP_URL = process.env.NEXT_PUBLIC_IOS_APP_URL?.trim() || '';
export const ANDROID_APP_URL = process.env.NEXT_PUBLIC_ANDROID_APP_URL?.trim() || '';

/** Deep link that opens the app with the code already filled in. */
export function appJoinLink(code: string): string {
  return `${APP_SCHEME}://join?code=${encodeURIComponent(code)}`;
}
```

- [ ] **Step 3: Write the page**

Create `src/app/join/[code]/page.tsx`:

```tsx
/**
 * Where a scanned practice-code QR lands.
 *
 * Public: the visitor is a patient, who has no dashboard account and never
 * will. The page confirms whose practice the code belongs to - the same
 * confirmation step docs/MOBILE_CONTRACT.md asks the app for - and then hands
 * the code to the app.
 *
 * An unknown or retired code renders a plain explanation rather than a 404,
 * which would read as "this site is broken" when the real answer is "that code
 * was rotated".
 */

import { lookupCodeForLanding } from '@/lib/patients/physioCodes';
import { ANDROID_APP_URL, IOS_APP_URL, appJoinLink } from '@/config/mobileApp';

export const dynamic = 'force-dynamic';

const INK = '#0e1f1a';
const MUTED = '#5b7a72';
const GREEN = '#1f9d5a';
const BUTTON = '#0f4032';

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const found = await lookupCodeForLanding(decodeURIComponent(code));

  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem 1rem',
        backgroundColor: '#f6faf8',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '420px',
          backgroundColor: '#ffffff',
          border: '1px solid #e2eae7',
          borderRadius: '18px',
          padding: '2rem 1.75rem',
          textAlign: 'center',
        }}
      >
        <img
          src="/images/branding/logo.png"
          alt="Smartan Fittech"
          style={{ width: '44px', height: '44px', objectFit: 'contain', margin: '0 auto' }}
        />

        {!found ? (
          <>
            <h1
              style={{
                fontSize: '1.4rem',
                fontWeight: 700,
                color: INK,
                margin: '1.25rem 0 0.6rem',
              }}
            >
              This code isn&apos;t active
            </h1>
            <p style={{ color: MUTED, fontSize: '0.95rem', lineHeight: 1.6 }}>
              Ask your physiotherapist for their current code, then scan again.
            </p>
          </>
        ) : (
          <>
            <h1
              style={{
                fontSize: '1.4rem',
                fontWeight: 700,
                color: INK,
                margin: '1.25rem 0 0.35rem',
              }}
            >
              Join {found.physioName || 'your physiotherapist'}
            </h1>
            {found.practiceName && (
              <p style={{ color: MUTED, fontSize: '0.95rem' }}>{found.practiceName}</p>
            )}

            <p
              style={{
                margin: '1.5rem 0',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontSize: '1.5rem',
                fontWeight: 700,
                letterSpacing: '0.02em',
                color: GREEN,
                wordBreak: 'break-all',
              }}
            >
              {found.code}
            </p>

            <a
              href={appJoinLink(found.code)}
              style={{
                display: 'block',
                padding: '0.9rem',
                borderRadius: '10px',
                backgroundColor: BUTTON,
                color: '#ffffff',
                fontWeight: 600,
                fontSize: '0.95rem',
                textDecoration: 'none',
              }}
            >
              Open in the Smartan app
            </a>

            {(IOS_APP_URL || ANDROID_APP_URL) && (
              <>
                <p style={{ color: MUTED, fontSize: '0.8rem', margin: '1.25rem 0 0.6rem' }}>
                  Don&apos;t have the app yet?
                </p>
                <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'center' }}>
                  {IOS_APP_URL && (
                    <a
                      href={IOS_APP_URL}
                      style={{
                        flex: 1,
                        padding: '0.7rem',
                        borderRadius: '10px',
                        border: '1px solid #e2eae7',
                        color: INK,
                        fontSize: '0.85rem',
                        fontWeight: 500,
                        textDecoration: 'none',
                      }}
                    >
                      App Store
                    </a>
                  )}
                  {ANDROID_APP_URL && (
                    <a
                      href={ANDROID_APP_URL}
                      style={{
                        flex: 1,
                        padding: '0.7rem',
                        borderRadius: '10px',
                        border: '1px solid #e2eae7',
                        color: INK,
                        fontSize: '0.85rem',
                        fontWeight: 500,
                        textDecoration: 'none',
                      }}
                    >
                      Google Play
                    </a>
                  )}
                </div>
              </>
            )}

            <p style={{ color: MUTED, fontSize: '0.78rem', marginTop: '1.5rem', lineHeight: 1.6 }}>
              Or open the Smartan app and enter the code above.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
```

- [ ] **Step 4: Build**

Run: `npx tsc --noEmit && npx eslint src/app/join/[code]/page.tsx src/config/mobileApp.ts src/proxy.ts && npx next build`
Expected: no errors; the build lists `/join/[code]`. The `<img>` no-img-element warning is pre-existing style in this repo and is acceptable.

- [ ] **Step 5: Check every code shape — Review Focus 2 and 3**

With `npm run dev` running and **signed out**, open each of these and confirm the result:

| URL | Expected |
|---|---|
| `/join/SMA-REHAB-001` | the physio's name, practice, code, and the Open button |
| `/join/sma-rehab-1` | the same page — unpadded and lowercase still resolve |
| `/join/SMA-REHAB-999999` | "This code isn't active" |
| `/join/not-a-code` | "This code isn't active" |
| `/join/K7Q2MX` | resolves if a v2 workspace code exists, else the inactive page |

None may 404, throw, or bounce to sign-in.

- [ ] **Step 6: Commit**

```bash
git add src/proxy.ts src/config/mobileApp.ts "src/app/join/[code]/page.tsx"
git commit -m "$(cat <<'EOF'
feat: public /join landing page for QR scans

Resolves both practice codes and v2 workspace codes, deep-links the app,
and explains a retired code instead of 404ing.

App scheme and store URLs ship as env-overridable placeholders.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 9: Delete patient approval from the doctor

**Files:**
- Modify: `src/app/dashboard/doctor/patients/page.tsx`
- Modify: `src/app/dashboard/doctor/patients/actions.ts`
- Modify: `src/app/dashboard/layout.tsx`
- Delete: `src/app/dashboard/request-actions.ts`
- Delete: `src/components/dashboard/NotificationBell.tsx`
- Modify: `src/components/dashboard/DashboardChrome.tsx`
- Modify: `src/lib/patients/registry.ts`
- Modify: `src/components/dashboard/views/patients.tsx`
- Modify: `src/components/dashboard/views/overview.tsx`

**Interfaces:**
- Consumes: nothing new.
- Produces: `PatientsView` loses its `requests` prop and `manage.approve` / `manage.reject`; `manage.assign` stays. `DashboardChrome` loses `joinRequests` and `decideRequest`.

Done last, so there is never a window where nobody can admit a patient.

- [ ] **Step 1: Strip the doctor patients page**

Replace `src/app/dashboard/doctor/patients/page.tsx`:

```tsx
import { PatientsView } from '@/components/dashboard/views/patients';
import { getPhysios } from '@/lib/data/dashboard';
import { requireRole } from '@/lib/data/scope';
import { listDoctorPatients } from '@/lib/patients/registry';
import { assignPatientAction } from './actions';

export default async function Page() {
  const user = await requireRole('doctor');

  const [patients, physios] = await Promise.all([
    listDoctorPatients(user.uid),
    getPhysios(),
  ]);

  return (
    <PatientsView
      role="doctor"
      patients={patients}
      physios={physios}
      manage={{ assign: assignPatientAction }}
    />
  );
}
```

- [ ] **Step 2: Strip the doctor actions**

In `src/app/dashboard/doctor/patients/actions.ts`: delete `approveRequestAction` and `rejectRequestAction` entirely, delete the now-unused `revalidatePatients` helper, and narrow the import to:

```ts
import { assignPhysioToPatient, RegistryError } from '@/lib/patients/registry';
```

Update the file's header comment, replacing "the dashboard accepts or declines their requests and assigns a physiotherapist" with "the dashboard assigns them a physiotherapist; admitting a patient is the physiotherapist's own screen".

- [ ] **Step 3: Strip the dashboard layout**

Replace the body of `src/app/dashboard/layout.tsx`'s component (keeping the file's header comment):

```tsx
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  // The marker stops the proxy sending a stale cookie straight back here.
  if (!user) redirect(signInExpiredUrl());

  const clinics = await getClinics();

  return (
    <DashboardChrome
      user={{
        uid: user.uid,
        email: user.email,
        role: user.role,
        name: user.name || user.email.split('@')[0],
      }}
      clinics={clinics}
    >
      {children}
    </DashboardChrome>
  );
}
```

Remove the now-unused imports `listJoinRequests` and `decideJoinRequestAction`.

- [ ] **Step 4: Delete the dead files**

```bash
git rm src/app/dashboard/request-actions.ts src/components/dashboard/NotificationBell.tsx
```

- [ ] **Step 5: Strip the chrome**

In `src/components/dashboard/DashboardChrome.tsx`, remove: the `NotificationBell` import (line 20), the `DecisionState, PendingRequest` type import (line 22), the `joinRequests` and `decideRequest` destructured props (lines 60-61), their two prop type lines (68, 70), and the `<NotificationBell ... />` element (line 343).

- [ ] **Step 6: Strip the registry**

In `src/lib/patients/registry.ts`, delete `listJoinRequests`, `approveRequest`, `rejectRequest` and the `setRequestStatus` helper they share. Keep `JOIN_STATUS`, `linkedUsers`, `listDoctorPatients`, `listPhysioPatients`, `getPatient` and `assignPhysioToPatient` — `listDoctorPatients` still filters on `JOIN_STATUS.approved`. Remove the now-unused `FieldValue` import if nothing else uses it. Update the header comment: the paragraph describing the doctor accepting requests now describes historical data only, so replace it with a note that these links are read, not written, and that admitting a patient now happens on the physiotherapist's dashboard.

- [ ] **Step 7: Strip PatientsView**

In `src/components/dashboard/views/patients.tsx`:
- remove the `requests` prop, its type, and the whole `{isDoctor && manage && requests.length > 0 && (...)}` block (lines 130-173)
- narrow `manage` to `{ assign: (patientUid: string, physioUid: string | null) => Promise<PatientActionState> }`
- remove the `Panel` and `UserPlus` imports if nothing else in the file uses them
- change the doctor `description` to `'Your patients, and the physiotherapist each one is assigned to.'`
- change the doctor `emptyMessage` to `'No patients yet. They join a physiotherapist with that physiotherapist\'s practice code.'`
- update the file's header comment to match

- [ ] **Step 8: Fix the overview copy**

In `src/components/dashboard/views/overview.tsx`, replace the doctor empty-state string:

```tsx
                : 'No patients yet. They join a physiotherapist with that physiotherapist\'s practice code.'}
```

- [ ] **Step 9: Typecheck, lint and build**

Run: `npx tsc --noEmit && npx eslint src && npx next build`
Expected: no errors. A `tsc` complaint about an unused import is the signal that Step 5 or 6 left something behind — remove it and re-run.

- [ ] **Step 10: Check the doctor dashboard**

With `npm run dev`, sign in as a doctor. Confirm: no bell in the header, `/dashboard/doctor/patients` shows the roster with the working physiotherapist dropdown and no join-requests panel, and `/dashboard/doctor` loads.

- [ ] **Step 11: Commit**

The working tree may hold unrelated edits (`src/app/(auth)/**`). Stage by path, never `git add -A`:

```bash
git add src/app/dashboard/doctor/patients/page.tsx \
        src/app/dashboard/doctor/patients/actions.ts \
        src/app/dashboard/layout.tsx \
        src/app/dashboard/request-actions.ts \
        src/components/dashboard/NotificationBell.tsx \
        src/components/dashboard/DashboardChrome.tsx \
        src/lib/patients/registry.ts \
        src/components/dashboard/views/patients.tsx \
        src/components/dashboard/views/overview.tsx
git commit -m "$(cat <<'EOF'
refactor: remove patient approval from the doctor

Admitting a patient is the physiotherapist's screen now. Deletes the
join-requests panel, the notification bell and the approve/reject
actions; physio assignment is unchanged.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 10: Document the contract change

**Files:**
- Modify: `docs/MOBILE_CONTRACT.md`
- Modify: `src/shared/joinCode.ts` (comment only)

**Interfaces:**
- Consumes: nothing.
- Produces: nothing.

- [ ] **Step 1: Update the contract**

In `docs/MOBILE_CONTRACT.md`, change the summary line to read:

```markdown
**Summary:** patients now join a **physiotherapist** with a practice code instead of a
doctor's id. The physio approves them. Nothing else in the app has to change.
```

In the "What changes for patients" table, change the `Code entered` row's "After" cell to:

```markdown
| Code entered | Doctor's `docID` | Physio's practice code, e.g. `SMA-REHAB-001` |
```

Then add this section immediately before "## Rules that apply to the app":

```markdown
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
2. If it matches `SMAREHAB<digits>`, rebuild the document id as `SMA-REHAB-` plus
   those digits padded to at least three (`1`, `01`, `001` and `0001` are all
   `SMA-REHAB-001`), then fetch `join_codes/{id}`.
3. Otherwise, if it is 6 characters from the old alphabet, fetch `join_codes/{input}`
   as today.
4. Otherwise, reject it.

Until this ships, a patient cannot join using a `SMA-REHAB-` code by typing it **or**
by scanning the QR — the QR deep-links the app with the same code the app would
reject. The dashboard, the QR and the `/join` landing page are already live.
```

- [ ] **Step 2: Cross-reference from the code**

In `src/shared/joinCode.ts`, append to the header comment, before the closing `*/`:

```
 * This module describes the WORKSPACE code only. Physiotherapist practice
 * codes (`SMA-REHAB-001`) are a different shape - see
 * `src/shared/physioCode.ts`. Both are ids in the same `join_codes`
 * collection, and `lookupCodeForLanding` tries both.
```

- [ ] **Step 3: Full verification**

Run: `npm test && npx tsc --noEmit && npx eslint src && npx next build`
Expected: 7 tests pass; no type errors; only the pre-existing `no-img-element` warnings; the build lists `/dashboard/physio` and `/join/[code]`.

- [ ] **Step 4: Commit**

```bash
git add docs/MOBILE_CONTRACT.md src/shared/joinCode.ts
git commit -m "$(cat <<'EOF'
docs: practice code format in the mobile contract

Spells out the two live code formats and what the app must change to
accept SMA-REHAB-001.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
)"
```

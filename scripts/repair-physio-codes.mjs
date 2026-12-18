/**
 * Make every physiotherapist's practice code unique again.
 *
 *   node scripts/repair-physio-codes.mjs            # dry run: prints the plan
 *   node scripts/repair-physio-codes.mjs --commit   # applies it
 *
 * Runs against whichever project .env points at, and prints it first.
 *
 * Why: codes used to be issued from the counter, checked only against
 * `join_codes`. A code set on a physio by hand had no `join_codes` document,
 * so the counter issued it a second time - two physios with SMA-REHAB-001,
 * and `join_codes/SMA-REHAB-001` pointing at the newer one, so the older
 * one's patients would join the wrong person.
 *
 * The repair:
 *  - Where physios share a code, whoever had it FIRST keeps it. A record with
 *    no `created_at` predates automatic issuing (it was made by hand), so it
 *    counts as first; otherwise the earliest `created_at` wins.
 *  - Everyone else gets the next free number (past every code in use).
 *  - Every code a physio holds gets a `join_codes` document pointing at that
 *    physio, with their name and practice, and active.
 *  - The counter moves past the highest code.
 *
 * A code that moves is a code patients may already have been given; the plan
 * names each one so the physio can be told.
 */

import { FieldPath, Timestamp, getFirestore } from 'firebase-admin/firestore';
import './lib/firebaseAdmin.mjs';
import {
  PHYSIO_CODE_PREFIX,
  formatPhysioCode,
  nextFreePhysioNumber,
  physioCodeNumber,
} from '../src/shared/physioCode.ts';
import { COUNTERS, JOIN_CODES, PHYSIOS, PHYSIO_CODE_COUNTER } from '../src/shared/collections.ts';

const db = getFirestore();
const commit = process.argv.includes('--commit');

console.log(`\n  Project: ${process.env.FIREBASE_PROJECT_ID}  (${commit ? 'COMMIT' : 'dry run'})\n`);

const physios = (await db.collection(PHYSIOS).get()).docs;
const end = `${PHYSIO_CODE_PREFIX}`;
const codeDocs = (
  await db.collection(JOIN_CODES).where(FieldPath.documentId(), '>=', PHYSIO_CODE_PREFIX).where(FieldPath.documentId(), '<', end).get()
).docs;
const counter = await db.collection(COUNTERS).doc(PHYSIO_CODE_COUNTER).get();

const nameOf = (p) => String(p.get('physio_name') || p.get('name') || p.id);
const createdAt = (p) => p.get('created_at')?.toMillis?.() ?? -Infinity; // hand-made: oldest

/* Who holds which code, oldest first within each code. */
const byCode = new Map();
for (const p of physios) {
  const code = String(p.get('join_code') ?? '');
  if (physioCodeNumber(code) === null) continue;
  if (!byCode.has(code)) byCode.set(code, []);
  byCode.get(code).push(p);
}
for (const holders of byCode.values()) holders.sort((a, b) => createdAt(a) - createdAt(b));

/* Every number in use stays taken while new ones are handed out. */
const taken = [...byCode.keys(), ...codeDocs.map((d) => d.id)];
const counterNext = typeof counter.get('next') === 'number' ? counter.get('next') : 1;

/** physio id -> the code it ends with. */
const finalCode = new Map();
const moves = [];
for (const [code, holders] of [...byCode.entries()].sort()) {
  const [keeper, ...rest] = holders;
  finalCode.set(keeper.id, code);
  for (const p of rest) {
    const fresh = formatPhysioCode(nextFreePhysioNumber(counterNext, taken));
    taken.push(fresh);
    finalCode.set(p.id, fresh);
    moves.push({ physio: p, from: code, to: fresh, keeper });
  }
}

/* Each code's join_codes document must point at its holder. */
const docById = new Map(codeDocs.map((d) => [d.id, d]));
const fixes = [];
for (const p of physios) {
  const code = finalCode.get(p.id);
  if (!code) continue;
  const doc = docById.get(code);
  const ok = doc && doc.get('physio_uid') === p.id && doc.get('active') !== false;
  if (!ok) fixes.push({ physio: p, code, why: !doc ? 'missing' : doc.get('physio_uid') !== p.id ? `points at ${doc.get('physio_name') || doc.get('physio_uid')}` : 'inactive' });
}

const newCounter = nextFreePhysioNumber(counterNext, taken);

if (!moves.length && !fixes.length && newCounter === counterNext) {
  console.log('  Every code is unique and points at its physio. Nothing to do.\n');
  process.exit(0);
}

for (const m of moves) {
  console.log(`  ${nameOf(m.physio)} (${m.physio.id.slice(0, 6)}…): ${m.from} -> ${m.to}   (${m.from} stays with ${nameOf(m.keeper)})`);
}
for (const f of fixes) {
  console.log(`  join_codes/${f.code} -> ${nameOf(f.physio)} (${f.physio.id.slice(0, 6)}…)   [was ${f.why}]`);
}
console.log(`  counter next: ${counterNext} -> ${newCounter}\n`);

if (!commit) {
  console.log('  Dry run only. Re-run with --commit to apply.\n');
  process.exit(0);
}

const batch = db.batch();
for (const m of moves) batch.set(m.physio.ref, { join_code: m.to }, { merge: true });
for (const f of fixes) {
  const p = f.physio;
  batch.set(
    db.collection(JOIN_CODES).doc(f.code),
    {
      physio_uid: p.id,
      workspace_id: String(p.get('workspace_id') ?? p.get('default_workspace_id') ?? ''),
      physio_name: nameOf(p),
      practice_name: String(p.get('physio_clinic') || ''),
      active: true,
      created_at: docById.get(f.code)?.get('created_at') ?? Timestamp.now(),
    },
    { merge: true }
  );
}
batch.set(db.collection(COUNTERS).doc(PHYSIO_CODE_COUNTER), { next: newCounter }, { merge: true });
await batch.commit();
console.log('  Applied.\n');

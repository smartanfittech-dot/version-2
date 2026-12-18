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
 *
 * The dry run is the pre-flight: it prints the `physio_name` and
 * `practice_name` each code document WOULD be given. Those names are
 * denormalised and never refreshed, so a blank one is permanent and is what
 * the patient is shown to confirm they have the right physiotherapist. Read
 * the dry run before passing --commit.
 *
 * The format and the collection names are imported from `src/shared` rather
 * than restated here - Node strips the TypeScript natively, and neither
 * module imports `server-only`, so there is nothing to duplicate and nothing
 * to drift.
 */

import { readFileSync } from 'node:fs';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { FieldPath, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { PHYSIO_CODE_PREFIX, formatPhysioCode, nextFreePhysioNumber } from '../src/shared/physioCode.ts';
import {
  COUNTERS,
  JOIN_CODES,
  PHYSIOS,
  PHYSIO_CODE_COUNTER,
  WORKSPACES,
} from '../src/shared/collections.ts';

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

/**
 * The names the code document gets, resolved the same way in both passes.
 *
 * `read` is `tx.get` inside the transaction and `db.getAll`'s plain `get`
 * during the dry run, so the two can never disagree about what would be
 * written. Kept identical to getOrIssuePhysioCode in
 * src/lib/patients/physioCodes.ts.
 */
async function resolveFields(physio, read) {
  const defaultWorkspaceId = String(physio.get('default_workspace_id') ?? '');
  const workspaceId = String(
    physio.get('workspace_id') ?? physio.get('default_workspace_id') ?? ''
  );
  const physioName = String(physio.get('physio_name') || physio.get('name') || '');

  let practiceName = String(physio.get('physio_clinic') || '');
  if (!practiceName && defaultWorkspaceId) {
    const workspace = await read(db.collection(WORKSPACES).doc(defaultWorkspaceId));
    practiceName = String(workspace.get('name') ?? '');
  }

  return { workspaceId, physioName, practiceName };
}

async function issue(physioRef) {
  return db.runTransaction(async (tx) => {
    const physio = await tx.get(physioRef);
    if (!physio.exists) {
      throw new Error(`physios/${physioRef.id} no longer exists`);
    }

    const existing = physio.get('join_code');
    if (typeof existing === 'string' && existing) return { code: existing, issued: false };

    const counterRef = db.collection(COUNTERS).doc(PHYSIO_CODE_COUNTER);
    const counter = await tx.get(counterRef);

    // Past every code already in use, on physios and on join_codes alike -
    // the same rule as getOrIssuePhysioCode, so the two never disagree.
    const end = `${PHYSIO_CODE_PREFIX}\uf8ff`;
    const holders = await tx.get(
      db.collection(PHYSIOS).where('join_code', '>=', PHYSIO_CODE_PREFIX).where('join_code', '<', end)
    );
    const codeDocs = await tx.get(
      db.collection(JOIN_CODES).where(FieldPath.documentId(), '>=', PHYSIO_CODE_PREFIX).where(FieldPath.documentId(), '<', end)
    );
    const taken = [...holders.docs.map((d) => String(d.get('join_code') ?? '')), ...codeDocs.docs.map((d) => d.id)];
    const raw = counter.get('next');
    const next = nextFreePhysioNumber(typeof raw === 'number' ? raw : 1, taken);
    const code = formatPhysioCode(next);

    const codeRef = db.collection(JOIN_CODES).doc(code);
    if ((await tx.get(codeRef)).exists) {
      throw new Error(`join code ${code} already taken - counter out of step`);
    }

    // Every read before any write, which Firestore requires.
    const fields = await resolveFields(physio, (ref) => tx.get(ref));

    tx.set(counterRef, { next: next + 1 }, { merge: true });
    tx.set(codeRef, {
      physio_uid: physioRef.id,
      workspace_id: fields.workspaceId,
      physio_name: fields.physioName,
      practice_name: fields.practiceName,
      active: true,
      created_at: Timestamp.now(),
    });
    tx.set(physioRef, { join_code: code }, { merge: true });

    return { code, issued: true };
  });
}

const snap = await db.collection(PHYSIOS).get();
console.log(`${snap.size} physiotherapist${snap.size === 1 ? '' : 's'}\n`);

let issued = 0;
let blanks = 0;
for (const doc of snap.docs) {
  const name = String(doc.get('physio_name') ?? doc.id);
  const existing = doc.get('join_code');

  if (typeof existing === 'string' && existing) {
    console.log(`  skip    ${existing.padEnd(16)} ${name}`);
    continue;
  }

  if (!commit) {
    /*
     * Show exactly what the code document would carry. These names are what
     * /join renders and what the app asks the patient to confirm, and nothing
     * ever refreshes them - so a blank written here is blank forever.
     */
    const fields = await resolveFields(doc, (ref) => ref.get());
    console.log(`  would issue           ${doc.id}`);
    console.log(`      physio_name       ${fields.physioName || '(EMPTY)'}`);
    console.log(`      practice_name     ${fields.practiceName || '(EMPTY)'}`);
    console.log(`      workspace_id      ${fields.workspaceId || '(empty)'}`);

    if (!fields.physioName || !fields.practiceName) {
      blanks += 1;
      const missing = [
        !fields.physioName ? 'physio_name' : null,
        !fields.practiceName ? 'practice_name' : null,
      ]
        .filter(Boolean)
        .join(' and ');
      console.log(
        `      !! WARNING          ${missing} would be written EMPTY and is never refreshed.`
      );
      console.log(
        `                          Fill physio_name / physio_clinic on physios/${doc.id} first.`
      );
    }
    console.log('');
    issued += 1;
    continue;
  }

  let result;
  try {
    result = await issue(doc.ref);
  } catch (error) {
    console.error(`\n  FAILED on ${doc.id} (${name}): ${error.message}`);
    console.error('  Nothing after this point was issued. Re-running is safe.');
    throw error;
  }
  console.log(`  issued  ${result.code.padEnd(16)} ${name}`);
  issued += 1;
}

console.log(
  commit
    ? `\n${issued} issued.`
    : `\n${issued} to issue. Dry run - pass --commit to write.`
);

if (!commit && blanks > 0) {
  console.log(
    `\n${blanks} of them would be given a blank name. That is what the patient is\n` +
      'shown to confirm they have the right physiotherapist, and nothing ever\n' +
      'refreshes it. Fix the physios records before running with --commit.'
  );
}

process.exit(0);

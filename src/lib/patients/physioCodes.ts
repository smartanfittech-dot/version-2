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

import { FieldPath, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import {
  COUNTERS,
  JOIN_CODES,
  PHYSIOS,
  PHYSIO_CODE_COUNTER,
  WORKSPACES,
} from '@/shared/collections';
import { isValidJoinCode, normaliseJoinCode } from '@/shared/joinCode';
import {
  PHYSIO_CODE_PREFIX,
  canonicalPhysioCode,
  formatPhysioCode,
  nextFreePhysioNumber,
} from '@/shared/physioCode';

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

    /*
     * Every code already in use, from both places one is recorded - the
     * physios that hold one, and the join_codes documents - so the new code
     * is unique against both even when they have drifted apart (a code set by
     * hand, a counter reset, records copied between projects). Read inside
     * the transaction, so two invitations accepted at once cannot both take
     * the same number: Firestore retries the later one against the earlier's
     * write. Both are ranges on a single field, which every collection is
     * indexed on already.
     */
    const end = `${PHYSIO_CODE_PREFIX}\uf8ff`;
    const [holders, codeDocs] = await Promise.all([
      tx.get(
        adminDb
          .collection(PHYSIOS)
          .where('join_code', '>=', PHYSIO_CODE_PREFIX)
          .where('join_code', '<', end)
          .select('join_code')
      ),
      tx.get(
        adminDb
          .collection(JOIN_CODES)
          .where(FieldPath.documentId(), '>=', PHYSIO_CODE_PREFIX)
          .where(FieldPath.documentId(), '<', end)
          .select()
      ),
    ]);
    const taken = [
      ...holders.docs.map((d) => String(d.get('join_code') ?? '')),
      ...codeDocs.docs.map((d) => d.id),
    ];

    const raw = counter.get('next');
    const next = nextFreePhysioNumber(typeof raw === 'number' ? raw : 1, taken);
    const code = formatPhysioCode(next);

    // Free by construction; checked anyway, so a code is never overwritten.
    const codeRef = adminDb.collection(JOIN_CODES).doc(code);
    if ((await tx.get(codeRef)).exists) {
      throw new PhysioCodeError(`Join code ${code} is already taken.`);
    }

    /*
     * The names are denormalised onto the code document and never refreshed,
     * so a blank one here is permanent - and it is what /join renders and
     * what the app shows the patient to confirm they have the right person.
     * A confirmation step that names nobody confirms nothing, so every field
     * falls back through the names a physio record actually carries.
     *
     * `workspace_id` is the field the v2 signup writes as
     * `default_workspace_id`; no physio record has ever had `workspace_id`.
     * Empty when they have neither, which is safe against the
     * firestore.rules check comparing it to the request's field: '' == ''.
     *
     * The workspace read happens HERE, before the writes below, because
     * Firestore requires every read in a transaction to precede every write.
     */
    const defaultWorkspaceId = String(physio.get('default_workspace_id') ?? '');
    const workspaceId = String(
      physio.get('workspace_id') ?? physio.get('default_workspace_id') ?? ''
    );
    const physioName = String(physio.get('physio_name') || physio.get('name') || '');

    let practiceName = String(physio.get('physio_clinic') || '');
    if (!practiceName && defaultWorkspaceId) {
      const workspace = await tx.get(adminDb.collection(WORKSPACES).doc(defaultWorkspaceId));
      practiceName = String(workspace.get('name') ?? '');
    }

    tx.set(counterRef, { next: next + 1 }, { merge: true });
    tx.set(codeRef, {
      physio_uid: physioUid,
      workspace_id: workspaceId,
      physio_name: physioName,
      practice_name: practiceName,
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
  /*
   * Both shapes are VALIDATED before they become a candidate, not merely
   * tidied. `normaliseJoinCode` only uppercases and strips spacing, so
   * without `isValidJoinCode` every piece of junk in a public, force-dynamic
   * URL bought an unauthenticated Firestore read.
   *
   * The '/' and empty-string guard stays: a document id may not contain '/',
   * which would make `.doc()` resolve to an invalid (even-segment) path and
   * throw rather than return null.
   */
  const candidates = [
    canonicalPhysioCode(raw),
    isValidJoinCode(raw) ? normaliseJoinCode(raw) : null,
  ].filter((id): id is string => !!id && !id.includes('/'));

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

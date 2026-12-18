/**
 * Rehab phase 1 (Reminder) - which patients a physio has in Reminder.
 *
 * There is no separate collection for this any more: Reminder membership is
 * the same `physios[]` entry on `users/{uid}` the full dashboard's caseload
 * uses, with `access` including 'reminder' (see `src/shared/physioMembership.ts`
 * for the `full` | `reminder` | `both` rule). A patient arrives by joining
 * with the physio's Reminder code (see joinCodes.ts), by the physio adding
 * them with a verified phone number and their details
 * (`addReminderPatientByPhone`), or because they're on the physio's main
 * caseload: the Reminder page (src/app/dashboard/physio/reminder/page.tsx)
 * grants every caseload patient 'reminder' access too on each visit, so
 * there is no separate opt-in step. The reverse holds too: a physio with
 * both apps who adds or approves someone in Reminder also grants them 'full'
 * access, landing them on the main caseload.
 */

import 'server-only';

import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { USERS } from '@/shared/collections';
import { accessOf, isPhysioPatient, isReminderMember, mergeAccess, type LinkAccess } from '@/shared/physioMembership';
import { JOIN_STATUS } from '@/shared/status';
import { canUseFull } from '@/shared/physioAccess';
import { getPhysioAccess } from '@/lib/physios/access';
import { linkedPhysioDocs } from '@/lib/patients/registry';
import {
  GENDERS,
  linkPatientMinimal,
  linkPatientToPhysio,
  validateDetails,
  verifiedPhone,
  type Gender,
  type NewPatientDetails,
  type VerifiedPatient,
} from '@/lib/patients/physioAddPatient';

export class ReminderPatientError extends Error {}

export const reminderPatientId = (physioUid: string, patientUid: string) => `${physioUid}_${patientUid}`;

export interface ReminderPatient {
  uid: string;
  name: string;
  phone: string;
  source: ReminderSource;
  addedAt: string | null;
}

export type ReminderSource = 'join_code' | 'caseload' | 'phone';
const sourceOf = (v: unknown): ReminderSource => (v === 'join_code' || v === 'phone' ? v : 'caseload');

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

interface LinkLike {
  physio_uid?: unknown;
  status?: unknown;
  access?: unknown;
  source?: unknown;
  requested_at?: unknown;
}

function linksOf(data: Record<string, unknown>): LinkLike[] {
  return Array.isArray(data.physios) ? (data.physios as LinkLike[]) : [];
}

function toReminderPatient(uid: string, data: Record<string, unknown>, link: LinkLike): ReminderPatient {
  const at = link.requested_at;
  return {
    uid,
    name: text(data.name) || text(data.email),
    phone: text(data.phone),
    source: sourceOf(link.source),
    addedAt: at instanceof Timestamp ? at.toDate().toISOString() : null,
  };
}

/** This physio's Reminder patients, newest first. */
export async function listReminderPatients(physioUid: string): Promise<ReminderPatient[]> {
  const docs = await linkedPhysioDocs(physioUid);
  const rows: ReminderPatient[] = [];
  for (const doc of docs) {
    const data = doc.data();
    if (!isReminderMember(data, physioUid)) continue;
    const link = linksOf(data).find((l) => l.physio_uid === physioUid);
    if (link) rows.push(toReminderPatient(doc.id, data, link));
  }
  return rows.sort((a, b) => (b.addedAt ?? '').localeCompare(a.addedAt ?? ''));
}

export async function getReminderPatient(physioUid: string, patientUid: string): Promise<ReminderPatient | null> {
  if (!patientUid || patientUid.includes('/')) return null;
  const doc = await adminDb.collection(USERS).doc(patientUid).get();
  if (!doc.exists) return null;
  const data = doc.data() ?? {};
  if (!isReminderMember(data, physioUid)) return null;
  const link = linksOf(data).find((l) => l.physio_uid === physioUid);
  return link ? toReminderPatient(patientUid, data, link) : null;
}

export async function isReminderPatient(physioUid: string, patientUid: string): Promise<boolean> {
  return (await getReminderPatient(physioUid, patientUid)) !== null;
}

/** Bring patients already on this physio's caseload into Reminder. */
export async function addReminderPatients(physioUid: string, patientUids: string[]): Promise<number> {
  const uids = [...new Set(patientUids.filter((u) => typeof u === 'string' && u && !u.includes('/')))];
  if (!uids.length) throw new ReminderPatientError('Choose at least one patient.');

  const docs = await adminDb.getAll(...uids.map((u) => adminDb.collection(USERS).doc(u)));
  const batch = adminDb.batch();
  const now = Timestamp.now();
  for (const doc of docs) {
    const data = doc.data() ?? {};
    if (!doc.exists || !isPhysioPatient(data, physioUid)) {
      throw new ReminderPatientError('Only patients on your caseload can be added.');
    }
    const links = linksOf(data);
    const existing = links.find((l) => l.physio_uid === physioUid);
    const link: LinkLike = {
      ...existing,
      physio_uid: physioUid,
      status: JOIN_STATUS.approved,
      access: mergeAccess(accessOf(existing as { access?: LinkAccess } | undefined), 'reminder'),
      source: existing?.source ?? 'caseload',
    };
    const physios = existing
      ? links.map((l) => (l.physio_uid === physioUid ? link : l))
      : [...links, { ...link, requested_at: now }];
    batch.set(doc.ref, { physios, updated_at: now }, { merge: true });
  }
  await batch.commit();
  return docs.length;
}

/**
 * For a physio with both apps: every Reminder-only patient also gets full
 * access, landing them on the main caseload too.
 */
export async function promoteReminderPatientsToFull(physioUid: string): Promise<void> {
  const docs = await linkedPhysioDocs(physioUid);
  const batch = adminDb.batch();
  let changed = false;
  const now = Timestamp.now();

  for (const doc of docs) {
    const data = doc.data();
    const links = linksOf(data);
    const link = links.find((l) => l.physio_uid === physioUid);
    if (!link || link.status !== JOIN_STATUS.approved || accessOf(link as { access?: LinkAccess }) !== 'reminder') continue;
    changed = true;
    const physios = links.map((l) => (l.physio_uid === physioUid ? { ...l, access: 'both' } : l));
    batch.set(doc.ref, { physios, updated_at: now }, { merge: true });
  }

  if (changed) await batch.commit();
}

/** Takes the patient out of Reminder. Full-dashboard access, if any, is kept. */
export async function removeReminderPatient(physioUid: string, patientUid: string): Promise<void> {
  if (!patientUid || patientUid.includes('/')) return;
  const ref = adminDb.collection(USERS).doc(patientUid);

  await adminDb.runTransaction(async (tx) => {
    const doc = await tx.get(ref);
    if (!doc.exists) return;
    const data = doc.data() ?? {};
    const links = linksOf(data);
    const link = links.find((l) => l.physio_uid === physioUid);
    if (!link) return;

    const access = accessOf(link as { access?: LinkAccess });
    if (access === 'full') return; // already not in Reminder

    const physios =
      access === 'both'
        ? links.map((l) => (l.physio_uid === physioUid ? { ...l, access: 'full' } : l))
        : links.filter((l) => l.physio_uid !== physioUid);

    tx.set(ref, { physios, updated_at: Timestamp.now() }, { merge: true });
  });
}

/* ---------- adding by verified phone, as the full dashboard's Add patient ---------- */

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

/**
 * After the phone code: what is already known for this number, to prefill
 * the form, from their `users` profile.
 */
export async function lookupReminderPatientByPhone(physioUid: string, idToken: string): Promise<VerifiedPatient> {
  const { uid, phone } = await verifiedPhone(idToken);
  const doc = await adminDb.collection(USERS).doc(uid).get();
  if (!doc.exists) return { phone, existing: null, alreadyYours: false };

  const data = doc.data() ?? {};
  const gender = str(data.gender)?.toLowerCase();

  return {
    phone,
    existing: {
      name: str(data.name),
      dateOfBirth: str(data.date_of_birth),
      email: str(data.email),
      gender: GENDERS.includes(gender as Gender) ? (gender as Gender) : undefined,
      heightCm: num(data.height_cm),
      weightKg: num(data.weight_kg),
    },
    alreadyYours: isReminderMember(data, physioUid),
  };
}

/**
 * Add a patient to this physio's Reminder with a verified phone and their
 * details, and close a waiting Reminder join request from the same patient,
 * if any. For a physio with both apps (`app_access` 'both'), the patient is
 * also linked onto the full dashboard's caseload the same way the full Add
 * patient flow would, in the same write - see `linkPatientToPhysio`.
 */
export async function addReminderPatientByPhone(
  physioUid: string,
  idToken: string,
  details: NewPatientDetails
): Promise<string> {
  const d = validateDetails(details);
  const { uid, phone } = await verifiedPhone(idToken);
  const access: LinkAccess = canUseFull(await getPhysioAccess(physioUid)) ? 'both' : 'reminder';
  await linkPatientToPhysio(physioUid, uid, phone, d, access, 'phone');

  const reqRef = adminDb.collection('phase1_join_requests').doc(reminderPatientId(physioUid, uid));
  const req = await reqRef.get();
  if (req.exists && req.get('status') === JOIN_STATUS.pending) {
    await reqRef.update({ status: JOIN_STATUS.approved, decided_at: Timestamp.now() });
  }

  return uid;
}

/**
 * Approve a Reminder join request: only name and phone are known (no date of
 * birth, email, height or weight), so this cannot go through
 * `linkPatientToPhysio`. Grants 'both' for a physio with the full dashboard
 * too, same as the phone flow above.
 */
export async function linkReminderJoin(physioUid: string, uid: string, phone: string, name: string): Promise<void> {
  const access: LinkAccess = canUseFull(await getPhysioAccess(physioUid)) ? 'both' : 'reminder';
  await linkPatientMinimal(physioUid, uid, phone, name, access, 'join_code');
}

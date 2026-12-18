/**
 * Smartan Rehab - Patient registry
 *
 * Patients live in /users, written by the patient mobile app and keyed by the
 * Firebase Auth uid. The dashboard reads that collection rather than keeping a
 * second copy, and adds only the fields it owns (the assigned physiotherapist).
 *
 * Version 1 patients reached a doctor by entering that doctor's docID in the
 * app, which appended to `doctors`:
 *
 *   { doc_id, doctor_uid, requested_at, status }
 *
 * where status is 2 pending, 0 approved, -1 rejected. Those links are read
 * here, never written: a patient now joins a physiotherapist with that
 * physiotherapist's practice code and is admitted from their dashboard. Only
 * links already at `approved` appear on a doctor's patient list.
 */

import 'server-only';

import { Timestamp, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { JOIN_STATUS } from '@/shared/status';
import { NOT_ASSESSED } from '@/shared/patient';
import { currentPhysioUid, isPhysioPatient } from '@/shared/physioMembership';

export const USERS = 'users';

export class RegistryError extends Error {}

export interface RegistryPatient {
  /** The patient's Auth uid, and their /users document id. */
  uid: string;
  name: string;
  email: string;
  condition: string;
  heightCm: number | null;
  weightKg: number | null;
  /** The physiotherapist they are assigned to, or null. */
  physioUid: string | null;
  /** Their standing with the doctor who asked: 2 pending, 0 approved, -1 rejected. */
  status: number;
  requestedAt: string | null;
}

interface DoctorLink {
  doc_id?: string;
  doctor_uid?: string;
  status?: number;
  requested_at?: { toDate?: () => Date };
}

function linkFor(data: Record<string, unknown>, doctorUid: string): DoctorLink | null {
  const links = Array.isArray(data.doctors) ? (data.doctors as DoctorLink[]) : [];
  return links.find((l) => l.doctor_uid === doctorUid) ?? null;
}

function toPatient(
  id: string,
  data: Record<string, unknown>,
  link: DoctorLink | null
): RegistryPatient {
  const num = (v: unknown) => (typeof v === 'number' ? v : null);

  return {
    uid: id,
    name: String(data.name ?? data.email ?? id),
    email: String(data.email ?? ''),
    condition: typeof data.condition === 'string' && data.condition ? data.condition : NOT_ASSESSED,
    heightCm: num(data.height_cm),
    weightKg: num(data.weight_kg),
    // Photos aren't a Firestore field - see src/lib/patients/photo.ts, which
    // reads them from Storage separately wherever a page wants them shown.
    physioUid: currentPhysioUid(data),
    status: typeof link?.status === 'number' ? link.status : JOIN_STATUS.pending,
    requestedAt: link?.requested_at?.toDate ? link.requested_at.toDate().toISOString() : null,
  };
}

/**
 * Every /users record linked to this doctor, at any status.
 *
 * The whole collection is read and filtered in memory. `doctors` is an array
 * of maps, so Firestore cannot query inside it by doctor and status - only an
 * exact whole-map match. At this size that is fine; if the patient base grows,
 * have the app maintain a `doctor_uids` array for every status and this
 * becomes an `array-contains` query instead of a scan.
 */
async function linkedUsers(doctorUid: string) {
  const snap = await adminDb.collection(USERS).get();

  return snap.docs.flatMap((doc) => {
    const data = doc.data();
    const link = linkFor(data, doctorUid);
    return link ? [{ id: doc.id, data, link }] : [];
  });
}

/** Patients this doctor has accepted. */
export async function listDoctorPatients(doctorUid: string): Promise<RegistryPatient[]> {
  const rows = await linkedUsers(doctorUid);

  return rows
    .filter(({ link }) => link.status === JOIN_STATUS.approved)
    .map(({ id, data, link }) => toPatient(id, data, link))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Every `users` document with any link to this physiotherapist, whatever its
 * status or access - full dashboard, Reminder, or a pending/rejected request.
 *
 * Two queries, issued together, because the two generations of patient are
 * found differently: a patient who joined with a code by `physio_uids`, one
 * assigned before codes existed by `physio_uid`. Both use automatic
 * single-field indexes. Callers hold the result to whichever rule they need -
 * `isPhysioPatient` for the caseload, `isReminderMember` for Reminder - since
 * either query alone also matches patients who are not on either (a pending
 * request, a reassignment).
 */
export async function linkedPhysioDocs(physioUid: string): Promise<QueryDocumentSnapshot[]> {
  const users = adminDb.collection(USERS);
  const [viaCode, assigned] = await Promise.all([
    users.where('physio_uids', 'array-contains', physioUid).get(),
    users.where('physio_uid', '==', physioUid).get(),
  ]);

  const byId = new Map([...viaCode.docs, ...assigned.docs].map((d) => [d.id, d]));
  return [...byId.values()];
}

/**
 * The `users` documents on one physiotherapist's caseload - the rule itself is
 * `isPhysioPatient` in `src/shared/physioMembership.ts`.
 */
export async function physioPatientDocs(physioUid: string): Promise<QueryDocumentSnapshot[]> {
  const docs = await linkedPhysioDocs(physioUid);
  return docs.filter((d) => isPhysioPatient(d.data(), physioUid));
}

/** Patients assigned to one physiotherapist, across every doctor. */
export async function listPhysioPatients(physioUid: string): Promise<RegistryPatient[]> {
  const docs = await physioPatientDocs(physioUid);

  return docs
    .map((doc) => toPatient(doc.id, doc.data(), null))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function getPatient(uid: string): Promise<RegistryPatient | null> {
  const doc = await adminDb.collection(USERS).doc(uid).get();
  return doc.exists ? toPatient(doc.id, doc.data() ?? {}, null) : null;
}

/**
 * Assign a patient to a physiotherapist.
 *
 * Only a doctor the patient has been approved under may do this, so one
 * doctor cannot reassign another's patient.
 */
export async function assignPhysioToPatient(
  doctorUid: string,
  patientUid: string,
  physioUid: string | null
): Promise<string> {
  const ref = adminDb.collection(USERS).doc(patientUid);
  const doc = await ref.get();
  if (!doc.exists) throw new RegistryError('That patient no longer exists.');

  const data = doc.data() ?? {};
  const link = linkFor(data, doctorUid);
  if (!link || link.status !== JOIN_STATUS.approved) {
    throw new RegistryError('That patient no longer exists.');
  }

  if (physioUid) {
    const physio = await adminDb.collection('physios').doc(physioUid).get();
    // A dangling id would hide the patient from every caseload.
    if (!physio.exists) throw new RegistryError('That physiotherapist no longer exists.');
  }

  await ref.set({ physio_uid: physioUid, updated_at: Timestamp.now() }, { merge: true });

  return physioUid ? String((await adminDb.collection('physios').doc(physioUid).get()).data()?.physio_name ?? '') : '';
}

/**
 * Smartan Rehab - a physiotherapist adding a patient themselves.
 *
 * The physio types the patient's phone number, the patient reads back the
 * one-time code Firebase texted them, and the physio fills in their profile.
 * Firebase phone sign-in runs in the browser on a SEPARATE app instance (see
 * `AddPatientView`), so the physio's own session is untouched; what reaches us
 * is the patient's ID token, which proves the number was verified and names
 * the Auth uid the patient will have when they sign in to the app with that
 * number.
 *
 * The profile goes on `users/{uid}`, the same document the app owns, with an
 * entry in `physios` that is already approved (status 0): the physio is the
 * one asking, so there is nothing to wait for. The status only changes later,
 * if the patient leaves the rehab.
 *
 * As in `physioOnboarding.ts`, the `physios` array is rewritten inside a
 * transaction so an entry the app appended a moment earlier is not lost.
 */

import 'server-only';

import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { USERS } from '@/shared/collections';
import { JOIN_STATUS } from '@/shared/status';
import { mergeAccess, type LinkAccess } from '@/shared/physioMembership';
import { canUseReminder } from '@/shared/physioAccess';
import { getPhysioAccess } from '@/lib/physios/access';
import { getOrIssuePhysioCode } from '@/lib/patients/physioCodes';

export class AddPatientError extends Error {}

/** How long after the code was entered the verification still counts. */
const MAX_VERIFICATION_AGE_SECONDS = 30 * 60;

export const GENDERS = ['male', 'female', 'other'] as const;
export type Gender = (typeof GENDERS)[number];

export interface NewPatientDetails {
  name: string;
  /** YYYY-MM-DD */
  dateOfBirth: string;
  email: string;
  gender: Gender;
  heightCm: number;
  weightKg: number;
}

/** What is already on file for this number, to prefill the form. */
export interface VerifiedPatient {
  phone: string;
  existing: Partial<NewPatientDetails> | null;
  /** Already approved on this physio's caseload. */
  alreadyYours: boolean;
}

interface PhysioLink {
  physio_uid?: string;
  status?: number;
  join_code?: string;
  requested_at?: unknown;
  access?: LinkAccess;
  source?: string;
}

/** The patient's uid and number, from a phone sign-in ID token. */
export async function verifiedPhone(idToken: string): Promise<{ uid: string; phone: string }> {
  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(idToken);
  } catch {
    throw new AddPatientError('That verification has expired. Please send a new code.');
  }

  const phone = decoded.phone_number;
  if (decoded.firebase?.sign_in_provider !== 'phone' || !phone) {
    throw new AddPatientError('That number was not verified. Please send a new code.');
  }
  if (Date.now() / 1000 - decoded.auth_time > MAX_VERIFICATION_AGE_SECONDS) {
    throw new AddPatientError('That verification has expired. Please send a new code.');
  }
  return { uid: decoded.uid, phone };
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v ? v : undefined;
}

function num(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

export async function lookupVerifiedPatient(
  physioUid: string,
  idToken: string
): Promise<VerifiedPatient> {
  const { uid, phone } = await verifiedPhone(idToken);
  const doc = await adminDb.collection(USERS).doc(uid).get();
  if (!doc.exists) return { phone, existing: null, alreadyYours: false };

  const data = doc.data() ?? {};
  const gender = str(data.gender)?.toLowerCase();
  const links = Array.isArray(data.physios) ? (data.physios as PhysioLink[]) : [];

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
    alreadyYours: links.some(
      (l) => l.physio_uid === physioUid && l.status === JOIN_STATUS.approved
    ),
  };
}

/** Throws AddPatientError naming the first field that is wrong. */
export function validateDetails(d: NewPatientDetails): NewPatientDetails {
  const name = d.name.trim();
  const email = d.email.trim().toLowerCase();
  if (!name) throw new AddPatientError('Enter the patient\'s name.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.dateOfBirth) || Number.isNaN(Date.parse(d.dateOfBirth))) {
    throw new AddPatientError('Enter a valid date of birth.');
  }
  if (new Date(d.dateOfBirth) > new Date()) {
    throw new AddPatientError('Date of birth cannot be in the future.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AddPatientError('Enter a valid email address.');
  }
  if (!GENDERS.includes(d.gender)) throw new AddPatientError('Choose a gender.');
  if (!(d.heightCm >= 30 && d.heightCm <= 260)) {
    throw new AddPatientError('Height must be between 30 and 260 cm.');
  }
  if (!(d.weightKg >= 2 && d.weightKg <= 400)) {
    throw new AddPatientError('Weight must be between 2 and 400 kg.');
  }
  return { ...d, name, email };
}

/**
 * Write the patient's profile onto `users/{uid}` and an approved link to this
 * physio - the same write whether it comes from the full dashboard's Add
 * patient or (for a physio with Reminder too) Reminder's. Factored out so a
 * patient added in Reminder can also land on the physio's full caseload
 * without duplicating this transaction.
 *
 * `access` is what this add alone grants; if the physio already has an entry
 * here with different access (e.g. Reminder-only, now adding the same
 * patient from the full dashboard), the two combine into 'both' rather than
 * one overwriting the other - see `mergeAccess`.
 */
export async function linkPatientToPhysio(
  physioUid: string,
  uid: string,
  phone: string,
  d: NewPatientDetails,
  access: LinkAccess = 'full',
  source?: string
): Promise<void> {
  const joinCode = await getOrIssuePhysioCode(physioUid);
  const ref = adminDb.collection(USERS).doc(uid);

  await adminDb.runTransaction(async (tx) => {
    const doc = await tx.get(ref);
    const data = doc.data() ?? {};
    const links = Array.isArray(data.physios) ? (data.physios as PhysioLink[]) : [];
    const existing = links.find((l) => l.physio_uid === physioUid);
    const now = Timestamp.now();

    // Added by the physio, so approved from the start - never pending.
    const link: PhysioLink = {
      physio_uid: physioUid,
      join_code: joinCode,
      status: JOIN_STATUS.approved,
      requested_at: now,
      access: mergeAccess(existing?.access, access),
      ...((source ?? existing?.source) !== undefined ? { source: source ?? existing?.source } : {}),
    };
    const physios = existing
      ? links.map((l) => (l.physio_uid === physioUid ? { ...l, ...link } : l))
      : [...links, link];

    tx.set(
      ref,
      {
        name: d.name,
        date_of_birth: d.dateOfBirth,
        email: d.email,
        gender: d.gender,
        height_cm: d.heightCm,
        weight_kg: d.weightKg,
        phone,
        physios,
        physio_uids: FieldValue.arrayUnion(physioUid),
        updated_at: now,
        ...(doc.exists ? {} : { created_at: now }),
      },
      { merge: true }
    );
  });
}

/**
 * Add an approved link without the rest of the profile, for a patient whose
 * name and phone are all that is known yet (joining Reminder with a code
 * gives no date of birth, email, height or weight). Leaves any profile
 * already on the document alone; only fills `name`/`phone` for a brand-new
 * one. Access combines with whatever the physio already had, as above.
 */
export async function linkPatientMinimal(
  physioUid: string,
  uid: string,
  phone: string,
  name: string,
  access: LinkAccess,
  source?: string
): Promise<void> {
  const joinCode = await getOrIssuePhysioCode(physioUid);
  const ref = adminDb.collection(USERS).doc(uid);

  await adminDb.runTransaction(async (tx) => {
    const doc = await tx.get(ref);
    const data = doc.data() ?? {};
    const links = Array.isArray(data.physios) ? (data.physios as PhysioLink[]) : [];
    const existing = links.find((l) => l.physio_uid === physioUid);
    const now = Timestamp.now();

    const link: PhysioLink = {
      physio_uid: physioUid,
      join_code: joinCode,
      status: JOIN_STATUS.approved,
      requested_at: now,
      access: mergeAccess(existing?.access, access),
      ...((source ?? existing?.source) !== undefined ? { source: source ?? existing?.source } : {}),
    };
    const physios = existing
      ? links.map((l) => (l.physio_uid === physioUid ? { ...l, ...link } : l))
      : [...links, link];

    tx.set(
      ref,
      {
        ...(doc.exists ? {} : { name, phone, created_at: now }),
        physios,
        physio_uids: FieldValue.arrayUnion(physioUid),
        updated_at: now,
      },
      { merge: true }
    );
  });
}

/** Write the profile and the approved link. Returns the patient's uid. */
export async function addPatientForPhysio(
  physioUid: string,
  idToken: string,
  details: NewPatientDetails
): Promise<string> {
  const d = validateDetails(details);
  const { uid, phone } = await verifiedPhone(idToken);
  const access: LinkAccess = canUseReminder(await getPhysioAccess(physioUid)) ? 'both' : 'full';
  await linkPatientToPhysio(physioUid, uid, phone, d, access);
  return uid;
}

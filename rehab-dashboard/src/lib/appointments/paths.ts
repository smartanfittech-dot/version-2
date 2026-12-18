/**
 * Where appointments live: under the patient they are for.
 *
 *   users/{patientUid}/appointments/{appointmentId}
 *
 * There is no top-level appointments collection - the old one from before
 * this move was deleted once scripts/migrate-appointments-to-users.mjs
 * verified every document had a matching copy here. A patient's own visits
 * are a plain subcollection read; anything across patients - a physio's
 * calendar, a clash check, the reminder jobs - is a collection-group query
 * over every patient's `appointments`, served by the COLLECTION_GROUP
 * indexes in firestore.indexes.json.
 *
 * Each document also carries its own id as `appointmentId`, because a
 * collection-group query cannot look a document up by id alone. That is what
 * lets callers keep passing just the appointment id.
 */

import 'server-only';

import { adminDb } from '@/lib/firebase/admin';
import { USERS } from '@/shared/collections';

/** The subcollection name, under each patient's users document. */
export const APPOINTMENTS = 'appointments';

type Doc = FirebaseFirestore.DocumentSnapshot | FirebaseFirestore.QueryDocumentSnapshot;

/** One patient's appointments. */
export function patientAppointments(patientUid: string) {
  return adminDb.collection(USERS).doc(patientUid).collection(APPOINTMENTS);
}

/** Every patient's appointments, for queries across patients. */
export function allAppointments() {
  return adminDb.collectionGroup(APPOINTMENTS);
}

/**
 * Whether a document is a patient's appointment. A collection group matches
 * EVERY collection named `appointments`, so cross-patient results pass
 * through this - defensive now that the old top-level collection is gone,
 * in case anything is ever written there again by mistake.
 */
export function isPatientAppointment(doc: Doc): boolean {
  return doc.ref.parent.parent?.parent.id === USERS;
}

/** The patient's-appointment documents of a query result. */
export function patientDocs(snapshot: FirebaseFirestore.QuerySnapshot) {
  return snapshot.docs.filter(isPatientAppointment);
}

/** An appointment's document, found by id alone; null when there is none. */
export async function findAppointmentRef(
  appointmentId: string
): Promise<FirebaseFirestore.DocumentReference | null> {
  if (!appointmentId) return null;
  const snapshot = await allAppointments().where('appointmentId', '==', appointmentId).get();
  return patientDocs(snapshot)[0]?.ref ?? null;
}

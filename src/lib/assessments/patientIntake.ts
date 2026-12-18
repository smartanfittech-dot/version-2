/**
 * Patient Intake Forms
 * Stored in users/{patientUid}/intake_forms subcollection
 * Contains both patient-filled basic info and physio-completed assessment data.
 */

import 'server-only';

import { adminDb } from '@/lib/firebase/admin';
import { Timestamp } from 'firebase-admin/firestore';
import { awaitingPlan, isRecord, type AssessmentSave, type ConditionAssessment, type MedicalHistory, type PatientInformation } from './schema';

export interface PatientIntakeForm {
  id: string;
  appointmentId: string;
  appointmentDate: string; // YYYY-MM-DD
  physioUid: string;

  // Patient fills basic info (via mobile app)
  patientInfo: Partial<PatientInformation>;

  // Physio fills during appointment
  medicalHistory?: Partial<MedicalHistory>;
  /** One per injury, in the order they were added - the documents under the form. */
  conditions: ConditionAssessment[];

  status: 'pending' | 'submitted' | 'completed' | 'draft';
  createdAt: Timestamp;
  submittedAt: Timestamp | null;
  updatedAt?: Timestamp;
  createdBy?: string; // Physio UID who created/completed the assessment
}

const formRef = (patientUid: string, formId: string) =>
  adminDb.collection('users').doc(patientUid).collection('intake_forms').doc(formId);

/** In the order they were added. A document without `createdAt` is not returned. */
const conditionsOf = (form: FirebaseFirestore.DocumentReference) =>
  form.collection('conditions').orderBy('createdAt');

function toCondition(id: string, d: FirebaseFirestore.DocumentData): ConditionAssessment {
  return {
    id,
    condition: d.condition ?? '',
    injuredSide: d.injuredSide ?? null,
    injuredJoint: d.injuredJoint ?? null,
    assessmentDate: d.assessmentDate,
    status: d.status === 'completed' ? 'completed' : 'draft',
    painAssessment: d.painAssessment ?? {},
    painDiagram: d.painDiagram ?? [],
    physicalExam: d.physicalExam ?? {},
    treatmentPlan: d.treatmentPlan ?? {},
    workoutPlan: d.workoutPlan,
    // Only when stored: a save writes it back as it is, and Firestore takes no undefined.
    ...(d.reopened !== undefined ? { reopened: d.reopened } : {}),
  };
}

/**
 * Create intake form request when first assessment is scheduled. A patient
 * keeps one form: a later assessment adds its condition to it.
 */
export async function createIntakeFormRequest(
  patientUid: string,
  appointmentId: string,
  appointmentDate: string,
  physioUid: string
): Promise<string> {
  const kept = await getLatestIntake(patientUid);
  if (kept) return kept.appointmentId;

  const ref = formRef(patientUid, appointmentId); // Use appointment ID as document ID

  const intakeForm: Omit<PatientIntakeForm, 'id' | 'conditions'> = {
    appointmentId,
    appointmentDate,
    physioUid,
    patientInfo: {},
    status: 'pending',
    createdAt: Timestamp.now(),
    submittedAt: null,
  };

  await ref.set(intakeForm);

  return ref.id;
}

/**
 * Patient submits their intake form (called from mobile app)
 * Only patient info is collected - physio handles medical history and pain assessment
 */
export async function submitPatientIntake(
  patientUid: string,
  appointmentId: string,
  data: {
    patientInfo: Partial<PatientInformation>;
  }
): Promise<void> {
  const ref = adminDb
    .collection('users')
    .doc(patientUid)
    .collection('intake_forms')
    .doc(appointmentId);

  await ref.update({
    patientInfo: data.patientInfo,
    status: 'submitted',
    submittedAt: Timestamp.now(),
  });
}

/**
 * The form an appointment opens: its own, or the one the patient already keeps.
 */
export async function getPatientIntake(
  patientUid: string,
  appointmentId: string
): Promise<PatientIntakeForm | null> {
  let doc = await formRef(patientUid, appointmentId).get();
  if (!doc.exists) {
    const kept = await getLatestIntake(patientUid);
    if (!kept) return null;
    doc = await formRef(patientUid, kept.appointmentId).get();
  }
  const conditions = await conditionsOf(doc.ref).get();

  return {
    id: doc.id,
    ...doc.data(),
    conditions: conditions.docs.map((c) => toCondition(c.id, c.data())),
  } as PatientIntakeForm;
}

/** Every condition on the patient's intake forms, each form's in the order they were added. */
export async function getPatientConditions(patientUid: string): Promise<ConditionAssessment[]> {
  const forms = await adminDb.collection('users').doc(patientUid).collection('intake_forms').get();
  const perForm = await Promise.all(forms.docs.map((f) => conditionsOf(f.ref).get()));
  return perForm.flatMap((snap) => snap.docs.map((c) => toCondition(c.id, c.data())));
}

/**
 * Get all pending intake forms for a patient
 * (Used by mobile app to show pending tasks)
 */
export async function getPendingIntakeForms(patientUid: string): Promise<PatientIntakeForm[]> {
  const snapshot = await adminDb
    .collection('users')
    .doc(patientUid)
    .collection('intake_forms')
    .where('status', '==', 'pending')
    .orderBy('appointmentDate', 'asc')
    .get();

  return snapshot.docs.map((doc) => ({
    id: doc.id,
    ...doc.data(),
  })) as PatientIntakeForm[];
}

/**
 * Save the assessment form: the patient's details and history on the form, and
 * each condition in a document of its own. `completedId` is the condition being
 * completed, or null for a draft.
 *
 * Returns every condition on the form as it now stands.
 */
export async function saveAssessmentToIntake(
  physioUid: string,
  save: AssessmentSave,
  completedId: string | null
): Promise<ConditionAssessment[]> {
  const form = formRef(save.patientUid, save.formId);

  return adminDb.runTransaction(async (tx) => {
    const [formDoc, stored] = await Promise.all([tx.get(form), tx.get(conditionsOf(form))]);
    const now = Timestamp.now();
    const conditions = new Map(stored.docs.map((c) => [c.id, toCondition(c.id, c.data())]));

    for (const id of save.removed) {
      // Its plan is on the patient's Program.
      const gone = conditions.get(id);
      if (gone && isRecord(gone)) throw new Error('A completed condition cannot be removed.');
      conditions.delete(id);
      tx.delete(form.collection('conditions').doc(id));
    }

    for (const changed of save.changed) {
      const isNew = !conditions.has(changed.id);
      const condition: ConditionAssessment = {
        ...changed,
        condition: changed.condition.trim(),
        status: changed.id === completedId ? 'completed' : changed.status,
      };
      conditions.set(condition.id, condition);

      const { id, workoutPlan, ...fields } = condition;
      const data = { ...fields, ...(workoutPlan ? { workoutPlan } : {}), updatedAt: now };
      const ref = form.collection('conditions').doc(id);
      if (isNew) tx.set(ref, { ...data, createdAt: now });
      else tx.update(ref, data);
    }

    const all = [...conditions.values()];
    const data = {
      patientInfo: save.patientInfo,
      medicalHistory: {
        ...save.medicalHistory,
        // The form's own list, for the patient lists (getIntakeConditions).
        currentMedications: all.map(({ condition, injuredSide, injuredJoint }) => ({
          condition,
          ...(injuredSide ? { injuredSide } : {}),
          ...(injuredJoint ? { injuredJoint } : {}),
        })),
      },
      // Once any condition is completed the patient is assessed, and stays so even when it is reopened:
      // the patient app opens for a patient on a completed form.
      status: formDoc.get('status') === 'completed' || all.some((c) => c.status === 'completed') ? 'completed' : 'draft',
      updatedAt: now,
    };
    if (formDoc.exists) {
      tx.update(form, data);
    } else {
      tx.set(form, {
        ...data,
        appointmentId: save.formId,
        appointmentDate: now.toDate().toISOString().split('T')[0],
        physioUid,
        createdAt: now,
        submittedAt: null,
        createdBy: physioUid,
      });
    }
    return all;
  });
}

/**
 * The exercises the plans of a patient's other conditions prescribe - any with
 * a plan, completed or not: the assessment app saves plans on draft conditions.
 * Their Program rows are kept when another condition's plan goes on the same days.
 */
export function prescribedExercises(conditions: ConditionAssessment[], exceptId?: string): Set<string> {
  return new Set(
    conditions
      .filter((c) => c.id !== exceptId)
      .flatMap((c) => (c.workoutPlan?.exercises ?? []).map((e) => e.exerciseId))
  );
}

/**
 * The conditions a patient's intake forms record - each
 * `medicalHistory.currentMedications[].condition` (e.g. "acl") - newest form
 * first, without repeats (compared ignoring case). Older forms that stored
 * medications as free text carry no conditions and are skipped.
 */
export async function getIntakeConditions(patientUid: string): Promise<string[]> {
  const snap = await adminDb.collection('users').doc(patientUid).collection('intake_forms').get();
  const when = (d: FirebaseFirestore.DocumentData) =>
    (d.updatedAt?.toMillis?.() as number | undefined) ?? (d.createdAt?.toMillis?.() as number | undefined) ?? 0;

  const seen = new Set<string>();
  const conditions: string[] = [];
  for (const form of snap.docs.map((d) => d.data()).sort((a, b) => when(b) - when(a))) {
    const meds = form.medicalHistory?.currentMedications;
    if (!Array.isArray(meds)) continue;
    for (const med of meds) {
      const condition = typeof med?.condition === 'string' ? med.condition.trim() : '';
      if (!condition || seen.has(condition.toLowerCase())) continue;
      seen.add(condition.toLowerCase());
      conditions.push(condition);
    }
  }
  return conditions;
}

/**
 * The patient's most recently touched intake form - its appointment and status - or null if they have none.
 * The status is pending while a condition was sent to the app with no workout plan made yet.
 */
export async function getLatestIntake(
  patientUid: string
): Promise<{ appointmentId: string; status: PatientIntakeForm['status'] } | null> {
  const snap = await adminDb.collection('users').doc(patientUid).collection('intake_forms').get();
  if (snap.empty) return null;

  const when = (d: FirebaseFirestore.DocumentData) =>
    (d.updatedAt?.toMillis?.() as number | undefined) ?? (d.createdAt?.toMillis?.() as number | undefined) ?? 0;

  const latest = [...snap.docs].sort((a, b) => when(b.data()) - when(a.data()))[0];
  const conditions = await conditionsOf(latest.ref).get();
  const unplanned = conditions.docs.some((c) => awaitingPlan(toCondition(c.id, c.data())));
  return { appointmentId: String(latest.get('appointmentId') ?? ''), status: unplanned ? 'pending' : latest.get('status') };
}

/** One of a patient's intake forms, as the history list shows it - no field but what it needs. */
export interface IntakeSummary {
  id: string;
  appointmentId: string;
  appointmentDate: string;
  status: PatientIntakeForm['status'];
  /** ISO, whichever of these the form has - createdAt always does. */
  at: string;
}

/** Every intake form this patient has ever had, newest first - the assessment history list. */
export async function listPatientIntakes(patientUid: string): Promise<IntakeSummary[]> {
  const snap = await adminDb.collection('users').doc(patientUid).collection('intake_forms').get();
  const at = (d: FirebaseFirestore.DocumentData): string =>
    (d.updatedAt?.toDate?.() ?? d.submittedAt?.toDate?.() ?? d.createdAt?.toDate?.() ?? new Date(0)).toISOString();

  return snap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: d.id,
        appointmentId: String(data.appointmentId ?? d.id),
        appointmentDate: String(data.appointmentDate ?? ''),
        status: data.status as PatientIntakeForm['status'],
        at: at(data),
      };
    })
    .sort((a, b) => b.at.localeCompare(a.at));
}

/** `getLatestIntake` for many patients at once; a patient whose forms cannot be read gets null. */
export async function getLatestIntakeFor(
  patientUids: string[]
): Promise<Map<string, { appointmentId: string; status: PatientIntakeForm['status'] } | null>> {
  const entries = await Promise.all(
    patientUids.map(async (uid) => {
      try {
        return [uid, await getLatestIntake(uid)] as const;
      } catch (error) {
        console.error(`[intake] could not read latest form for ${uid}`, error);
        return [uid, null] as const;
      }
    })
  );
  return new Map(entries);
}

/** `getIntakeConditions` for many patients at once; a patient whose forms cannot be read gets none. */
export async function getIntakeConditionsFor(patientUids: string[]): Promise<Map<string, string[]>> {
  const entries = await Promise.all(
    patientUids.map(async (uid) => {
      try {
        return [uid, await getIntakeConditions(uid)] as const;
      } catch (error) {
        console.error(`[intake] could not read conditions for ${uid}`, error);
        return [uid, [] as string[]] as const;
      }
    })
  );
  return new Map(entries);
}

import type { Timestamp } from 'firebase-admin/firestore';
import type { ProgramSchedule } from '@/shared/programSchedule';

/**
 * Patient Assessment Schema
 * Comprehensive intake form for first assessment appointments
 * Based on physiotherapy assessment forms
 */

// Patient Information Section
export interface PatientInformation {
  name: string;
  dateOfBirth: string;
  age: number;
  gender: 'male' | 'female' | 'other';
  occupation: string;
  contactNumber: string;
  email: string;
  address: string;
  emergencyContact: string;
  referredBy: string;
}

/** Which side of the body the condition is in. */
export type InjuredSide = 'left' | 'right' | 'both';

/** The joints a condition can be in, head to feet. The mobile apps accept only these, spelled this way. */
export const INJURED_JOINTS = [
  'Neck',
  'Shoulder',
  'Elbow',
  'Wrist',
  'Hand',
  'Upper back',
  'Lower back',
  'Hip',
  'Knee',
  'Ankle',
  'Foot',
] as const;

export type InjuredJoint = (typeof INJURED_JOINTS)[number];

// Medical History Section
export interface MedicalHistory {
  previousInjuries: string;
  allergies: string;
  surgicalHistory: string;
  familyHistory: string;
  diagnosisOnReferral: string;
}

// Pain Assessment
export type PainType = 'prick' | 'dull_ache' | 'burning' | 'throbbing' | 'pulling' | 'sharp_shooting';
export type PainSeverity = 'no_pain' | 'mild' | 'moderate' | 'severe' | 'worst';

export interface PainAssessment {
  chiefComplaints: string;
  presentHistory: string;
  pastHistory: string;
  familyHistory: string;
  provisionalDiagnosis: string;
  symptomsHistory: string;

  // Pain characteristics
  onsetPain: 'acute' | 'chronic'; // acute: 48hrs-6months, chronic: >6months
  typeOfPain: PainType[];
  severityVAS: number; // 0-10 scale
  sleepDisturbance: boolean;

  // Pain timing
  aggravatingFactors: string;
  relievingFactors: string;
  painIsWorse: 'morning' | 'afternoon' | 'evening' | 'night' | 'constant';
  painFeelsBetterWhen: string;
  painFeelsWorseWhen: string;
  effectOfPainOnPhysicalActivity: string;
}

// Pain Body Diagram
export interface PainDiagramPoint {
  x: number; // Percentage from left
  y: number; // Percentage from top
  view: 'front' | 'back' | 'left' | 'right'; // Body view
  severity: PainSeverity;
  type: PainType;
}

// Physical Examination
export interface PhysicalExamination {
  // Injury details
  dateOfInjury?: string;
  dateOfSurgery?: string;
  typeOfSurgery?: string;

  // Vital Signs
  bloodPressure: string; // e.g., "120/80 mmHg"
  heartRate: number; // bpm
  temperature: number; // Celsius
  respiratoryRate: number; // breaths/min

  // Affected areas
  affectedAreas: string[];

  // Range of Motion
  rangeOfMotion: string;

  // Strength Testing
  strengthTesting: string;

  // Functional Assessment
  functionalAssessment: {
    walking: 'normal' | 'altered';
    stairs: 'normal' | 'difficulty';
    gettingInOutOfBed: string;
    gettingInOutOfChair: string;
    standing: string;
    workActivities: string;
    otherActivities: string;
  };

  /**
   * Day 0: baseline exercises uploaded to the patient's app during the visit,
   * so the physio can watch how they perform before writing the plan.
   */
  day0?: Day0Baseline;
}

export interface Day0Exercise {
  exerciseId: string;
  name: string;
  muscle: string;
  position: string;
  image: string;
  sets: number;
  reps: number;
  /**
   * Reps or a timed hold, read through `readMeasure` (lib/rehab/prescription):
   * absent flags are counted reps. A hold is `useTime` with `timeLimit`
   * seconds; `reps` is then kept only for switching back.
   */
  useReps?: boolean;
  useTime?: boolean;
  timeLimit?: number | null;
  /**
   * Pain out of 10 entered by the physio, for an exercise the patient logged
   * no pain score for in the app. The app's own score, when there is one, is
   * read from their session and wins over this.
   */
  pain?: number | null;
}

export interface Day0Baseline {
  /** YYYY-MM-DD the exercises were put on the patient's Program. */
  date: string;
  /** The batch being picked to send next. */
  exercises: Day0Exercise[];
  /** ISO time of the last upload; null while the picked batch is not yet uploaded. */
  uploadedAt: string | null;
  /**
   * Every exercise sent to the app on this Day 0, across all uploads, in the
   * order first sent (latest reps; the physio's pain entry lives here). The
   * performance list shows all of these, so a second batch adds to the first
   * rather than hiding it. Absent on forms saved before it existed - then the
   * uploaded `exercises` stand in for it.
   */
  uploaded?: Day0Exercise[];
  /** The `initialassessmentsession` documents the assessment app filmed this Day 0 into. */
  onboardingSessionIds?: string[];
  /** Its picked `exercises` are the patient's to film as soon as it is saved - the assessment app's way, and a reopened condition's. */
  sentOnSave?: boolean;
}

/** Every exercise sent on this Day 0 - see `Day0Baseline.uploaded`. */
export function day0Uploaded(day0: Day0Baseline | undefined | null): Day0Exercise[] {
  if (!day0) return [];
  if (day0.uploaded) return day0.uploaded;
  return day0.uploadedAt ? day0.exercises : [];
}

/**
 * Sent to the patient's app on Day 0 and its plan not done since - none made,
 * or the condition reopened to add exercises: its assessment is not finished.
 */
export function awaitingPlan(c: ConditionRecord): boolean {
  return day0Sent(c).length > 0 && (c.status !== 'completed' || !c.workoutPlan?.exercises?.length);
}

/** `base` with `batch` added: new ones appended, ones sent again updated in place (keeping any pain entered). */
export function mergeDay0(base: Day0Exercise[], batch: Day0Exercise[]): Day0Exercise[] {
  const out = base.map((e) => {
    const again = batch.find((b) => b.exerciseId === e.exerciseId);
    return again ? { ...e, ...again, pain: again.pain ?? e.pain ?? null } : e;
  });
  for (const b of batch) if (!base.some((e) => e.exerciseId === b.exerciseId)) out.push(b);
  return out;
}

/** `base` sent again as `batch`: the batch, keeping the pain entered for those sent before. One taken off goes, filmed or not. */
export function resendDay0(base: Day0Exercise[], batch: Day0Exercise[]): Day0Exercise[] {
  return mergeDay0(base.filter((e) => batch.some((b) => b.exerciseId === e.exerciseId)), batch);
}

// Treatment Plan
export interface TreatmentPlan {
  goals: string;
  interventions: string;
  frequency: string; // e.g., "3x per week"
  duration: string; // e.g., "4 weeks"
  homeExerciseProgram: string;
  precautions: string;
  notes: string;
}

// Workout Plan (replaces text-based treatment plan)
export interface WorkoutPlanExercise {
  exerciseId: string;
  name: string;
  muscle: string;
  position: string;
  image: string;
  sets: number;
  prescribedReps: number;
  /** Reps or a timed hold, as on Day 0 - read through `readMeasure`. Absent on plans saved before holds: reps. */
  useReps?: boolean;
  useTime?: boolean;
  timeLimit?: number | null;
  notes: string;
  /** YYYY-MM-DD the row joined the Program, on a row added after the plan was first completed. */
  addedOn?: string;
  /** The general assessment that added the row. */
  generalAssessmentId?: string;
}

export interface WorkoutPlan {
  exercises: WorkoutPlanExercise[];
  frequency: string; // e.g., "3x per week"
  duration: string; // e.g., "4 weeks"
  notes: string;
  /**
   * Which days the exercises are put on the Program when the assessment is
   * completed. Absent on plans saved before it existed - those land on the
   * assessment date only, as they always did.
   */
  schedule?: ProgramSchedule;
}

/**
 * One injury, with everything assessed for it. A document of its own under the
 * intake form: users/{uid}/intake_forms/{formId}/conditions/{id}
 */
export interface ConditionAssessment {
  id: string;
  /** As the physio typed it. */
  condition: string;
  injuredSide: InjuredSide | null;
  injuredJoint: InjuredJoint | null;
  /** YYYY-MM-DD it was added: the day of its Day 0. */
  assessmentDate: string;
  /** Completed once its workout plan is on the patient's Program; a draft again while it is `reopened`. */
  status: 'draft' | 'completed';
  /** Set while a completed condition is reopened to add exercises; null once it is completed again. */
  reopened?: Reopening | null;
  painAssessment: Partial<PainAssessment>;
  painDiagram: PainDiagramPoint[];
  physicalExam: Partial<PhysicalExamination>;
  treatmentPlan: Partial<TreatmentPlan>;
  workoutPlan?: Partial<WorkoutPlan>;
}

/**
 * A completed condition reopened to film more exercises for its plan, as the
 * assessment app writes it: a draft again, its plan still on the Program.
 * See docs/mobile-reference/DASHBOARD_ADD_EXERCISES_TO_COMPLETED_CONDITION.md.
 */
export interface Reopening {
  /** YYYY-MM-DD it was reopened. */
  on: string;
  /** Exercise ids its Day 0 had filmed then. */
  performed: string[];
  /** Exercise ids its plan prescribed then, which are on the Program. */
  planned: string[];
}

type ConditionRecord = Pick<ConditionAssessment, 'status' | 'reopened' | 'physicalExam' | 'workoutPlan'>;

/** Completed once: its plan is on the Program, and what it recorded stays as it was. Completed now, or reopened. */
export const isRecord = (c: ConditionRecord): boolean => c.status === 'completed' || !!c.reopened;

const planIds = (c: ConditionRecord) => (c.workoutPlan?.exercises ?? []).map((e) => e.exerciseId);

/** The plan's exercises on the Program already: every one of a completed plan's, and those a reopened one had then. */
export function onProgramIds(c: ConditionRecord): Set<string> {
  if (!isRecord(c)) return new Set();
  return new Set(c.reopened?.planned ?? planIds(c));
}

/**
 * Everything on the patient's app for this Day 0: what was sent and filmed,
 * and the picks of one sent as it is saved - the assessment app's, and a
 * reopened condition's new ones - which the patient's app offers before
 * anything is filmed.
 */
export function day0Sent(c: ConditionRecord): Day0Exercise[] {
  const day0 = c.physicalExam.day0;
  return mergeDay0(day0Uploaded(day0), c.reopened || day0?.sentOnSave ? (day0?.exercises ?? []) : []);
}

/**
 * `c` with `picks` to film: a completed condition is reopened on `today`, one
 * reopened already has its picks replaced by them - one taken off goes, filmed
 * since or not. What it filmed or prescribes before it was reopened is left
 * out, and stays. Null when nothing is new.
 */
export function reopenedWith(c: ConditionAssessment, picks: Day0Exercise[], today: string): Partial<ConditionAssessment> | null {
  const reopened = c.reopened ?? { on: today, performed: day0Uploaded(c.physicalExam.day0).map((e) => e.exerciseId), planned: planIds(c) };
  const recorded = new Set([...reopened.performed, ...reopened.planned]);
  const fresh = picks.filter((p) => !recorded.has(p.exerciseId));
  if (!fresh.length) return null;
  const day0: Day0Baseline = c.physicalExam.day0 ?? { date: c.assessmentDate, exercises: [], uploadedAt: null };
  const kept = new Set([...reopened.performed, ...fresh.map((e) => e.exerciseId)]);
  const uploaded = day0Uploaded(day0).filter((e) => kept.has(e.exerciseId));
  return { status: 'draft', reopened, physicalExam: { ...c.physicalExam, day0: { ...day0, exercises: fresh, uploaded, uploadedAt: null, sentOnSave: true } } };
}

/**
 * A reopened condition with its new picks all taken off: completed again as it
 * was - `reopened` null, and nothing it filmed or planned since kept. Its
 * Program was never changed by the reopen, so nothing is written there.
 */
export function closedAgain(c: ConditionAssessment): Partial<ConditionAssessment> {
  const performed = new Set(c.reopened?.performed);
  const planned = new Set(c.reopened?.planned);
  const day0 = c.physicalExam.day0;
  const uploaded = day0Uploaded(day0).filter((e) => performed.has(e.exerciseId));
  return {
    status: 'completed',
    reopened: null,
    ...(day0 ? { physicalExam: { ...c.physicalExam, day0: { ...day0, exercises: [], uploaded } } } : {}),
    ...(c.workoutPlan ? { workoutPlan: { ...c.workoutPlan, exercises: (c.workoutPlan.exercises ?? []).filter((e) => planned.has(e.exerciseId)) } } : {}),
  };
}

/**
 * A reopened condition completed again with `exercises` as its plan: what it
 * sent while reopened joins `day0.uploaded`, so it still counts as filmed for
 * Day 0 once `reopened` is gone (the patient's app never writes `uploaded`).
 */
export function completedAgain(c: ConditionAssessment, exercises: WorkoutPlanExercise[]): Partial<ConditionAssessment> {
  const day0 = c.physicalExam.day0;
  return {
    reopened: null,
    workoutPlan: { ...c.workoutPlan, exercises },
    ...(day0 ? { physicalExam: { ...c.physicalExam, day0: { ...day0, uploaded: day0Sent(c) } } } : {}),
  };
}

/** One save of the assessment form. Conditions it does not name are left as they are. */
export interface AssessmentSave {
  patientUid: string;
  /** The intake form's id. */
  formId: string;
  patientInfo: Partial<PatientInformation>;
  medicalHistory: Partial<MedicalHistory>;
  /** The conditions added or edited since the last save. */
  changed: ConditionAssessment[];
  /** Ids of the conditions taken off the form. */
  removed: string[];
}

// Complete Assessment Document
export interface PatientAssessment {
  id: string;
  patientUid: string;
  appointmentId: string; // Linked to first_assessment appointment
  assessmentDate: string; // YYYY-MM-DD

  // Form sections
  patientInfo: PatientInformation;
  medicalHistory: MedicalHistory;
  painAssessment: PainAssessment;
  painDiagram: PainDiagramPoint[];
  physicalExam: PhysicalExamination;
  treatmentPlan: TreatmentPlan;
  workoutPlan?: WorkoutPlan; // New: structured workout plan

  // Metadata
  createdBy: string; // Physio UID
  createdAt: Timestamp;
  updatedAt: Timestamp;
  status: 'draft' | 'completed';
}

// Draft for creating new assessment
export interface AssessmentDraft {
  patientUid: string;
  appointmentId: string;
  assessmentDate: string;
  patientInfo: Partial<PatientInformation>;
  medicalHistory: Partial<MedicalHistory>;
  painAssessment: Partial<PainAssessment>;
  painDiagram: PainDiagramPoint[];
  physicalExam: Partial<PhysicalExamination>;
  treatmentPlan: Partial<TreatmentPlan>;
  workoutPlan?: Partial<WorkoutPlan>; // New: structured workout plan
}

// Serialized version for client components
export interface SerializedAssessment extends Omit<PatientAssessment, 'createdAt' | 'updatedAt'> {
  createdAt: string;
  updatedAt: string;
}

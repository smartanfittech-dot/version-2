/**
 * Session records (server only)
 *
 * The patient app writes one document per recorded session at
 * `users/{patientUid}/sessions/{gymId}_{sessionId}` - or, for a patient's
 * first (onboarding) assessment, at
 * `users/{patientUid}/initialassessmentsession/{gymId}_{sessionId}` instead.
 * Both collections hold documents of the identical shape, so they are read
 * and mapped the same way; only the collection name differs. (That second
 * collection also grows a `model_clips` subcollection, one doc per exercise
 * take, but it is pipeline bookkeeping - everything it has is already
 * duplicated onto the parent document's own `model_animations`/`clip_status`,
 * which is what's read here.) The patient app uploads its video and, once the
 * model has run, one animation per exercise take to Storage:
 *
 *   gym_sessions/{patientUid}/{sessionId}/output/{exerciseId}[_n].anim.bin.br
 *
 * `model_animations` on the document names each file and the rig that made it
 * (`mhr` for seated and lying, `smplx` for standing). This module reads those
 * documents into plain records a client component can take as props; the clip
 * bytes themselves go through /api/sessions/clip, because Storage rules only
 * let the patient read their own files.
 *
 * What was prescribed comes from the session's own `plan` when the app sent
 * one, then the patient's `rehab_programs` document for that day, then the
 * exercise catalogue's default.
 */

import 'server-only';

import type { QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { PHYSIOS, REHAB_PROGRAMS, REHAB_WORKOUTS, USERS, programId } from '@/shared/collections';
import type { AuthUser } from '@/lib/auth/session';
import { POSITIONS, type Position } from '@/lib/rehab/positions';
import { physioPatientDocs } from '@/lib/patients/registry';
import { currentPhysioUid, isPhysioPatient } from '@/shared/physioMembership';
import { clipStem } from './clipStem';

export type ClipModel = 'mhr' | 'smplx';

/**
 * What the patient logged for a take - their own reason for how the set went.
 *
 * The app writes one entry per take under `rehab_log`, keyed by the take's file
 * stem (`3`, `3_2`, `8_2`), which is also the stem of that take's animation.
 * Only the reason is read here: whether they reported pain, how bad it was and
 * what they said about it. `pain` without a `pain_score` happens - they flagged
 * it without scoring it. The reps and durations the log also carries are the
 * patient's own count, which the review already reads from the clips.
 */
export interface RehabLogEntry {
  pain: boolean;
  /** 0-10, or null when no score was given. */
  painScore: number | null;
  /** The patient's own words; empty when they left it blank. */
  note: string;
  /** ISO time the entry was logged. */
  loggedAt: string | null;
  /** Reps the patient's app actually counted for this take; null when it sent none. */
  repsActual: number | null;
}

export interface SessionClipRef {
  /** Storage path of the animation. */
  path: string;
  model: ClipModel;
  fps: number;
  frames: number;
  /** The patient's log for this take; null when they logged nothing for it. */
  log: RehabLogEntry | null;
  /**
   * The pipeline's own card readings for this take ("Highest ankle angle": 112,
   * …), duplicated onto the session document's `clip_status` so a reader never
   * needs the clip's `display.npz` in Storage for a quick number. Null when the
   * pipeline wrote none (older clips, or a clip still processing).
   */
  cards: Record<string, number> | null;
  /** Which leg this take filmed (`clip_status[i].side`); null for an exercise filmed once. */
  side: Side | null;
  /** The pipeline's doubt about that side (`clip_status[i].side_warning`), e.g. the other leg was nearer the phone. */
  sideWarning: string | null;
}

export type Side = 'left' | 'right';

/** One reading both takes printed, side by side - a row of the Left vs Right table. */
export interface ComparisonCard {
  label: string;
  /** `deg`, `cm`, `s`... as the pipeline wrote it. */
  unit: string;
  left: number;
  right: number;
  /** Smaller over larger, 0-100, worked out by the pipeline; null when both sides read 0. */
  symmetry: number | null;
}

/**
 * The session document's `comparisons[k]`: the latest left and right takes of
 * one exercise, and the readings both printed. The pipeline writes it once
 * both takes are in; `cards` stays empty until both are analysed.
 */
export interface SideComparison {
  exercise: string;
  /** Each side's animation (null while it has none yet) and its `clip_status` state. */
  left: { path: string | null; state: string };
  right: { path: string | null; state: string };
  cards: ComparisonCard[];
}

export interface SessionExerciseRecord {
  id: string;
  name: string;
  focus: string;
  position: Position | '';
  /** Prescribed reps; 0 when nothing was prescribed. */
  plannedReps: number;
  clips: SessionClipRef[];
}

export interface SessionRecord {
  id: string;
  sessionId: string;
  patientId: string;
  patient: string;
  condition: string;
  physio: string;
  /** Where it was recorded (`gym_id`); empty when the app sent `default`. */
  clinic: string;
  program: string;
  /** Recorded in a general assessment: about no one condition, and not part of Day 0. */
  isGeneralAssessment: boolean;
  /** Where it was filed: a daily session, the initial (Day 0) assessment, or a general assessment. */
  kind: 'session' | 'initial' | 'general';
  /**
   * The assessment it was a take of (`assessment_id`): a condition's id, or a
   * `general_assessment` document's. The patient's app writes it on a session
   * taken from Home's "Take assessment" since 17 Dec 2026; null on older ones.
   */
  assessmentId: string | null;
  /** Filmed by the physio on the assessment app (`recorded_by` set), not by the patient. */
  inClinic: boolean;
  /** ISO time the recording started, derived from upload time less clip durations. */
  start: string;
  /** ISO upload time. */
  end: string | null;
  /** `model_status` on the document: pending, done, failed… */
  modelStatus: string;
  modelError: string | null;
  exercises: SessionExerciseRecord[];
  /** Left vs right, for each one-leg exercise filmed on both sides; empty otherwise. */
  comparisons: SideComparison[];
}

type Data = Record<string, unknown>;

const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);
const arr = (v: unknown): Data[] => (Array.isArray(v) ? (v as Data[]) : []);
const obj = (v: unknown): Data => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Data) : {});

/** `clip_status[i].cards`, keeping only its numeric entries; null when there are none. */
function cardsOf(v: unknown): Record<string, number> | null {
  const entries = Object.entries(obj(v)).filter((e): e is [string, number] => typeof e[1] === 'number');
  return entries.length ? Object.fromEntries(entries) : null;
}

/**
 * The catalogue's stance is free text ("seated", "High Sitting", "supine"), so
 * it is matched on words, as the patient app does (exercise_posture.dart).
 */
function asPosition(v: unknown): Position | '' {
  const words = str(v).toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const has = (set: string[]) => words.some((w) => set.includes(w));
  if (!words.length) return '';
  if (has(['standing', 'stand', 'stood', 'upright'])) return 'standing';
  if (has(['lying', 'lie', 'lay', 'supine', 'prone', 'recumbent', 'floor', 'mat'])) return 'lying';
  if (has(['seated', 'sitting', 'sit', 'sat', 'seat', 'chair', 'bench', 'kneeling', 'kneel', 'perched'])) return 'sitting';
  return (POSITIONS as readonly string[]).includes(str(v)) ? (str(v) as Position) : '';
}

function toDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'object' && v && 'toDate' in v) return (v as { toDate(): Date }).toDate();
  return null;
}

/**
 * `20260915_143248` → a Date, read as the server's local time. The app has
 * also been seen prefixing the join code ahead of the date, e.g.
 * `SMA-REHAB-001_20260915_143248` - matched at the END of the id rather than
 * anchored to its start, so either shape resolves.
 */
function dateFromSessionId(id: string): Date | null {
  const m = /(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})$/.exec(id);
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m.map(Number);
  return new Date(y, mo - 1, d, h, mi, s);
}

const programDate = (sessionId: string) => {
  const m = /(\d{4})(\d{2})(\d{2})_\d{6}$/.exec(sessionId);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
};

/**
 * The `YYYYMMDD` a session id was recorded on, read from its trailing
 * `..._YYYYMMDD_HHMMSS`, or null when it doesn't end in one. Matched at the
 * end rather than the start, since the app has been seen prefixing the join
 * code ahead of the date (`SMA-REHAB-001_20260915_143248`).
 */
export function sessionDay(sessionId: string): string | null {
  const m = /(\d{4}\d{2}\d{2})_\d{6}$/.exec(sessionId);
  return m ? m[1] : null;
}

/** The patient's per-take log, keyed by take stem; empty when the app sent none. */
function rehabLog(v: unknown): Map<string, RehabLogEntry> {
  return new Map(
    Object.entries(obj(v))
      .filter(([, e]) => !!e && typeof e === 'object')
      .map(([key, e]) => {
        const entry = e as Data;
        const score = entry.pain_score;
        const reps = entry.reps_actual;
        return [
          key,
          {
            pain: entry.pain === true,
            painScore: typeof score === 'number' && Number.isFinite(score) ? score : null,
            note: str(entry.note).trim(),
            loggedAt: str(entry.logged_at) || null,
            repsActual: typeof reps === 'number' && Number.isFinite(reps) ? reps : null,
          },
        ] as const;
      })
  );
}

/** What the session document itself calls an exercise: its plan's name, then its clip's; '' for neither. */
function ownName(d: Data): (exerciseId: string) => string {
  const planned = new Map(arr(d.plan).map((p) => [str(p.id), p]));
  const clipMeta = new Map(arr(d.clips).map((c) => [str(c.exercise), c]));
  return (id) => str(planned.get(id)?.name) || str(clipMeta.get(id)?.exercise_name);
}

/** A session document's per-set log, each set with its exercise (a stem's part before `_`) and that exercise's name. */
export function loggedSets(d: Data): { stem: string; exerciseId: string; exercise: string; log: RehabLogEntry }[] {
  const nameOf = ownName(d);
  return [...rehabLog(d.rehab_log)].map(([stem, log]) => {
    const exerciseId = stem.split('_')[0];
    return { stem, exerciseId, exercise: nameOf(exerciseId) || `Exercise ${exerciseId}`, log };
  });
}

const asSide = (v: unknown): Side | null => (v === 'left' || v === 'right' ? v : null);

/**
 * `comparisons` from the session document. A side's `position` indexes `clips`,
 * and so does `clip_status[i].position`, which is where its animation is named
 * (`clips[i].position` is the stance - same word, different thing). Rows whose
 * two values are not both numbers are dropped, as the apps do.
 */
function comparisonsOf(d: Data): SideComparison[] {
  const pathAt = new Map(arr(d.clip_status).map((cs) => [num(cs.position), str(obj(cs.animation).anim_path)]));
  const sideOf = (v: unknown) => {
    const s = obj(v);
    return { path: pathAt.get(num(s.position)) || null, state: str(s.state) || 'pending' };
  };
  return arr(d.comparisons).map((c) => ({
    exercise: str(c.exercise),
    left: sideOf(c.left),
    right: sideOf(c.right),
    cards: arr(c.cards)
      .filter((k) => typeof k.left === 'number' && typeof k.right === 'number')
      .map((k) => ({
        label: str(k.label),
        unit: str(k.unit),
        left: k.left as number,
        right: k.right as number,
        symmetry: typeof k.symmetry === 'number' ? k.symmetry : null,
      })),
  }));
}

/** Only animations under the patient's own folder are ever served. */
export const CLIP_PATH = /^gym_sessions\/([^/]+)\/[^/]+\/output\/[^/]+\.anim\.bin(\.br)?$/;

/** Collections a patient's sessions can be filed under; see the module header. */
const SESSION_COLLECTIONS = ['sessions', 'initialassessmentsession', 'general_assessment_session'] as const;

/**
 * Whether `user` may review this patient's sessions: a doctor reviews every
 * patient (as the doctor dashboard already does), a physiotherapist their own
 * caseload.
 */
export async function canReviewPatient(user: Pick<AuthUser, 'role' | 'uid'>, patientUid: string): Promise<boolean> {
  if (user.role === 'doctor') return true;
  if (user.role !== 'physio') return false;
  const patient = await adminDb.collection(USERS).doc(patientUid).get();
  return patient.exists && isPhysioPatient(patient.data() ?? {}, user.uid);
}

/**
 * The pain the patient logged in the app on `date`, per exercise: the latest
 * `pain_score` across that day's sessions, read straight from `rehab_log`.
 *
 * A log entry is keyed by its take's stem (`8`, `8_2`), whose part before the
 * underscore is the exercise id - so this needs neither the clips nor their
 * analysis, and a score is found even while the motion is still processing.
 * Exercises the patient logged no score for are absent, and so is pain from a
 * general assessment that day. The caller checks access first
 * (`canReviewPatient`).
 */
async function painFromCollections(
  patientUid: string,
  date: string,
  collections: readonly string[]
): Promise<Record<string, number>> {
  const day = date.replace(/-/g, '');
  const patientDoc = adminDb.collection(USERS).doc(patientUid);
  const sessionSets = await Promise.all(collections.map((name) => patientDoc.collection(name).get()));
  const latest = new Map<string, { score: number; at: string }>();
  for (const doc of sessionSets.flatMap((s) => s.docs)) {
    const sessionAt = str(doc.get('session_id'));
    if (sessionDay(sessionAt) !== day) continue;
    for (const [stem, entry] of rehabLog(doc.get('rehab_log'))) {
      if (entry.painScore === null) continue;
      const exerciseId = stem.split('_')[0];
      // Later takes and later sessions win; a take without a time falls back to its session's.
      const at = `${entry.loggedAt ?? ''}|${sessionAt}|${stem}`;
      const prev = latest.get(exerciseId);
      if (!prev || at > prev.at) latest.set(exerciseId, { score: entry.painScore, at });
    }
  }
  return Object.fromEntries([...latest].map(([id, v]) => [id, v.score]));
}

export async function painOnDay(patientUid: string, date: string): Promise<Record<string, number>> {
  return painFromCollections(
    patientUid,
    date,
    SESSION_COLLECTIONS.filter((name) => name !== 'general_assessment_session')
  );
}

/** The same as `painOnDay`, but for a general assessment's own recordings - never an initial assessment's. */
export async function painOnGeneralAssessmentDay(patientUid: string, date: string): Promise<Record<string, number>> {
  return painFromCollections(patientUid, date, ['general_assessment_session']);
}

/**
 * A patient's own sessions, newest first - for their own progress views,
 * where there is no roster to scope against (unlike `listSessionRecords`,
 * which is for a doctor or physio reviewing someone else's patients).
 */
export async function listOwnSessionRecords(patientUid: string): Promise<SessionRecord[]> {
  const patientDoc = adminDb.collection(USERS).doc(patientUid);
  const [patientSnap, workouts, physios, ...sessionSets] = await Promise.all([
    patientDoc.get(),
    adminDb.collection(REHAB_WORKOUTS).get(),
    adminDb.collection(PHYSIOS).get(),
    ...SESSION_COLLECTIONS.map((name) => patientDoc.collection(name).get()),
  ]);
  if (!patientSnap.exists) return [];

  const catalogue = new Map(workouts.docs.map((d) => [d.id, d.data()]));
  const physioNames = new Map(physios.docs.map((d) => [d.id, str(d.get('physio_name'))]));
  const patientData = patientSnap.data()!;

  const sessions = sessionSets.flatMap((snap, i) =>
    snap.docs.map((doc) => ({ doc, collection: SESSION_COLLECTIONS[i] }))
  );

  const programIds = [
    ...new Set(
      sessions
        .map(({ doc }) => programDate(str(doc.get('session_id'))))
        .filter(Boolean)
        .map((day) => programId(patientUid, day))
    ),
  ];
  const programDocs = programIds.length
    ? await adminDb.getAll(...programIds.map((id) => adminDb.collection(REHAB_PROGRAMS).doc(id)))
    : [];
  const programById = new Map(programDocs.map((d) => [d.id, d.exists ? d.data()! : null]));
  const programByDay = { get: (day: string) => programById.get(programId(patientUid, day)) ?? null };

  return sessions
    .map(({ doc, collection }) =>
      toRecord(doc.id, doc.data(), patientUid, patientData, catalogue, physioNames, programByDay, collection)
    )
    .sort((a, b) => b.start.localeCompare(a.start));
}

/**
 * Every session `user` may review, newest first.
 *
 * Two rounds of reads. The roster, catalogue, physio names and every session
 * (one collection-group query) are read together; sessions are then kept only
 * for patients on this user's roster, so a physio still sees only their own
 * caseload. The day's program documents follow in a single batched read.
 *
 * Reading all sessions to filter them costs little at today's volume and
 * saves a whole round trip; once there are thousands of sessions, filter the
 * collection-group query by date instead.
 */
export async function listSessionRecords(user: Pick<AuthUser, 'role' | 'uid'>): Promise<SessionRecord[]> {
  const isDoctor = user.role === 'doctor';

  const [patients, workouts, physios, ...sessionGroups] = await Promise.all([
    isDoctor ? adminDb.collection(USERS).get().then((s) => s.docs) : physioPatientDocs(user.uid),
    adminDb.collection(REHAB_WORKOUTS).get(),
    adminDb.collection(PHYSIOS).get(),
    ...SESSION_COLLECTIONS.map((name) => adminDb.collectionGroup(name).get()),
  ]);

  const catalogue = new Map(workouts.docs.map((d) => [d.id, d.data()]));
  const physioNames = new Map(physios.docs.map((d) => [d.id, str(d.get('physio_name'))]));
  const patientById = new Map(patients.map((d) => [d.id, d]));

  // Sessions grouped by the patient they belong to - only patients on this
  // user's roster, which is what scopes a physio to their own caseload.
  const sessionsByPatient = new Map<string, QueryDocumentSnapshot[]>();
  for (const doc of sessionGroups.flatMap((g) => g.docs)) {
    // Each group matches every collection with that name, including any at
    // the root; only users/{uid}/{SESSION_COLLECTIONS} belong here.
    const owner = doc.ref.parent.parent;
    if (owner?.parent.id !== USERS || !patientById.has(owner.id)) continue;
    sessionsByPatient.set(owner.id, [...(sessionsByPatient.get(owner.id) ?? []), doc]);
  }

  // One program document per patient per day, shared by that day's sessions.
  const programIds = [
    ...new Set(
      [...sessionsByPatient].flatMap(([patientId, sessions]) =>
        sessions
          .map((s) => programDate(str(s.get('session_id'))))
          .filter(Boolean)
          .map((day) => programId(patientId, day))
      )
    ),
  ];
  const programDocs = programIds.length
    ? await adminDb.getAll(...programIds.map((id) => adminDb.collection(REHAB_PROGRAMS).doc(id)))
    : [];
  const programById = new Map(programDocs.map((d) => [d.id, d.exists ? d.data()! : null]));

  return [...sessionsByPatient]
    .flatMap(([patientId, sessions]) => {
      const patient = patientById.get(patientId)!;
      const programByDay = {
        get: (day: string) => programById.get(programId(patientId, day)) ?? null,
      };
      return sessions.map((doc) =>
        toRecord(
          doc.id,
          doc.data(),
          patientId,
          patient.data(),
          catalogue,
          physioNames,
          programByDay,
          doc.ref.parent.id
        )
      );
    })
    .sort((a, b) => b.start.localeCompare(a.start));
}

function toRecord(
  id: string,
  d: Data,
  patientId: string,
  patient: Data,
  catalogue: Map<string, Data>,
  physioNames: Map<string, string>,
  programByDay: { get(day: string): Data | null | undefined },
  collection: string
): SessionRecord {
  const isGeneralAssessment = collection === 'general_assessment_session';
  const sessionId = str(d.session_id) || id;
  const program = programByDay.get(programDate(sessionId)) ?? null;
  const programExercises = new Map(arr(program?.exercises).map((e) => [str(e.exerciseId), e]));
  const planned = new Map(arr(d.plan).map((p) => [str(p.id), p]));
  const clipMeta = new Map(arr(d.clips).map((c) => [str(c.exercise), c]));
  const nameOf = ownName(d);
  const names = Array.isArray(d.exercise_names) ? (d.exercise_names as unknown[]).map(str) : [];
  const logs = rehabLog(d.rehab_log);
  const statusByPath = new Map(arr(d.clip_status).map((cs) => [str(obj(cs.animation).anim_path), cs]));

  // Every exercise the session mentions, in the order the app listed them.
  const ids = [
    ...new Set([
      ...(Array.isArray(d.planned_exercises) ? (d.planned_exercises as unknown[]).map(str) : []),
      ...(Array.isArray(d.exercises) ? (d.exercises as unknown[]).map(str) : []),
      ...arr(d.clips).map((c) => str(c.exercise)),
      ...arr(d.model_animations).map((a) => str(a.exercise)),
    ]),
  ].filter(Boolean);

  const exercises = ids.map((exId, i): SessionExerciseRecord => {
    const plan = planned.get(exId);
    const fromProgram = programExercises.get(exId);
    const cat = catalogue.get(exId);
    const clip = clipMeta.get(exId);
    return {
      id: exId,
      name:
        nameOf(exId) || str(fromProgram?.name) || str(cat?.exercise_name) ||
        names[i] || (exId === 'general' ? 'Digital goniometer' : `Exercise ${exId}`),
      focus: str(plan?.muscle) || str(fromProgram?.muscle) || str(cat?.muscle_position),
      position: asPosition(clip?.position) || asPosition(clip?.posture) || asPosition(plan?.position) || asPosition(fromProgram?.position) ||
        asPosition(cat?.position),
      plannedReps: num(plan?.reps) || num(fromProgram?.reps) || num(cat?.reps),
      clips: arr(d.model_animations)
        .filter((a) => str(a.exercise) === exId && CLIP_PATH.test(str(a.anim_path)))
        .map((a) => {
          const status = statusByPath.get(str(a.anim_path));
          return {
            path: str(a.anim_path),
            model: str(a.model) === 'mhr' ? 'mhr' : 'smplx',
            fps: num(a.fps) || 30,
            frames: num(a.frames),
            log: logs.get(clipStem(str(a.anim_path))) ?? null,
            cards: status ? cardsOf(status.cards) : null,
            side: asSide(status?.side),
            sideWarning: str(status?.side_warning) || null,
          };
        }),
    };
  });

  const uploaded = toDate(d.uploaded_at);
  const recordedSeconds = arr(d.clips).reduce((sum, c) => sum + num(c.duration_s), 0);
  const start = uploaded
    ? new Date(uploaded.getTime() - recordedSeconds * 1000)
    : (dateFromSessionId(sessionId) ?? new Date(0));
  const clinic = str(d.gym_id);

  return {
    id,
    sessionId,
    patientId,
    patient: str(patient.name) || str(patient.email) || 'Patient',
    condition: str(patient.condition),
    physio: physioNames.get(currentPhysioUid(patient) ?? '') || 'Unassigned',
    clinic: clinic === 'default' ? '' : clinic,
    // Where the app filed it decides; a Day 0 date also has a Program day, so that is checked last.
    program: isGeneralAssessment
      ? 'General assessment'
      : collection === 'initialassessmentsession'
        ? 'Initial assessment'
        : program
          ? 'Assigned program'
          : 'Unplanned session',
    isGeneralAssessment,
    kind: isGeneralAssessment ? 'general' : collection === 'initialassessmentsession' ? 'initial' : 'session',
    assessmentId: str(d.assessment_id) || null,
    inClinic: !!str(d.recorded_by),
    start: start.toISOString(),
    end: uploaded ? uploaded.toISOString() : null,
    modelStatus: str(d.model_status) || 'pending',
    modelError: str(d.model_error) || str(d.model_failure_reason) || null,
    exercises,
    comparisons: comparisonsOf(d),
  };
}

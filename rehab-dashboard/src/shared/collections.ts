/**
 * Every Firestore path in one place.
 *
 * Paths are built through these helpers rather than by string concatenation at
 * the call site, so a rename is one edit and a typo is a type error. The
 * ownership notes matter: see docs/SCHEMA.md.
 */

/* ---------- App-owned. The dashboard READS these and never writes them, ----
   ---------- except for the physio link on a user (see SCHEMA.md). -------- */
export const USERS = 'users';
export const GYM_SESSIONS = 'gym_sessions';

/* ---------- Shared with the app ---------- */
export const JOIN_CODES = 'join_codes';

/* ---------- Server-owned, top level ---------- */
export const PHYSIOS = 'physios';

/**
 * Kept only for the practice-name fallback when issuing a practice code: some
 * physio records carry a `default_workspace_id` and their clinic name lives on
 * that document. Nothing else reads or writes workspaces.
 */
export const WORKSPACES = 'workspaces';

/** Monotonic sequences. One document per sequence, `{ next: number }`. */
export const COUNTERS = 'counters';

/** The sequence behind SMA-REHAB-nnn. Global, so codes are unique product-wide. */
export const PHYSIO_CODE_COUNTER = 'physio_join_code';

/** The version 1 catalogue, kept read-only as the starter library. */
export const REHAB_WORKOUTS = 'rehab_workouts';

/** Top-level because the mobile app reads it directly. */
export const REHAB_PROGRAMS = 'rehab_programs';

/** Calendar appointments managed by doctors and physiotherapists. */
/** Subcollection under users/{patientUid} - see src/lib/appointments/paths.ts. */
export const APPOINTMENTS = 'appointments';

/** Patient assessment forms for initial evaluations. */
export const ASSESSMENTS = 'assessments';

/** Scheduled workout sessions with timing metadata. */
export const WORKOUT_SESSIONS = 'workout_sessions';

/* ---------- Composite document ids ---------- */

/** One document per patient per day. */
export const programId = (patientUid: string, date: string) => `${patientUid}_${date}`;

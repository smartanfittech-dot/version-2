/**
 * Seed the rehab dashboard collections in Firestore.
 *
 *   npm run seed:firestore
 *
 * Idempotent: every document has a fixed id, so re-running converges rather
 * than duplicating. Pass --wipe to delete the seeded collections first.
 *
 * NOTE: the invented patients and physiotherapists were removed from this
 * project on request - see `npm run clear:seed`. This script no longer writes
 * them, so re-running it will not bring them back. Patients come from the
 * project's own /users collection; physiotherapist records are created by
 * `npm run set-role` when a physio account is provisioned.
 *
 * The catalogue collections it still seeds (clinics, templates, exercises) are
 * reference data, not people.
 *
 * The project's existing /users, /gym_sessions, /doctors and
 * /prescribed_exercise come from a different pipeline and are never touched.
 *
 * Counts that the UI displays (a clinic's patient count, a physio's caseload)
 * are deliberately NOT stored. They are derived at read time in
 * src/lib/data/*.ts, so they cannot drift out of sync with the rows.
 */

import { adminAuth } from './lib/firebaseAdmin.mjs';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

const db = getFirestore();

export const SEEDED_COLLECTIONS = [
  'clinics', 'physios', 'patients', 'programs', 'templates',
  'exercises', 'sessions', 'adherence', 'outcomes', 'referrals',
  'tickets', 'joinRequests',
];

/** Dates relative to "now" so the dashboard never looks stale. */
const now = new Date();
const at = (daysAgo, hour = 9, minute = 0) => {
  const d = new Date(now);
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return Timestamp.fromDate(d);
};

const CLINICS = [
  { id: 'c1', name: 'Smartan Ortho Clinic',    city: 'Chennai',   status: 'Active' },
  { id: 'c2', name: 'City Sports Rehab',       city: 'Bengaluru', status: 'Active' },
  { id: 'c3', name: 'Northside Physio Centre', city: 'Hyderabad', status: 'At risk' },
];

const PHYSIOS = [
  { id: 'ph1', name: 'Meera Sundaram', email: 'meera.s@smartan.com', clinicId: 'c1', specialization: 'Sports injury',   status: 'Active' },
  { id: 'ph2', name: 'Arjun Prasad',   email: 'arjun.p@smartan.com', clinicId: 'c1', specialization: 'Post-op ortho',   status: 'Active' },
  { id: 'ph3', name: 'Kavya Iyer',     email: 'kavya.i@smartan.com', clinicId: 'c2', specialization: 'Spine & posture', status: 'Active' },
  { id: 'ph4', name: 'Rohit Menon',    email: 'rohit.m@smartan.com', clinicId: 'c3', specialization: 'Neuro rehab',     status: 'At risk' },
  { id: 'ph5', name: 'Sneha Balan',    email: 'sneha.b@smartan.com', clinicId: 'c2', specialization: 'Paediatric',      status: 'Inactive' },
];

const PATIENTS = [
  { id: 'p1', name: 'Anita Rao',     condition: 'ACL reconstruction',     physioId: 'ph1', clinicId: 'c1', programId: 'pr1', status: 'On track',   lastSessionAt: at(0, 9, 0) },
  { id: 'p2', name: 'Rahul Nair',    condition: 'Rotator cuff tear',      physioId: 'ph2', clinicId: 'c1', programId: 'pr2', status: 'On track',   lastSessionAt: at(0, 14, 0) },
  { id: 'p3', name: 'Joseph Kurian', condition: 'Lumbar disc bulge',      physioId: 'ph3', clinicId: 'c2', programId: 'pr3', status: 'At risk',    lastSessionAt: at(2, 10, 0) },
  { id: 'p4', name: 'Divya Menon',   condition: 'Post-op knee (TKR)',     physioId: 'ph1', clinicId: 'c1', programId: 'pr4', status: 'On track',   lastSessionAt: at(0, 11, 30) },
  { id: 'p5', name: 'Suresh Babu',   condition: 'Frozen shoulder',        physioId: 'ph4', clinicId: 'c3', programId: 'pr6', status: 'At risk',    lastSessionAt: at(5, 15, 0) },
  { id: 'p6', name: 'Fatima Sheikh', condition: 'Ankle sprain (grade 2)', physioId: 'ph2', clinicId: 'c1', programId: 'pr5', status: 'Discharged', lastSessionAt: at(8, 12, 0) },
];

const PROGRAMS = [
  { id: 'pr1', name: 'ACL Rehab - Phase 2',    patientId: 'p1', phase: 'Strengthening',  weeks: 6,  progress: 68,  status: 'Active' },
  { id: 'pr2', name: 'Rotator Cuff Recovery',  patientId: 'p2', phase: 'Mobility',       weeks: 8,  progress: 42,  status: 'Active' },
  { id: 'pr3', name: 'Lower Back Mobility',    patientId: 'p3', phase: 'Activation',     weeks: 4,  progress: 25,  status: 'At risk' },
  { id: 'pr4', name: 'Post-op Knee Program',   patientId: 'p4', phase: 'Range of motion',weeks: 10, progress: 55,  status: 'Active' },
  { id: 'pr5', name: 'Ankle Stability',        patientId: 'p6', phase: 'Return to sport',weeks: 6,  progress: 100, status: 'Completed' },
  { id: 'pr6', name: 'Shoulder Mobility',      patientId: 'p5', phase: 'Mobility',       weeks: 8,  progress: 30,  status: 'At risk' },
];

const TEMPLATES = [
  { id: 't1', name: 'ACL Reconstruction Protocol',   focus: 'Knee',       exerciseCount: 18, weeks: 12, status: 'Published' },
  { id: 't2', name: 'Rotator Cuff Conservative',     focus: 'Shoulder',   exerciseCount: 14, weeks: 8,  status: 'Published' },
  { id: 't3', name: 'Lumbar Stabilisation',          focus: 'Lower back', exerciseCount: 12, weeks: 6,  status: 'Published' },
  { id: 't4', name: 'Total Knee Replacement',        focus: 'Knee',       exerciseCount: 20, weeks: 12, status: 'Published' },
  { id: 't5', name: 'Ankle Sprain Return-to-Sport',  focus: 'Ankle',      exerciseCount: 10, weeks: 6,  status: 'Draft' },
];

const EXERCISES = [
  { id: 'e1', image: '/images/exercises/ex1.png',  name: 'Straight Leg Raise',       bodyPart: 'Knee',       difficulty: 'Beginner',     equipment: 'None',            status: 'Published' },
  { id: 'e2', image: '/images/exercises/ex2.png',  name: 'Terminal Knee Extension',  bodyPart: 'Knee',       difficulty: 'Beginner',     equipment: 'Resistance band', status: 'Published' },
  { id: 'e3', image: '/images/exercises/ex5.png',  name: 'Scapular Retraction',      bodyPart: 'Shoulder',   difficulty: 'Beginner',     equipment: 'None',            status: 'Published' },
  { id: 'e4', image: '/images/exercises/ex6.png',  name: 'External Rotation',        bodyPart: 'Shoulder',   difficulty: 'Intermediate', equipment: 'Resistance band', status: 'Published' },
  { id: 'e5', image: '/images/exercises/ex9.png',  name: 'Bird Dog',                 bodyPart: 'Lower back', difficulty: 'Intermediate', equipment: 'Mat',             status: 'Published' },
  { id: 'e6', image: '/images/exercises/ex15.png', name: 'Single Leg Balance',       bodyPart: 'Ankle',      difficulty: 'Intermediate', equipment: 'Balance pad',     status: 'Draft' },
  { id: 'e7', image: '/images/exercises/ex12.png', name: 'Nordic Hamstring Curl',    bodyPart: 'Hamstring',  difficulty: 'Advanced',     equipment: 'Partner',         status: 'Draft' },
];

const SESSIONS = [
  { id: 's1', patientId: 'p1', programId: 'pr1', scheduledAt: at(0, 9, 0),   durationMin: 32, formScore: 91, status: 'Completed' },
  { id: 's2', patientId: 'p4', programId: 'pr4', scheduledAt: at(0, 11, 30), durationMin: 28, formScore: 84, status: 'In progress' },
  { id: 's3', patientId: 'p2', programId: 'pr2', scheduledAt: at(0, 14, 0),  durationMin: 0,  formScore: 0,  status: 'Scheduled' },
  { id: 's4', patientId: 'p3', programId: 'pr3', scheduledAt: at(1, 10, 0),  durationMin: 0,  formScore: 0,  status: 'Missed' },
  { id: 's5', patientId: 'p5', programId: 'pr6', scheduledAt: at(2, 15, 0),  durationMin: 21, formScore: 72, status: 'Completed' },
];

/**
 * A month of session history, so the dashboard charts and "sessions logged"
 * counters are computed from real documents instead of a hardcoded series.
 *
 * Deterministic: a fixed-seed PRNG means re-running the seed produces the same
 * history rather than reshuffling the numbers every time.
 */
function generateSessionHistory() {
  let seed = 20260908;
  const rand = () => {
    // Mulberry32 - small, fast, and stable across Node versions.
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const activePatients = PATIENTS.filter((p) => p.status !== 'Discharged');
  const rows = [];

  // Day 0 is today and is covered by the explicit SESSIONS above, so history
  // starts at yesterday and runs back a month.
  for (let daysAgo = 1; daysAgo <= 30; daysAgo++) {
    const date = new Date(now);
    date.setDate(date.getDate() - daysAgo);
    // Clinics run lighter at the weekend.
    const weekend = date.getDay() === 0 || date.getDay() === 6;
    const count = weekend ? Math.floor(rand() * 3) : 3 + Math.floor(rand() * 5);

    for (let i = 0; i < count; i++) {
      const patient = activePatients[Math.floor(rand() * activePatients.length)];
      const missed = rand() < 0.15;
      rows.push({
        id: `s_h${daysAgo}_${i}`,
        patientId: patient.id,
        programId: patient.programId,
        scheduledAt: at(daysAgo, 8 + Math.floor(rand() * 9), rand() < 0.5 ? 0 : 30),
        durationMin: missed ? 0 : 18 + Math.floor(rand() * 22),
        formScore: missed ? 0 : 60 + Math.floor(rand() * 38),
        status: missed ? 'Missed' : 'Completed',
      });
    }
  }

  return rows;
}

const ADHERENCE = [
  { id: 'a1', patientId: 'p1', assigned: 24, completed: 22, missed: 2, streak: 9, status: 'On track' },
  { id: 'a2', patientId: 'p2', assigned: 24, completed: 19, missed: 5, streak: 4, status: 'On track' },
  { id: 'a3', patientId: 'p3', assigned: 20, completed: 13, missed: 7, streak: 0, status: 'At risk' },
  { id: 'a4', patientId: 'p4', assigned: 30, completed: 26, missed: 4, streak: 6, status: 'On track' },
  { id: 'a5', patientId: 'p5', assigned: 18, completed: 9,  missed: 9, streak: 0, status: 'At risk' },
  { id: 'a6', patientId: 'p6', assigned: 22, completed: 21, missed: 1, streak: 11, status: 'On track' },
];

const OUTCOMES = [
  { id: 'o1', patientId: 'p1', measure: 'Knee ROM (flexion)',         baseline: '85°', latest: '128°', change: '+43°', status: 'On track' },
  { id: 'o2', patientId: 'p2', measure: 'Shoulder abduction',         baseline: '70°', latest: '112°', change: '+42°', status: 'On track' },
  { id: 'o3', patientId: 'p3', measure: 'Oswestry Disability Index',  baseline: '48%', latest: '39%',  change: '-9%',  status: 'Review' },
  { id: 'o4', patientId: 'p4', measure: 'Timed Up & Go',              baseline: '22s', latest: '14s',  change: '-8s',  status: 'On track' },
  { id: 'o5', patientId: 'p6', measure: 'Ankle Y-balance',            baseline: '61%', latest: '94%',  change: '+33%', status: 'Completed' },
];

const REFERRALS = [
  { id: 'r1', patientName: 'Anita Rao',       condition: 'ACL reconstruction',   physioId: 'ph1', raisedAt: at(28), status: 'Accepted' },
  { id: 'r2', patientName: 'Joseph Kurian',   condition: 'Lumbar disc bulge',    physioId: 'ph3', raisedAt: at(22), status: 'Accepted' },
  { id: 'r3', patientName: 'Nikhil Verma',    condition: 'Hamstring strain',     physioId: null,  raisedAt: at(12), status: 'Pending' },
  { id: 'r4', patientName: 'Leela Krishnan',  condition: 'Cervical spondylosis', physioId: null,  raisedAt: at(10), status: 'Pending' },
  { id: 'r5', patientName: 'Vikram Shetty',   condition: 'Meniscus tear',        physioId: 'ph4', raisedAt: at(8),  status: 'Declined' },
];

const TICKETS = [
  { id: 'tk1', subject: 'Patient app not syncing session data',      physioId: 'ph1', priority: 'High',   updatedAt: at(0, 12), status: 'Open' },
  { id: 'tk2', subject: 'Request: add cervical traction exercise',   physioId: 'ph3', priority: 'Low',    updatedAt: at(1, 16), status: 'Pending' },
  { id: 'tk3', subject: 'Adherence report export fails as PDF',      physioId: 'ph2', priority: 'Medium', updatedAt: at(3, 11), status: 'Resolved' },
  { id: 'tk4', subject: 'Camera calibration drift on knee sessions', physioId: 'ph4', priority: 'High',   updatedAt: at(7, 9),  status: 'Resolved' },
];

const JOIN_REQUESTS = [
  { id: 'jr1', name: 'Nikhil Verma',   kind: 'patient', detail: 'Hamstring strain',     clinicId: 'c1', requestedAt: at(0, 8),  status: 'Pending' },
  { id: 'jr2', name: 'Leela Krishnan', kind: 'patient', detail: 'Cervical spondylosis', clinicId: 'c2', requestedAt: at(1, 17), status: 'Pending' },
  { id: 'jr3', name: 'Deepak Rangan',  kind: 'physio',  detail: 'Sports rehab',         clinicId: 'c1', requestedAt: at(2, 13), status: 'Pending' },
];

/**
 * Pull the project's existing /users records in as patients, so the dashboard
 * shows the real people already in this Firebase project alongside the seed.
 */
async function importExistingUsers() {
  const snap = await db.collection('users').get();
  const imported = [];

  snap.forEach((doc) => {
    const u = doc.data();
    if (!u?.name && !u?.email) return;
    imported.push({
      id: `u_${doc.id}`,
      name: u.name || u.email,
      email: u.email ?? null,
      condition: u.condition || 'Not assessed',
      heightCm: u.height_cm ?? null,
      weightKg: u.weight_kg ?? null,
      physioId: 'ph1',
      clinicId: 'c1',
      programId: null,
      status: 'On track',
      lastSessionAt: u.updated_at ?? null,
      // Marks rows that came from the project's own data rather than the seed,
      // so a later --wipe can leave them alone if that becomes useful.
      sourceUserId: doc.id,
    });
  });

  return imported;
}

async function wipe() {
  for (const name of SEEDED_COLLECTIONS) {
    const snap = await db.collection(name).get();
    if (snap.empty) continue;
    const batch = db.batch();
    snap.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    console.log(`  wiped /${name} (${snap.size})`);
  }
}

async function writeAll(name, rows) {
  const batch = db.batch();
  for (const { id, ...data } of rows) {
    batch.set(db.collection(name).doc(id), { ...data, seededAt: Timestamp.now() });
  }
  await batch.commit();
  console.log(`  /${name.padEnd(13)} ${String(rows.length).padStart(2)} docs`);
}

async function main() {
  if (process.argv.includes('--wipe')) {
    console.log('Wiping seeded collections...');
    await wipe();
    console.log();
  }

  const existing = await importExistingUsers();
  if (existing.length) {
    console.log(`Importing ${existing.length} existing /users record(s) as patients.`);
  }

  console.log('Seeding...');
  await writeAll('clinics', CLINICS);
  // Only the project's own users - no invented patients.
  await writeAll('patients', existing);
  await writeAll('templates', TEMPLATES);
  await writeAll('exercises', EXERCISES);

  console.log('\nDone.');
}

main().catch((e) => { console.error('Seed failed:', e.message); process.exit(1); });

/**
 * Strip the invented patients and physiotherapists out of Firestore, leaving
 * only records that correspond to something real in this project.
 *
 *   npm run clear:seed
 *
 * Real means: patients imported from the project's own /users collection
 * (they carry `sourceUserId`), and physiotherapists backed by an actual
 * Firebase Auth account (their document id IS the uid).
 *
 * Rows in other collections that point at a deleted patient are removed with
 * them - an orphaned session or adherence row renders as "Unknown" rather than
 * disappearing, which is worse than not being there at all.
 */

import { adminAuth } from './lib/firebaseAdmin.mjs';
import { getFirestore } from 'firebase-admin/firestore';

const db = getFirestore();

/** Collections whose rows belong to a patient and die with them. */
const PATIENT_OWNED = ['programs', 'adherence', 'sessions', 'outcomes', 'patientAnalytics'];

async function deleteDocs(refs, label) {
  if (!refs.length) return;
  // Firestore caps a batch at 500 writes.
  for (let i = 0; i < refs.length; i += 450) {
    const batch = db.batch();
    refs.slice(i, i + 450).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
  console.log(`  removed ${String(refs.length).padStart(3)} from /${label}`);
}

async function main() {
  // --- Patients: keep only those imported from the project's own /users.
  const patients = await db.collection('patients').get();
  const invented = patients.docs.filter((d) => !d.data().sourceUserId);
  const keptPatients = patients.docs.filter((d) => d.data().sourceUserId);
  const inventedIds = new Set(invented.map((d) => d.id));

  console.log('\nPatients');
  await deleteDocs(invented.map((d) => d.ref), 'patients');
  console.log(`  kept    ${keptPatients.length}: ${keptPatients.map((d) => d.data().name).join(', ') || '(none)'}`);

  console.log('\nRows belonging to those patients');
  for (const name of PATIENT_OWNED) {
    const snap = await db.collection(name).get();
    // patientAnalytics is keyed by patient id; the rest carry a patientId field.
    const dead = snap.docs.filter((d) => inventedIds.has(d.data().patientId ?? d.id));
    await deleteDocs(dead.map((d) => d.ref), name);
  }

  // Referrals and join requests name invented people outright.
  for (const name of ['referrals', 'joinRequests']) {
    const snap = await db.collection(name).get();
    await deleteDocs(snap.docs.map((d) => d.ref), name);
  }

  // --- Physios: keep only those backed by a real Auth account.
  const physios = await db.collection('physios').get();
  // Keyed by uid now, so a real record is one whose id is an Auth account.
  const checks = await Promise.all(
    physios.docs.map((d) => adminAuth.getUser(d.id).then(() => true).catch(() => false))
  );
  const realPhysios = physios.docs.filter((_, i) => checks[i]);
  const fakePhysios = physios.docs.filter((_, i) => !checks[i]);

  console.log('\nPhysiotherapists');
  await deleteDocs(fakePhysios.map((d) => d.ref), 'physios');

  // Rewrite the survivors from their Auth account rather than the seed's
  // invented name, so nothing fictional is left on the record.
  for (const doc of realPhysios) {
    const user = await adminAuth.getUser(doc.id).catch(() => null);
    if (!user) {
      await doc.ref.delete();
      console.log(`  removed /physios/${doc.id} (its Auth account is gone)`);
      continue;
    }
    // Two accounts can share an email local part ('physio@smartan.com' and
    // 'physio@smartan.ai'), so fall back to the full address, not the prefix.
    const name = user.displayName || user.email || user.uid;
    await doc.ref.set(
      { name, email: user.email ?? '', specialization: '', clinicId: '', status: 'Active' },
      { merge: true }
    );
    console.log(`  kept    /physios/${doc.id} -> ${name} <${user.email}>`);
  }

  // --- Any surviving patient must point at a surviving physio.
  const survivors = (await db.collection('physios').get()).docs.map((d) => d.id);
  if (survivors.length && keptPatients.length) {
    const batch = db.batch();
    let moved = 0;
    for (const doc of keptPatients) {
      if (!survivors.includes(doc.data().physioId)) {
        batch.update(doc.ref, { physioId: survivors[0] });
        moved++;
      }
    }
    if (moved) {
      await batch.commit();
      console.log(`\n  reassigned ${moved} patient(s) to /physios/${survivors[0]}`);
    }
  }

  console.log('\nDone.\n');
}

main().catch((e) => { console.error('Failed:', e.message); process.exit(1); });

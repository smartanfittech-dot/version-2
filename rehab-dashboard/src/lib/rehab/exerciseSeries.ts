/**
 * One exercise's recorded sessions, each with its best clip per metric, for
 * the viewer's Progress tab (server only). The numbers come from each clip's
 * display.npz, the corrected values the replay draws, picked as the patient
 * app picks them (lib/sessions/progress.ts). The days and weeks are made in
 * the browser, so they fall on the physio's own calendar.
 *
 * A finished clip never changes, so its readings are kept in memory and its
 * display.npz is downloaded once per server.
 */

import 'server-only';

import { adminBucket } from '@/lib/firebase/admin';
import { analysisBase } from '@/lib/sessions/analysis';
import { buildDisplay } from '@/lib/sessions/display';
import { readNpz } from '@/lib/sessions/npz';
import { bestReadings, clipReadings, type ClipReadings, type ProgressSession } from '@/lib/sessions/progress';
import { listOwnSessionRecords } from '@/lib/sessions/records';

/** The newest clips read for one exercise; older ones drop off the chart. */
const MAX_CLIPS = 120;
const CACHE_LIMIT = 2000;
const cache = new Map<string, ClipReadings>();

async function readingsOf(path: string): Promise<ClipReadings | null> {
  const kept = cache.get(path);
  if (kept) return kept;
  try {
    const [buf] = await adminBucket().file(`${analysisBase(path)}display.npz`).download();
    const readings = clipReadings(buildDisplay(readNpz(buf)));
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
    cache.set(path, readings);
    return readings;
  } catch (error) {
    // 404: still processing, or analysed before display.npz existed.
    if ((error as { code?: number }).code !== 404) console.warn('[exerciseSeries] could not read', path, error);
    return null;
  }
}

/** Daily sessions and initial assessments holding this exercise, newest clips first; general assessments are left out. */
export async function exerciseSessions(patientUid: string, exerciseId: string): Promise<ProgressSession[]> {
  const records = (await listOwnSessionRecords(patientUid)).filter((r) => r.kind !== 'general');
  const jobs = records
    .flatMap((r) =>
      r.exercises
        .filter((e) => e.id === exerciseId)
        .flatMap((e) => e.clips.map((c) => ({ record: r, path: c.path })))
    )
    .sort((a, b) => b.record.start.localeCompare(a.record.start))
    .slice(0, MAX_CLIPS);

  const read = await Promise.all(jobs.map((j) => readingsOf(j.path)));
  const bySession = new Map<string, { record: (typeof jobs)[number]['record']; clips: ClipReadings[] }>();
  jobs.forEach((j, i) => {
    if (!read[i]) return;
    const entry = bySession.get(j.record.id) ?? { record: j.record, clips: [] };
    entry.clips.push(read[i]!);
    bySession.set(j.record.id, entry);
  });
  return [...bySession.values()].map(({ record, clips }) => ({
    id: record.id,
    start: record.start,
    kind: record.kind === 'initial' ? 'initial' : 'session',
    readings: bestReadings(clips),
  }));
}

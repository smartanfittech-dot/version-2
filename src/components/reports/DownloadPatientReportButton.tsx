/**
 * "Download report" - a 7/14/30 day PDF of this patient's own Overview
 * figures, built client-side from the records/clips the page already holds
 * (no extra fetch). `@react-pdf/renderer` is imported dynamically so its
 * (sizeable) PDF engine never lands in the page's main bundle.
 */

'use client';

import React, { useState } from 'react';
import { ChevronDown, Download, Loader2 } from '@/components/icons';
import type { ClipFacts, SessionRecord } from '@/lib/sessions/model';

const WINDOWS = [
  { days: 7 as const, label: '7 days' },
  { days: 14 as const, label: '14 days' },
  { days: 30 as const, label: '30 days' },
];

export function DownloadPatientReportButton({
  records,
  programDays,
  clips,
  patient,
  today,
  className,
}: {
  records: SessionRecord[];
  programDays: { date: string }[];
  clips: Map<string, ClipFacts | null>;
  patient: { name: string; condition: string };
  today: string | null;
  className: string;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const download = async (days: 7 | 14 | 30) => {
    if (!today || busy) return;
    setOpen(false);
    setBusy(true);
    try {
      const [{ pdf }, { buildPatientReport }, { PatientReportDocument }, { captureStageSnapshots }, { captureSessionImages }] =
        await Promise.all([
          import('@react-pdf/renderer'),
          import('@/lib/reports/patientReport'),
          import('@/lib/reports/PatientReportDocument'),
          import('@/components/reports/StageSnapshotCapture'),
          import('@/lib/reports/captureSessionImages'),
        ]);
      const report = buildPatientReport(records, programDays, clips, patient, today, days);

      const images: Record<string, Record<string, import('@/lib/reports/analysisSections').SessionExerciseImages>> = {};
      for (const { session } of report.fullSessions) {
        images[session.id] = await captureSessionImages(session, captureStageSnapshots);
      }

      const blob = await pdf(<PatientReportDocument report={report} images={images} />).toBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${patient.name.replace(/\s+/g, '-').toLowerCase()}-${days}day-report.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('[reports] could not build the patient PDF', err);
      alert('Could not build the report. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} disabled={busy} className={className}>
        {busy ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
        Download report
        <ChevronDown size={14} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full z-20 mt-1 w-40 overflow-hidden rounded-lg border border-sr-line bg-white shadow-lg">
            {WINDOWS.map((w) => (
              <button
                key={w.days}
                type="button"
                onClick={() => download(w.days)}
                className="block w-full px-3.5 py-2 text-left text-sm font-medium text-sr-ink hover:bg-sr-shelf"
              >
                Last {w.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

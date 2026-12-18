/**
 * "Download PDF" for one session - the same `Session` view-model the Sessions
 * tab and replay already hold, rendered as a document instead of a page.
 *
 * Before building the PDF, it also takes real 3D snapshots of each
 * exercise's peak, lowest and riskiest (worst form-score) frame - see
 * `StageSnapshotCapture` for why that needs an off-screen render rather than
 * just grabbing the (not currently open) replay's canvas.
 */

'use client';

import React, { useState } from 'react';
import { Download, Loader2 } from '@/components/icons';
import type { Session } from '@/lib/sessions/model';
import { captureSessionImages } from '@/lib/reports/captureSessionImages';

export function DownloadSessionReportButton({
  session,
  sessionNumber,
  className,
  label = 'PDF',
}: {
  session: Session;
  sessionNumber?: number;
  className: string;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);

  const download = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    try {
      const [{ pdf }, { SessionReportDocument }, { captureStageSnapshots }] = await Promise.all([
        import('@react-pdf/renderer'),
        import('@/lib/reports/SessionReportDocument'),
        import('@/components/reports/StageSnapshotCapture'),
      ]);

      const images = await captureSessionImages(session, captureStageSnapshots);

      const blob = await pdf(
        <SessionReportDocument session={session} sessionNumber={sessionNumber} images={images} />
      ).toBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${session.patient.replace(/\s+/g, '-').toLowerCase()}-session-${sessionNumber ?? session.sessionId}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('[reports] could not build the session PDF', err);
      alert('Could not build the PDF. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <button type="button" onClick={download} disabled={busy} className={className} title="Download this session as a PDF">
      {busy ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
      {label}
    </button>
  );
}

'use client';

/**
 * General Assessment - a quick visit with no condition behind it: pick a few
 * exercises and Send them to the patient's app for today, see how they went.
 * Opens on today's results once something is sent, on the picker otherwise.
 * There is no "Mark completed" here: the patient app drops a general
 * assessment from Home once every exercise on it is filmed, while a
 * `status: completed` would drop it before the patient films anything.
 * Saves into `users/{patientUid}/general_assessment/{date}_{physioUid}`, the
 * same record the mobile assessment app's own screen uses - never into
 * `intake_forms/conditions`, which only "Edit form" touches.
 */

import { useEffect, useState } from 'react';
import { ChevronLeft, Plus, Send, Target } from '@/components/icons';
import GeneralAssessmentPicker, { type CatalogueExercise } from './GeneralAssessmentPicker';
import GeneralAssessmentResults from './GeneralAssessmentResults';
import { ErrorLine, firstNameOf, Loading, ModalHeader, SentMoment, UnsentConfirm, useCloseAfterSent } from './AssessmentParts';
import { notSentText, removedOf, unsentOf, useDay0Picks } from './useDay0Picks';
import { day0Uploaded, resendDay0, type Day0Baseline, type Day0Exercise } from '@/lib/assessments/schema';
import type { SessionRecord } from '@/lib/sessions/records';

type Mode = 'loading' | 'pick' | 'results';

interface GeneralAssessmentModalProps {
  open: boolean;
  onClose: () => void;
  appointmentId: string;
  patientUid: string;
  patientName: string;
  onLoad: (patientUid: string) => Promise<{ ok: boolean; data: { date: string; day0: Day0Baseline; status: 'draft' | 'completed' } | null }>;
  onLoadExercises: () => Promise<{ ok: boolean; data: CatalogueExercise[] }>;
  onUpload: (
    patientUid: string,
    appointmentId: string,
    date: string,
    exercises: Day0Exercise[]
  ) => Promise<{ ok: boolean; message: string }>;
  onLoadPain: (patientUid: string, date: string) => Promise<{ ok: boolean; pain: Record<string, number> }>;
  onLoadRecords: (patientUid: string, date: string) => Promise<{ ok: boolean; records: SessionRecord[] }>;
}

export default function GeneralAssessmentModal({
  open,
  onClose,
  appointmentId,
  patientUid,
  patientName,
  onLoad,
  onLoadExercises,
  onUpload,
  onLoadPain,
  onLoadRecords,
}: GeneralAssessmentModalProps) {
  /** Today's record: its date and what has been sent. The batch being picked is `picks`. */
  const [day0, setDay0] = useState<Day0Baseline>({ date: '', exercises: [], uploadedAt: null });
  const { picks, ref: picksRef, setPicks, toggle, setDose } = useDay0Picks();
  const [mode, setMode] = useState<Mode>('loading');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [catalogue, setCatalogue] = useState<CatalogueExercise[]>([]);
  /** How many went out, while the "sent" moment shows; null otherwise. */
  const [sentCount, setSentCount] = useState<number | null>(null);
  /** On while closing is held back to ask about exercises that were picked but never sent. */
  const [confirmLeave, setConfirmLeave] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setMode('loading');
    setError('');
    setSentCount(null);
    setConfirmLeave(false);

    onLoad(patientUid)
      .then((result) => {
        if (cancelled) return;
        if (!result.ok || !result.data) {
          setError('Could not load today’s general assessment.');
          return;
        }
        setDay0(result.data.day0);
        const sent = day0Uploaded(result.data.day0);
        setPicks(sent.length ? sent : result.data.day0.exercises);
        setMode(day0Uploaded(result.data.day0).length ? 'results' : 'pick');
      })
      .catch((err) => {
        console.error('Failed to load general assessment:', err);
        if (!cancelled) setError('Could not load today’s general assessment.');
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setPicks is a fresh function each render
  }, [open, patientUid, onLoad]);

  useEffect(() => {
    if (!open) return;
    onLoadExercises().then((r) => r.ok && setCatalogue(r.data));
  }, [open, onLoadExercises]);

  useCloseAfterSent(sentCount !== null, onClose);

  if (!open) return null;

  const uploaded = day0Uploaded(day0);
  const firstName = firstNameOf(patientName);
  const unsent = unsentOf(picks, uploaded);
  const removed = removedOf(picks, uploaded);
  const toSend = notSentText(unsent, removed);

  const send = async () => {
    setSending(true);
    setError('');
    const current = picksRef.current;
    const result = await onUpload(patientUid, appointmentId, day0.date, current);
    if (result.ok) {
      setDay0({ ...day0, exercises: current, uploadedAt: new Date().toISOString(), uploaded: resendDay0(uploaded, current) });
      setConfirmLeave(false);
      setSentCount(current.length);
    } else {
      setError(result.message);
    }
    setSending(false);
  };

  const requestClose = () => (toSend ? setConfirmLeave(true) : onClose());

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-sr-ink/60 p-4 backdrop-blur-[2px]">
      <div className="relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <ModalHeader icon={<Target size={19} />} title="General Assessment" subtitle={patientName} onClose={requestClose} />

        {sentCount !== null && (
          <SentMoment
            title={`Sent to ${firstName}’s app`}
            detail={`${sentCount} exercise${sentCount === 1 ? '' : 's'} ready for today`}
          />
        )}

        {confirmLeave && (
          <UnsentConfirm
            changed={[...unsent, ...removed].map((e) => e.name)}
            firstName={firstName}
            sending={sending}
            onSend={() => void send()}
            onLeave={onClose}
            onBack={() => setConfirmLeave(false)}
          />
        )}

        {error && <ErrorLine message={error} />}

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {mode === 'loading' ? (
            <Loading text="Loading today’s general assessment..." />
          ) : mode === 'results' ? (
            <GeneralAssessmentResults
              patientUid={patientUid}
              patientName={patientName}
              date={day0.date}
              sent={uploaded}
              sentAt={day0.uploadedAt}
              onLoadRecords={onLoadRecords}
              onLoadPain={onLoadPain}
            />
          ) : (
            <div className="rounded-lg border border-sr-line p-4">
              <h4 className="text-sm font-semibold text-sr-ink">Today’s exercises</h4>
              <p className="mt-1 text-xs text-sr-muted">
                No condition is recorded for this - pick a few exercises and press Send to put them on the
                patient’s app for today.
              </p>
              <GeneralAssessmentPicker
                catalogue={catalogue}
                picks={picks}
                sentIds={new Set(uploaded.map((u) => u.exerciseId))}
                onToggle={toggle}
                onDose={setDose}
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 border-t border-sr-line bg-sr-shelf px-6 py-4">
          {mode === 'results' ? (
            <>
              <button
                type="button"
                onClick={() => setMode('pick')}
                className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-sr-control bg-white px-4 py-2 text-sm font-semibold text-sr-ink transition-colors hover:bg-sr-shelf"
              >
                <Plus size={15} /> Add exercises
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-sr-primary px-5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-sr-primary-hover"
              >
                Done
              </button>
            </>
          ) : (
            <>
              {uploaded.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMode('results')}
                  className="inline-flex items-center gap-1 text-sm font-semibold text-sr-muted hover:text-sr-ink"
                >
                  <ChevronLeft size={15} /> Today’s results
                </button>
              )}
              <span className="ml-auto text-xs text-sr-muted" role="status">
                {toSend
                  ? toSend
                  : picks.length
                    ? 'Nothing new to send'
                    : 'Nothing picked yet'}
              </span>
              <button
                onClick={() => void send()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sr-primary px-5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-sr-primary-hover disabled:opacity-60"
                disabled={sending || mode === 'loading' || !picks.length || !toSend}
                type="button"
              >
                <Send size={15} />
                {sending ? 'Sending…' : 'Send'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

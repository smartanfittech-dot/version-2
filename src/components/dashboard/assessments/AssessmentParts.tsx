'use client';

/**
 * The pieces the General and Initial assessment windows share: the header,
 * the "sent" moment, the leave-without-sending and film-it-first checks, an
 * error line and the loading spinner.
 */

import { useEffect, useRef, type ReactNode } from 'react';
import { AlertCircle, Send, X } from '@/components/icons';
import './general-assessment.css';

export function ModalHeader({
  icon,
  title,
  subtitle,
  onClose,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  onClose: () => void;
}) {
  return (
    <div
      className="flex items-center justify-between px-6 py-5 text-white"
      style={{ background: 'linear-gradient(90deg, var(--color-sr-dark), var(--color-sr-primary))' }}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15">{icon}</span>
        <div className="min-w-0">
          <h2 className="text-[17px] font-semibold leading-tight">{title}</h2>
          <p className="truncate text-[13px] text-white/75">{subtitle}</p>
        </div>
      </div>
      <button
        onClick={onClose}
        className="rounded-full p-1.5 text-white/80 transition-colors hover:bg-white/15 hover:text-white"
        type="button"
        aria-label="Close"
      >
        <X size={18} />
      </button>
    </div>
  );
}

/** How long the "sent" moment shows before the window closes. */
const SENT_HOLD_MS = 2300;

/** Closes `SENT_HOLD_MS` after `sent` turns on, with the latest onClose so a parent re-rendering mid-moment does not restart the timer. */
export function useCloseAfterSent(sent: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    if (!sent) return;
    const t = setTimeout(() => closeRef.current(), SENT_HOLD_MS);
    return () => clearTimeout(t);
  }, [sent]);
}

/** The moment after Send: the plane leaves, a tick lands, then the window closes. */
export function SentMoment({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="ga-sent absolute inset-0 z-20 flex flex-col items-center justify-center bg-white/95 backdrop-blur-sm" role="status">
      <div className="relative flex h-24 w-24 items-center justify-center">
        <span className="ga-sent-ring absolute inset-0 rounded-full bg-sr-primary/30" />
        <span className="ga-sent-badge absolute inset-0 flex items-center justify-center rounded-full bg-sr-primary shadow-lg">
          <svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="white" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path className="ga-sent-tick" d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
        <span className="ga-sent-plane absolute inset-0 flex items-center justify-center rounded-full bg-sr-primary-soft text-sr-primary">
          <Send size={34} />
        </span>
      </div>
      <div className="ga-sent-text mt-6 text-center">
        <p className="text-lg font-semibold text-sr-ink">{title}</p>
        <p className="mt-1 text-sm text-sr-muted">{detail}</p>
      </div>
    </div>
  );
}

const CAUTION_PRIMARY =
  'rounded-lg bg-sr-primary px-4 py-2 text-sm font-semibold text-white hover:bg-sr-primary-hover disabled:opacity-60';
const CAUTION_SECOND = 'rounded-lg border border-amber-300 bg-white px-4 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-100';

/** An amber card over the window's body, asking before something the physio may not mean. */
function Caution({ title, children, actions }: { title: string; children: ReactNode; actions: ReactNode }) {
  return (
    <div className="absolute inset-x-0 bottom-0 top-19 z-10 flex items-center justify-center bg-white/90 p-6 backdrop-blur-[1px]">
      <div className="w-full max-w-sm rounded-xl border border-amber-200 bg-amber-50 p-5 text-center shadow-lg" role="alertdialog" aria-label={title}>
        <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 text-amber-700">
          <AlertCircle size={20} />
        </span>
        <h3 className="mt-3 text-sm font-semibold text-sr-ink">{title}</h3>
        <p className="mt-1.5 text-sm text-amber-800">{children}</p>
        <div className="mt-4 flex flex-col gap-2">{actions}</div>
      </div>
    </div>
  );
}

/** Asked before closing with exercises picked but not sent, rather than silently leaving the patient without them. */
export function UnsentConfirm({
  changed,
  firstName,
  sending,
  onSend,
  onLeave,
  onBack,
}: {
  /** The exercises picked, changed or removed since the last Send. */
  changed: string[];
  firstName: string;
  sending: boolean;
  onSend: () => void;
  onLeave: () => void;
  onBack: () => void;
}) {
  return (
    <Caution
      title="Leave without sending?"
      actions={
        <>
          <button type="button" onClick={onSend} disabled={sending} className={CAUTION_PRIMARY}>
            {sending ? 'Sending…' : 'Send now'}
          </button>
          <button type="button" onClick={onLeave} className={CAUTION_SECOND}>
            Leave without sending
          </button>
          <button type="button" onClick={onBack} className="text-xs font-semibold text-sr-muted hover:text-sr-ink">
            Go back
          </button>
        </>
      }
    >
      {changed.length === 1 ? `Your change to “${changed[0]}” hasn’t` : `Your changes to ${changed.length} exercises haven’t`} been sent
      to {firstName}’s app yet. If you leave now, the app keeps what it has.
    </Caution>
  );
}

/**
 * Asked when an exercise the patient never filmed on Day 0 is added to a plan:
 * it goes through the physical exam first.
 */
export function NotFilmedConfirm({
  name,
  firstName,
  onExam,
  onBack,
}: {
  name: string;
  firstName: string;
  onExam: () => void;
  onBack: () => void;
}) {
  return (
    <Caution
      title="Film it in the physical exam first"
      actions={
        <>
          <button type="button" onClick={onExam} className={CAUTION_PRIMARY}>
            Go to physical exam
          </button>
          <button type="button" onClick={onBack} className={CAUTION_SECOND}>
            Stay on the plan
          </button>
        </>
      }
    >
      “{name}” wasn’t in {firstName}’s physical exam. Send it to their app from the physical exam so they film it; once it’s sent it goes
      into the plan.
    </Caution>
  );
}

export function ErrorLine({ message }: { message: string }) {
  return (
    <div className="mx-6 mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
      <AlertCircle size={16} className="mt-0.5 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

export function Loading({ text }: { text: string }) {
  return (
    <div className="flex items-center justify-center py-12">
      <div className="text-center">
        <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-sr-control border-t-sr-primary" />
        <p className="mt-4 text-sm text-sr-body">{text}</p>
      </div>
    </div>
  );
}

/** The patient's first name, for "Sent to Asha's app". */
export const firstNameOf = (patientName: string) => patientName.split(' ')[0] || 'the patient';

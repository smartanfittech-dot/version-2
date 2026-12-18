/**
 * The physiotherapist's practice code, and the patients waiting on it - the
 * body of the Join requests page, laid out as the wireflow draws it: the
 * waiting list on the left, the code and how joining works on the right. The QR is
 * rendered on the server and arrives as an SVG string - this component only
 * decides whether it is on screen, so opening the modal costs nothing.
 *
 * The code is OPTIONAL and the waiting card is not. Both halves failed
 * independently on the server, and a physio who cannot be shown their code
 * must still be shown the patients waiting on it - otherwise those patients
 * wait forever behind a dashboard that looks perfectly normal.
 */

'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, QrCode, X } from '@/components/icons';
import type { PhysioJoinRequest } from '@/lib/patients/physioOnboarding';
import type { OnboardingState } from '@/app/dashboard/physio/onboarding-actions';

export interface WaitingJoinRequest extends PhysioJoinRequest {
  /**
   * Which queue this came from, when a page merges more than one - e.g.
   * Reminder's own page also shows requests made with the shared practice
   * code. Only `decide` needs it, to route the decision to the right one.
   */
  kind?: string;
  /** Shown next to the name when a page mixes more than one join channel. */
  sourceLabel?: string;
}

function relative(iso: string | null): string {
  if (!iso) return '';
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString();
}

export interface CodeCopy {
  codeTitle?: string;
  codeHint?: string;
  steps?: [string, string][];
}

const PRACTICE_COPY: Required<CodeCopy> = {
  codeTitle: 'Your physio code',
  codeHint: 'Patients type this into the Smartan app to ask to join you',
  steps: [
    ['Downloads the app and types your code', 'Anyone with the code can ask; nobody is added automatically'],
    ['Their request arrives here', 'It waits under "Waiting for you" until you decide'],
    ['You accept or decline', 'Accepting adds them to your patients'],
    ['You assign a program', 'From Programs, on the days you choose'],
  ],
};

export default function PracticeCodeRow({
  code,
  qr,
  publishable = true,
  requests,
  requestsFailed = false,
  decide,
  wording,
}: {
  /** Absent when the code could not be issued or read. */
  code?: string;
  joinUrl?: string;
  qr?: string;
  /**
   * False when `joinUrl` points at localhost or a per-deploy preview host.
   * The code itself is still correct and still copyable; only the link and
   * the printable QR are withheld.
   */
  publishable?: boolean;
  requests: WaitingJoinRequest[];
  /** True when the list could not be loaded, which is NOT an empty list. */
  requestsFailed?: boolean;
  decide: (patientUid: string, accept: boolean, kind?: string) => Promise<OnboardingState>;
  /** Wording for a code other than the practice code (e.g. Reminder's). Defaults to the practice code's. */
  wording?: CodeCopy;
}) {
  const text = { ...PRACTICE_COPY, ...wording };
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null);
  const codeRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // Escape closes the modal, which a pointer-only close button does not cover.
  useEffect(() => {
    if (!showQr) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowQr(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showQr]);

  /*
   * `navigator.clipboard` is undefined on a plain-http origin that is not
   * localhost, and can reject even where it exists. Falling back to selecting
   * the code leaves the physio one keystroke from copying it, which beats a
   * button that silently does nothing.
   */
  const copy = async () => {
    if (!code) return;
    try {
      if (!navigator.clipboard) throw new Error('no clipboard');
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      const node = codeRef.current;
      if (!node) return;
      const range = document.createRange();
      range.selectNodeContents(node);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      setToast({ text: 'Press Ctrl+C to copy the selected code.', ok: true });
    }
  };

  /* The SVG has no intrinsic size, so the canvas is given one here. */
  const downloadPng = () => {
    if (!code || !qr) return;
    const image = new Image();
    const svg = new Blob([qr], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(svg);

    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 1024;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        setToast({ text: 'Could not build the image. Try again.', ok: false });
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 1024, 1024);
      ctx.drawImage(image, 0, 0, 1024, 1024);
      URL.revokeObjectURL(url);

      const link = document.createElement('a');
      link.href = canvas.toDataURL('image/png');
      link.download = `${code}.png`;
      link.click();
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      setToast({ text: 'Could not build the image. Try again.', ok: false });
    };
    image.src = url;
  };

  const run = (r: WaitingJoinRequest, accept: boolean) => {
    const busyKey = r.patientUid + (r.kind ?? '');
    setBusyId(busyKey);
    decide(r.patientUid, accept, r.kind)
      .then((res) => setToast({ text: res.message, ok: res.ok }))
      .catch(() => setToast({ text: 'Something went wrong. Please try again.', ok: false }))
      .finally(() => setBusyId(null));
  };
  
  
  const outline =
    'inline-flex items-center gap-1.5 rounded-lg border border-sr-control bg-white px-3 py-2 text-sm font-semibold text-sr-ink transition-colors hover:bg-sr-shelf disabled:cursor-not-allowed disabled:text-sr-muted disabled:hover:bg-white';
  const filled =
    'inline-flex items-center gap-1.5 rounded-lg bg-sr-primary px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-sr-primary-hover disabled:cursor-not-allowed disabled:bg-sr-control';
  const button = outline;

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1.55fr_1fr]">
      {/* Waiting for you */}
      <section className="rounded-xl border border-sr-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-2 pt-4">
          <h2 className="text-[15px] font-semibold text-sr-ink">Waiting for you</h2>
          <p className="text-xs text-sr-muted">Accepting adds them to your patients</p>
        </div>

        {/* A failure is never reported as an empty list: a physio falsely told
            nobody is waiting will not look again, and the patient waits. */}
        {requestsFailed ? (
          <p className="px-4 pb-5 pt-2 text-sm text-sr-muted">
            We couldn&apos;t load the list of patients waiting. Refresh to try again.
          </p>
        ) : requests.length === 0 ? (
          <p className="px-4 pb-5 pt-2 text-sm text-sr-muted">
            No one is waiting. Share your code and new patients appear here.
          </p>
        ) : (
          <ul className="divide-y divide-sr-line">
            {requests.map((r) => {
              const busyKey = r.patientUid + (r.kind ?? '');
              return (
              <li key={r.patientUid + (r.kind ?? '')} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
                <span className="h-10 w-1 flex-shrink-0 rounded-full bg-sr-line" aria-hidden="true" />
                <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-sr-primary-soft text-sm font-semibold text-sr-primary-hover">
                  {r.patientName
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((w) => w[0]?.toUpperCase())
                    .join('')}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-[15px] font-semibold text-sr-ink">{r.patientName}</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-sr-blue-soft px-2 py-0.5 text-xs font-medium text-sr-blue">
                      <span className="h-1.5 w-1.5 rounded-full bg-current" /> New
                    </span>
                    {r.sourceLabel && (
                      <span className="inline-flex items-center rounded-full bg-sr-control/60 px-2 py-0.5 text-[11px] font-medium text-sr-muted">
                        {r.sourceLabel}
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-xs text-sr-muted">
                    {r.patientEmail || 'No email on file'} · Requested {relative(r.createdAt)}
                    {r.code && <> · code {r.code}</>}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={busyId === busyKey}
                  onClick={() => run(r, false)}
                  className={outline}
                >
                  Decline
                </button>
                <button
                  type="button"
                  disabled={busyId === busyKey}
                  onClick={() => run(r, true)}
                  className={filled}
                >
                  Accept
                </button>
              </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="grid gap-4">
        {/* Practice code. When it could not be resolved the card says so; an
            empty space would read as "there is no code" rather than "we could
            not load it". */}
        <section className="rounded-xl border border-sr-line bg-white p-4">
          <h2 className="text-[15px] font-semibold text-sr-ink">{text.codeTitle}</h2>

          {code ? (
            <>
              <p
                ref={codeRef}
                className="mt-4 break-all text-center text-3xl font-bold tracking-tight text-sr-primary-hover sm:text-4xl"
              >
                {code}
              </p>
              <p className="mt-1.5 text-center text-[13px] text-sr-muted">
                {text.codeHint}
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button type="button" onClick={copy} className={outline}>
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? 'Copied' : 'Copy code'}
                </button>
                {/* Disabled rather than hidden when the origin is not publishable:
                    a missing button reads as a missing feature, and the physio
                    would never learn there is a setting to fix. */}
                <button
                  type="button"
                  onClick={() => setShowQr(true)}
                  disabled={!publishable}
                  title={publishable ? undefined : 'Unavailable until APP_URL is a public address'}
                  className={outline}
                >
                  <QrCode size={14} /> Show QR
                </button>
              </div>

              {!publishable && (
                <p className="mt-3 text-center text-xs text-sr-muted">
                  The QR would point at a temporary address, so it is turned off. Set{' '}
                  <span className="font-mono">APP_URL</span> to the public site to turn it back on.
                </p>
              )}
            </>
          ) : (
            <p className="mt-3 text-sm text-sr-muted">
              Your practice code could not be loaded. Refresh, or contact support if it persists.
            </p>
          )}
        </section>

        {/* How a patient joins you - the flow as it actually runs. */}
        <section className="rounded-xl border border-sr-line bg-white p-4">
          <h2 className="text-[15px] font-semibold text-sr-ink">How a patient joins you</h2>
          <ol className="mt-3 grid gap-3">
            {text.steps.map(([title, detail], i) => (
              <li key={title} className="flex gap-3">
                <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-sr-primary-soft text-xs font-semibold text-sr-primary-hover">
                  {i + 1}
                </span>
                <span>
                  <span className="block text-sm font-semibold text-sr-ink">{title}</span>
                  <span className="block text-xs text-sr-muted">{detail}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      {showQr && code && qr && publishable && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Practice code QR"
          onClick={() => setShowQr(false)}
        >
          <div
            className="bg-white rounded-2xl p-6 w-full max-w-sm text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <p className="font-semibold text-sr-ink">Scan to join</p>
              <button
                type="button"
                onClick={() => setShowQr(false)}
                aria-label="Close"
                className="text-gray-400 hover:text-gray-700"
              >
                <X size={18} />
              </button>
            </div>

            <div
              className="mt-4 mx-auto w-full max-w-[260px] [&>svg]:w-full [&>svg]:h-auto"
              dangerouslySetInnerHTML={{ __html: qr }}
            />

            <p className="mt-4 font-mono font-bold text-lg text-sr-ink break-all">
              {code}
            </p>

            <button
              type="button"
              onClick={downloadPng}
              className={`${button} mt-5 w-full justify-center border-sr-line text-sr-body hover:border-sr-primary/30 hover:bg-sr-primary-soft hover:text-sr-primary-hover`}
            >
              <Download size={14} /> Download PNG
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed top-6 right-6 px-4 py-3 rounded-lg shadow-lg z-50 text-white ${
            toast.ok ? 'bg-sr-primary' : 'bg-red-500'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}

/**
 * A QR a physio can print and put up in their clinic: scanning it sends a
 * patient to `/download`, a plain page with the two store links - not tied to
 * any join code or patient. The QR is rendered server-side and arrives as an
 * SVG string, same as the join-code QR this sits next to.
 */

'use client';

import { useState } from 'react';
import { Download } from '@/components/icons';

export default function AppDownloadQr({
  url,
  qr,
  publishable = true,
}: {
  /** Absent when the origin isn't publishable - see `isPublishableOrigin`. */
  url?: string;
  qr?: string;
  publishable?: boolean;
}) {
  const [toast, setToast] = useState<string | null>(null);

  /*
   * The logo is drawn in solid white directly over the QR's own modules,
   * sized to fill it (100%), so it reads as cut into the QR itself in its
   * own white/dark palette. `qr-watermark-white.png` is a hard-thresholded
   * mask (no soft/grainy partial-alpha edges) - the raw logo art is only
   * ~5% darker than white and has compression speckle, so a smooth alpha
   * gradient reads as noisy; a crisp on/off edge doesn't. Despite the large
   * footprint, it's a thin outline - under 7% of modules are touched,
   * measured directly, well inside the ~30% 'H' error correction (see the
   * join-requests page) recovers.
   */
  const downloadPng = () => {
    if (!qr) return;
    const SIZE = 1200;
    const LOGO = SIZE;
    const LOGO_OFFSET = Math.round((SIZE - LOGO) / 2);

    const qrImage = new Image();
    const qrBlob = new Blob([qr], { type: 'image/svg+xml' });
    const qrUrl = URL.createObjectURL(qrBlob);

    const fail = () => {
      URL.revokeObjectURL(qrUrl);
      setToast('Could not build the image. Try again.');
    };

    qrImage.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = SIZE;
      canvas.height = SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(qrUrl);
        fail();
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, SIZE, SIZE);
      ctx.drawImage(qrImage, 0, 0, SIZE, SIZE);
      URL.revokeObjectURL(qrUrl);

      const finish = () => {
        const link = document.createElement('a');
        link.href = canvas.toDataURL('image/png');
        link.download = 'get-the-app-qr.png';
        link.click();
      };

      const mark = new window.Image();
      mark.onload = () => {
        ctx.drawImage(mark, LOGO_OFFSET, LOGO_OFFSET, LOGO, LOGO);
        finish();
      };
      // No logo is a cosmetic miss, not a reason to withhold the QR.
      mark.onerror = finish;
      mark.src = '/images/branding/qr-watermark-white.png';
    };
    qrImage.onerror = fail;
    qrImage.src = qrUrl;
  };

  return (
    <section className="rounded-xl border border-sr-line bg-white p-4 text-center">
      <h2 className="text-[15px] font-semibold text-sr-ink">Get the app</h2>
      <p className="mt-1 text-[13px] text-sr-muted">
        Print this QR for your clinic. Scanning it sends a patient straight to the Android and iOS download links.
      </p>

      {!publishable || !qr ? (
        <p className="mt-4 text-xs text-sr-muted">
          {publishable
            ? 'The QR could not be generated. Refresh to try again.'
            : 'Unavailable until the site has a public address.'}
        </p>
      ) : (
        <>
          {/* The logo is cut directly into the QR's own modules, in crisp
              white - see downloadPng's comment. */}
          <div className="relative mx-auto mt-4 w-full max-w-55 [&>svg]:h-auto [&>svg]:w-full">
            <div dangerouslySetInnerHTML={{ __html: qr }} />
            <img src="/images/branding/qr-watermark-white.png" alt="" className="pointer-events-none absolute inset-0 h-full w-full" />
          </div>
          <p className="mt-3 break-all text-xs text-sr-muted">{url}</p>
          <button
            type="button"
            onClick={downloadPng}
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-sr-control bg-white px-3 py-2 text-sm font-semibold text-sr-ink transition-colors hover:bg-sr-shelf"
          >
            <Download size={14} /> Download PNG
          </button>
        </>
      )}

      {toast && <p className="mt-2 text-xs text-red-600">{toast}</p>}
    </section>
  );
}

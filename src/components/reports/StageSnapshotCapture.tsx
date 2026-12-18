/**
 * Off-screen 3D snapshot capture, for the session PDF
 *
 * The replay's `captureStage()` grabs whatever the live, visible canvas is
 * currently showing - it never asks for a specific frame. A PDF download has
 * no open replay, so this mounts the same `SmplxStage`/`MhrStage` the replay
 * uses in a detached, off-screen host, steps it to each requested frame, and
 * reads the canvas once R3F's always-on render loop has drawn it
 * (`preserveDrawingBuffer: true` on both stages means the buffer survives
 * until we grab it, so the only real risk is timing, not a cleared buffer).
 *
 * Best-effort: a frame that fails to capture (WebGL unsupported, context
 * lost, an MHR frame whose solve hasn't landed yet) comes back with `dataUrl:
 * null` and an `error` saying why, so the PDF can show that reason instead of
 * a blank box - never failing the whole document.
 *
 * Always the "front" view - the one view the clip's own capture data
 * actually defines (the angle the phone was really held at), with the joint
 * skeleton and angle gauge on. "Side" is a fixed world-axis guess
 * (StageRig.tsx) that has no idea which way a given clip's body is actually
 * facing, so it was landing on the back as often as a side - "front" is the
 * only direction that tracks the real capture, which for a body-facing
 * exercise recorded from the patient's side (as most standing/stepping
 * exercises are) already reads as a side-on picture.
 */

'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import dynamic from 'next/dynamic';
import type { ClipFacts } from '@/lib/sessions/model';
import type { FigureGauge } from '@/lib/sessions/display';

const SmplxStage = dynamic(() => import('@/components/sessions/SmplxStage'), { ssr: false });
const MhrStage = dynamic(() => import('@/components/sessions/MhrStage'), { ssr: false });

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface StageSnapshot {
  dataUrl: string | null;
  /** Why `dataUrl` is null; absent when the capture succeeded. */
  error?: string;
}

/** One still to capture: the clip frame to step to, and the angle gauge (if any) to show on it. */
export interface StageCaptureRequest {
  frame: number;
  gauge: FigureGauge | null;
}

/** The gauge's own name and number for this exact frame, e.g. "KNEE 131°" - null where it shows nothing. */
function gaugeLabel(gauge: FigureGauge | null, frame: number): string | null {
  const at = gauge?.frames[frame];
  if (!at) return null;
  return `${at.caption} ${at.value}${at.unit}`.trim().toUpperCase();
}

/**
 * The live replay's own gauge pill is a DOM overlay (`<Html>`, SkeletonOverlay.tsx)
 * positioned over the canvas - real for an on-screen replay, invisible to
 * `canvas.toDataURL()`, which only ever sees the WebGL draw. So the label
 * is burned into the still itself here, in a plain 2D pass over the capture,
 * the one way it can actually reach a raster image.
 */
function withLabel(source: HTMLCanvasElement, label: string | null): string {
  if (!label) return source.toDataURL('image/png');
  const out = document.createElement('canvas');
  out.width = source.width;
  out.height = source.height;
  const ctx = out.getContext('2d');
  if (!ctx) return source.toDataURL('image/png');
  ctx.drawImage(source, 0, 0);

  ctx.font = '600 20px system-ui, -apple-system, sans-serif';
  const padX = 14;
  const padY = 8;
  const w = ctx.measureText(label).width + padX * 2;
  const h = 20 + padY * 2;
  const x = 14;
  const y = out.height - h - 14;
  const r = 10;

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fillStyle = 'rgba(10, 26, 19, 0.82)';
  ctx.fill();

  ctx.fillStyle = '#eafff2';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + padX, y + h / 2 + 1);

  return out.toDataURL('image/png');
}

function Capture({
  facts,
  requests,
  onDone,
}: {
  facts: ClipFacts;
  requests: StageCaptureRequest[];
  onDone: (images: StageSnapshot[]) => void;
}) {
  const frameRef = useRef(0);
  const hostRef = useRef<HTMLDivElement>(null);
  // A real prop, not a ref: the gauge has to reach SkeletonOverlay through a
  // React render, unlike the frame number, which the stage's own render loop
  // reads straight off `frameRef` every tick.
  const [gauge, setGauge] = useState<FigureGauge | null>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const images: StageSnapshot[] = [];
      for (const { frame: f, gauge: g } of requests) {
        frameRef.current = f;
        setGauge(g);
        // A handful of render-loop ticks for the mesh to re-pose (and, for MHR, its worker solve to land)
        // and for the gauge prop change above to actually reach the stage's render.
        for (let i = 0; i < 8 && !cancelled; i++) await nextFrame();
        if (!cancelled) await wait(150);
        if (cancelled) return;
        try {
          // The first frame of a clip is usually the slow one - the GLTF model and
          // its dressing assets are still loading - so a missing canvas gets a few
          // more rounds of waiting before this frame is given up on.
          let canvas = hostRef.current?.querySelector('canvas');
          for (let tries = 0; !canvas && tries < 4 && !cancelled; tries++) {
            await wait(400);
            canvas = hostRef.current?.querySelector('canvas');
          }
          if (cancelled) return;
          if (!canvas) {
            images.push({
              dataUrl: null,
              error:
                'No 3D canvas rendered for this clip - the body model may have failed to load, or this browser has no WebGL available.',
            });
            continue;
          }
          const dataUrl = withLabel(canvas, gaugeLabel(g, f));
          if (!dataUrl || dataUrl === 'data:,') {
            images.push({ dataUrl: null, error: 'The 3D canvas rendered but produced an empty image (likely a 0×0 or still-blank frame).' });
            continue;
          }
          images.push({ dataUrl });
        } catch (err) {
          images.push({
            dataUrl: null,
            error: `The browser blocked reading the 3D canvas: ${err instanceof Error ? err.message : String(err)}`,
          });
        }
      }
      if (!cancelled) onDone(images);
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- requests/facts/onDone are fixed for this capture's one lifetime.
  }, []);

  return (
    <div ref={hostRef} style={{ position: 'fixed', left: -9999, top: 0, width: 480, height: 360 }} aria-hidden="true">
      {facts.rig === 'mhr' ? (
        <MhrStage clip={facts.clip} frameRef={frameRef} gauge={gauge} showJoints view="front" />
      ) : (
        <SmplxStage clip={facts.clip} frameRef={frameRef} gauge={gauge} showJoints view="front" />
      )}
    </div>
  );
}

/**
 * Captures one snapshot per requested frame, in order - `{ dataUrl }` on
 * success, `{ dataUrl: null, error }` on failure, never a thrown error.
 * Mounts a throwaway React root off-screen and tears it down when done -
 * never call this from inside the app's own render tree.
 */
export function captureStageSnapshots(facts: ClipFacts, requests: StageCaptureRequest[]): Promise<StageSnapshot[]> {
  if (!requests.length) return Promise.resolve([]);
  if (typeof document === 'undefined') {
    return Promise.resolve(requests.map(() => ({ dataUrl: null, error: 'No browser available to render the 3D model.' })));
  }

  return new Promise((resolve) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    let root: Root | null = createRoot(host);

    const cleanup = () => {
      // Unmounting synchronously during the render that triggered this would warn; defer one tick.
      setTimeout(() => {
        root?.unmount();
        root = null;
        host.remove();
      }, 0);
    };

    // Longer than one frame's worst case (8 ticks + 150ms + up to four 400ms
    // retries) times every frame this clip asks for, so the extra time given
    // to a slow-loading model is never the reason the whole clip times out.
    const timeout = setTimeout(() => {
      cleanup();
      resolve(requests.map(() => ({ dataUrl: null, error: 'Timed out waiting for the 3D model to render - it may still be loading.' })));
    }, 25000);

    try {
      root.render(
        <Capture
          facts={facts}
          requests={requests}
          onDone={(images) => {
            clearTimeout(timeout);
            cleanup();
            resolve(images);
          }}
        />
      );
    } catch (err) {
      console.warn('[reports] could not start the stage capture', err);
      clearTimeout(timeout);
      cleanup();
      resolve(
        requests.map(() => ({
          dataUrl: null,
          error: `Could not start the 3D viewer: ${err instanceof Error ? err.message : String(err)}`,
        }))
      );
    }
  });
}

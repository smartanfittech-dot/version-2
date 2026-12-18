/**
 * MHR solve store
 *
 * The replay draws the same clip in two viewports. Both read from one solve
 * here rather than solving twice: one worker, one vertex cache per clip, with
 * subscribers told as frames land.
 *
 * Only the most recent clip is kept — a 475-frame clip is ~105 MB of vertices —
 * and the worker (holding the decoded model asset) is terminated once nothing
 * is watching, so closing the replay gives the memory back.
 */

import type { GarmentPiece } from './mhrSolver.worker';

export const MHR_ASSET_URL = '/models/mhr_asset_v1.bin';
/** The mobile app's tee and shorts for the MHR body (assets/models/mhr_garments_v1.bin.br, unpacked). */
export const MHR_GARMENTS_URL = '/models/mhr_garments_v1.bin';

export type { GarmentPiece };

export type MhrSolveStatus = 'loading' | 'solving' | 'ready' | 'error';

export interface MhrSolveState {
  clipUrl: string;
  status: MhrSolveStatus;
  error: string | null;
  faces: Uint16Array | null;
  vertexCount: number;
  /** Solved vertex buffers by frame; null until that frame lands. */
  frames: (Float32Array | null)[];
  solved: number;
  total: number;
  worstJointMm: number | null;
  /** The clothes fitted to this patient, or null until (or unless) they load. */
  garments: { pieces: GarmentPiece[]; maskedIndex: Uint16Array | null } | null;
  /** Bumped on every change, so React can subscribe with a cheap snapshot. */
  version: number;
}

type WorkerMessage =
  | { type: 'meta'; job: number; frames: number; fps: number; vertexCount: number; faces: Uint16Array }
  | { type: 'frame'; job: number; index: number; verts: Float32Array }
  | { type: 'garments'; job: number; pieces: GarmentPiece[]; maskedIndex: Uint16Array | null }
  | { type: 'done'; job: number; worstJointMm: number; msPerFrame: number }
  | { type: 'error'; job: number; message: string };

let worker: Worker | null = null;
let jobCounter = 0;
let current: { job: number; state: MhrSolveState } | null = null;
let refs = 0;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function emit() {
  if (current) current.state = { ...current.state, version: current.state.version + 1 };
  listeners.forEach((l) => l());
}

function ensureWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./mhrSolver.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<WorkerMessage>) => {
    const msg = e.data;
    if (!current || msg.job !== current.job) return;
    const s = current.state;

    switch (msg.type) {
      case 'meta':
        current.state = {
          ...s,
          status: 'solving',
          faces: msg.faces,
          vertexCount: msg.vertexCount,
          frames: new Array(msg.frames).fill(null),
          total: msg.frames,
        };
        break;
      case 'garments':
        current.state = { ...s, garments: { pieces: msg.pieces, maskedIndex: msg.maskedIndex } };
        break;
      case 'frame':
        // Mutated in place: copying a 475-slot array per frame buys nothing.
        s.frames[msg.index] = msg.verts;
        s.solved++;
        break;
      case 'done':
        current.state = { ...s, status: 'ready', worstJointMm: msg.worstJointMm };
        if (msg.worstJointMm >= 1) {
          console.warn(`[mhr] solved joints drift ${msg.worstJointMm} mm from the clip's own joints`);
        }
        break;
      case 'error':
        current.state = { ...s, status: 'error', error: msg.message };
        break;
    }
    emit();
  };
  worker.onerror = (e) => {
    if (current) current.state = { ...current.state, status: 'error', error: e.message || 'worker failed' };
    emit();
  };
  return worker;
}

/** Start (or reuse) the solve for a clip. */
export function requestMhrSolve(clipUrl: string): void {
  if (current && current.state.clipUrl === clipUrl && current.state.status !== 'error') return;

  const w = ensureWorker();
  if (current) w.postMessage({ type: 'cancel', job: current.job });

  const job = ++jobCounter;
  current = {
    job,
    state: {
      clipUrl,
      status: 'loading',
      error: null,
      faces: null,
      vertexCount: 0,
      frames: [],
      solved: 0,
      total: 0,
      worstJointMm: null,
      garments: null,
      version: 0,
    },
  };
  w.postMessage({ type: 'solve', job, assetUrl: MHR_ASSET_URL, clipUrl, garmentsUrl: MHR_GARMENTS_URL });
  emit();
}

export function getMhrSolve(clipUrl: string): MhrSolveState | null {
  return current && current.state.clipUrl === clipUrl ? current.state : null;
}

/** useSyncExternalStore-shaped subscribe that also holds the worker alive. */
export function subscribeMhrSolve(listener: () => void): () => void {
  listeners.add(listener);
  refs++;
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
  return () => {
    listeners.delete(listener);
    refs--;
    if (refs > 0) return;
    // Grace period: switching exercises unmounts and remounts the stages.
    idleTimer = setTimeout(() => {
      if (refs > 0) return;
      worker?.terminate();
      worker = null;
      current = null;
    }, 1500);
  };
}

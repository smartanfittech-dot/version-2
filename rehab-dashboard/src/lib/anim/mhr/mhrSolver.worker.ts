/**
 * MHR solve worker
 *
 * A frame costs ~5M multiply-adds (shape blend plus the sparse corrective MLP),
 * roughly 20 ms each, so a 475-frame clip is ten seconds of solid work. Doing
 * it here keeps the replay orbitable while the body is solved, and keeps the
 * 27 MB model asset's decoded arrays off the page's heap entirely.
 *
 * Protocol (in):  { type: 'solve', job, assetUrl, clipUrl, garmentsUrl? }
 *                 { type: 'cancel', job }
 *         (out):  { type: 'meta', job, frames, fps, vertexCount, faces }
 *                 { type: 'garments', job, pieces, maskedIndex }  (once, when the clothes load)
 *                 { type: 'frame', job, index, verts }        (transferred)
 *                 { type: 'done', job, worstJointMm, msPerFrame }
 *                 { type: 'error', job, message }
 */

import { decodeBlob, MhrSolver, type Blob } from './mhrLbs.js';
import Garments, { type GarmentAsset, type WrapBinding } from './garments.js';

type InMessage =
  | { type: 'solve'; job: number; assetUrl: string; clipUrl: string; garmentsUrl?: string }
  | { type: 'cancel'; job: number };

const ctx = self as unknown as {
  postMessage: (msg: unknown, transfer?: Transferable[]) => void;
  onmessage: ((e: MessageEvent<InMessage>) => void) | null;
};

let assetUrlLoaded = '';
let assetPromise: Promise<{ asset: Blob; solver: MhrSolver }> | null = null;
let activeJob = 0;

async function fetchBuffer(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} HTTP ${res.status}`);
  return res.arrayBuffer();
}

function loadAsset(url: string) {
  if (!assetPromise || assetUrlLoaded !== url) {
    assetUrlLoaded = url;
    assetPromise = fetchBuffer(url).then((buf) => {
      const asset = decodeBlob(buf);
      return { asset, solver: new MhrSolver(asset) };
    });
    // A failed fetch must not poison every later attempt.
    assetPromise.catch(() => {
      assetPromise = null;
    });
  }
  return assetPromise;
}

/*
 * The clothes: the mobile app's tee and shorts, cut for the MHR body. Loaded
 * once and kept; each clip fits them to its own patient. Optional - a missing
 * or broken file leaves the body bare, as the mobile viewer does.
 */
let garmentsUrlLoaded = '';
let garmentsPromise: Promise<Blob | null> | null = null;

function loadGarments(url: string) {
  if (!garmentsPromise || garmentsUrlLoaded !== url) {
    garmentsUrlLoaded = url;
    garmentsPromise = fetchBuffer(url)
      .then((buf) => decodeBlob(buf))
      .catch((err) => {
        console.warn('[mhr] garments unavailable', err);
        garmentsPromise = null;
        return null;
      });
  }
  return garmentsPromise;
}

/** The tee and shorts, and their colours - as mhr_viewer.js dresses the body. */
const GARMENT_PIECES: [string, number][] = [
  ['tee', 0x31b29f],
  ['shorts', 0x2d3b45],
];

export interface GarmentPiece {
  tag: string;
  colour: number;
  faces: Uint16Array;
  /** Fitted at rest; the page rewrites it every frame from the binding. */
  fitted: Float32Array;
  binding: WrapBinding;
}

/**
 * Fit the garments to this patient's resting body and bind them to its
 * surface - mhr_viewer.js's toSolverSpace() and dress(), word for word.
 */
function dressPatient(raw: Blob, asset: Blob, rest: Float32Array, faces: Uint16Array) {
  // Each clip gets its own copy: the conversion below rewrites the arrays in place.
  const g: GarmentAsset = {};
  for (const [k, v] of Object.entries(raw)) g[k] = v.slice() as never;

  // They were cut from `base_shape`: centimetres, feet at the origin, Y up. The
  // solver hands back metres turned a half circle about X. Converted once.
  const S = 0.01;
  const turn = (src: ArrayLike<number>, dst: Float32Array) => {
    for (let i = 0; i < src.length; i += 3) {
      dst[i] = src[i] * S;
      dst[i + 1] = -src[i + 1] * S;
      dst[i + 2] = -src[i + 2] * S;
    }
    return dst;
  };
  for (const [tag] of GARMENT_PIECES) {
    const v = g[`${tag}_verts`] as Float32Array | undefined;
    if (v) turn(v, v);
  }
  g.v_template = turn(asset.base_shape, new Float32Array(asset.base_shape.length));

  const normals = Garments.meshNormals(rest, faces);
  const vertTris = Garments.vertexTriangles(faces, rest.length / 3);
  const pieces: GarmentPiece[] = [];
  for (const [tag, colour] of GARMENT_PIECES) {
    if (!g[`${tag}_verts`]) continue;
    const fitted = Garments.fit(g, tag, rest);
    const binding = Garments.wrapBind(g, tag, fitted, rest, normals, vertTris, faces);
    pieces.push({ tag, colour, faces: new Uint16Array(g[`${tag}_faces`] as ArrayLike<number>), fitted, binding });
  }

  // The skin under the clothes is not drawn, so it cannot poke through. A
  // triangle goes only when all three corners are covered, which keeps a clean
  // edge along each hem.
  let maskedIndex: Uint16Array | null = null;
  const hidden = g.hidden as Uint8Array | undefined;
  if (hidden) {
    const kept: number[] = [];
    for (let f = 0; f < faces.length; f += 3) {
      const a = faces[f], b = faces[f + 1], c = faces[f + 2];
      if (hidden[a] && hidden[b] && hidden[c]) continue;
      kept.push(a, b, c);
    }
    maskedIndex = new Uint16Array(kept);
  }
  return { pieces, maskedIndex };
}

/** Let queued 'cancel' messages run between frames. */
const yieldTask = () => new Promise<void>((r) => setTimeout(r, 0));

async function solve(job: number, assetUrl: string, clipUrl: string, garmentsUrl?: string) {
  const [{ asset, solver }, clipBuf, garments] = await Promise.all([
    loadAsset(assetUrl),
    fetchBuffer(clipUrl),
    garmentsUrl ? loadGarments(garmentsUrl) : Promise.resolve(null),
  ]);
  if (job !== activeJob) return;

  const clip = decodeBlob(clipBuf);
  if (!clip.mhr_shape || !clip.mhr_pose) throw new Error('clip has no mhr_shape/mhr_pose');

  const frames = clip.mhr_pose.shape[0];
  const nShape = clip.mhr_shape.shape[1];
  const nPose = clip.mhr_pose.shape[1];
  const joints = clip.joints as Float32Array | undefined;
  const fps = clip.fps?.length ? clip.fps[0] : 30;

  const faces = new Uint16Array(asset.faces);
  ctx.postMessage({
    type: 'meta',
    job,
    frames,
    fps,
    vertexCount: solver.nVerts,
    faces,
  });

  if (garments) {
    try {
      // The rest body for this patient: their shape, no pose. That is what the
      // garment is fitted to and bound against.
      const rest = new Float32Array(
        solver.frame(clip.mhr_shape.subarray(0, nShape) as Float32Array, new Float32Array(nPose), true)
      );
      const { pieces, maskedIndex } = dressPatient(garments, asset, rest, faces);
      ctx.postMessage({ type: 'garments', job, pieces, maskedIndex });
    } catch (err) {
      console.warn('[mhr] could not dress the body', err);
    }
    if (job !== activeJob) return;
  }

  let worstJointMm = 0;
  const t0 = performance.now();

  for (let f = 0; f < frames; f++) {
    const out = solver.frame(
      clip.mhr_shape.subarray(f * nShape, (f + 1) * nShape) as Float32Array,
      clip.mhr_pose.subarray(f * nPose, (f + 1) * nPose) as Float32Array,
      true
    );

    // The handover's integration check: the solved skeleton against the
    // joints shipped in the clip, which the clinical angles are read from.
    if (joints) {
      const base = f * solver.nJoints * 3;
      for (let j = 0; j < solver.nJoints; j++) {
        const o = base + j * 3;
        const mm =
          Math.hypot(
            solver.skel[j * 8] / 100 - joints[o],
            solver.skel[j * 8 + 1] / -100 - joints[o + 1],
            solver.skel[j * 8 + 2] / -100 - joints[o + 2]
          ) * 1000;
        if (mm > worstJointMm) worstJointMm = mm;
      }
    }

    // frame() reuses its buffer, so hand over a copy.
    const verts = new Float32Array(out);
    ctx.postMessage({ type: 'frame', job, index: f, verts }, [verts.buffer]);

    await yieldTask();
    if (job !== activeJob) return;
  }

  ctx.postMessage({
    type: 'done',
    job,
    worstJointMm: Math.round(worstJointMm * 1000) / 1000,
    msPerFrame: Math.round(((performance.now() - t0) / Math.max(1, frames)) * 10) / 10,
  });
}

ctx.onmessage = (e) => {
  const msg = e.data;
  if (msg.type === 'cancel') {
    if (msg.job === activeJob) activeJob = 0;
    return;
  }
  if (msg.type === 'solve') {
    activeJob = msg.job;
    solve(msg.job, msg.assetUrl, msg.clipUrl, msg.garmentsUrl).catch((err: unknown) => {
      ctx.postMessage({
        type: 'error',
        job: msg.job,
        message: err instanceof Error ? err.message : String(err),
      });
    });
  }
};

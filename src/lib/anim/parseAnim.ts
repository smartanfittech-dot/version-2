/**
 * ANIM binary parser
 *
 * The pose pipeline emits one .bin per clip. Layout (little-endian), verified
 * byte-for-byte against the sample clips:
 *
 *   Header (16 bytes)   "ANIM" | version u16 | n_frames u16 | n_bones u16
 *                       | fps f32 | hips_idx u16
 *   Bone indices        n_bones   x u16     -> index into skeleton.bones
 *   Timestamps          n_frames  x f32     -> seconds
 *   Root translations   n_frames  x 3 x f32
 *   Quaternions         n_frames  x n_bones x 4 x f32  (x, y, z, w)
 *
 * The indices are positions in the GLB skeleton's bone array, so a frame is
 * applied by writing each quaternion onto `skeleton.bones[boneIndex]`.
 */

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface AnimClip {
  version: number;
  frameCount: number;
  boneCount: number;
  fps: number;
  hipsIndex: number;
  /** Position in the skeleton's bone array for each animated bone. */
  boneIndices: number[];
  /** Seconds, one per frame. */
  timestamps: number[];
  rootTranslations: { x: number; y: number; z: number }[];
  /** frames[f][b] is the quaternion for boneIndices[b]. */
  frames: Quat[][];
  duration: number;
}

const MAGIC = 'ANIM';

export function parseAnim(buffer: ArrayBuffer): AnimClip {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (magic !== MAGIC) {
    throw new Error(`Not an ANIM clip (magic "${magic}")`);
  }

  const version = view.getUint16(4, true);
  const frameCount = view.getUint16(6, true);
  const boneCount = view.getUint16(8, true);
  const fps = view.getFloat32(10, true);
  const hipsIndex = view.getUint16(14, true);

  let offset = 16;

  const boneIndices: number[] = [];
  for (let i = 0; i < boneCount; i++, offset += 2) {
    boneIndices.push(view.getUint16(offset, true));
  }

  const timestamps: number[] = [];
  for (let i = 0; i < frameCount; i++, offset += 4) {
    timestamps.push(view.getFloat32(offset, true));
  }

  const rootTranslations: AnimClip['rootTranslations'] = [];
  for (let i = 0; i < frameCount; i++, offset += 12) {
    rootTranslations.push({
      x: view.getFloat32(offset, true),
      y: view.getFloat32(offset + 4, true),
      z: view.getFloat32(offset + 8, true),
    });
  }

  const expected = offset + frameCount * boneCount * 16;
  if (expected !== buffer.byteLength) {
    // Not fatal — read what is there — but a mismatch means the layout drifted.
    console.warn(
      `[parseAnim] size mismatch: header implies ${expected} bytes, file is ${buffer.byteLength}`
    );
  }

  const frames: Quat[][] = [];
  for (let f = 0; f < frameCount; f++) {
    const frame: Quat[] = [];
    for (let b = 0; b < boneCount; b++) {
      const o = offset + (f * boneCount + b) * 16;
      if (o + 16 > buffer.byteLength) break;
      frame.push({
        x: view.getFloat32(o, true),
        y: view.getFloat32(o + 4, true),
        z: view.getFloat32(o + 8, true),
        w: view.getFloat32(o + 12, true),
      });
    }
    frames.push(frame);
  }

  return {
    version,
    frameCount,
    boneCount,
    fps: fps > 0 ? fps : 30,
    hipsIndex,
    boneIndices,
    timestamps,
    rootTranslations,
    frames,
    duration: frameCount / (fps > 0 ? fps : 30),
  };
}

export async function loadAnim(url: string): Promise<AnimClip> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load clip: ${res.status}`);
  return parseAnim(await res.arrayBuffer());
}

/* ---------- derived metrics ---------- */

/** Angle in degrees between two quaternions. */
export function quatAngleDeg(a: Quat, b: Quat): number {
  const dot = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w);
  return (2 * Math.acos(Math.min(1, dot)) * 180) / Math.PI;
}

/**
 * Per-frame motion energy: how far the whole skeleton rotated since the
 * previous frame. Drives the activity trace under the player and is a
 * reasonable stand-in for rep cadence without a rep detector.
 */
export function motionEnergy(clip: AnimClip): number[] {
  const out: number[] = [0];
  for (let f = 1; f < clip.frames.length; f++) {
    let sum = 0;
    const prev = clip.frames[f - 1];
    const cur = clip.frames[f];
    for (let b = 0; b < cur.length; b++) {
      if (prev[b]) sum += quatAngleDeg(prev[b], cur[b]);
    }
    out.push(sum);
  }
  return out;
}

/** Total rotation per bone across the clip — a crude range-of-motion proxy. */
export function boneRange(clip: AnimClip): { boneIndex: number; degrees: number }[] {
  return clip.boneIndices.map((boneIndex, b) => {
    let max = 0;
    const first = clip.frames[0]?.[b];
    if (first) {
      for (const frame of clip.frames) {
        const q = frame[b];
        if (q) max = Math.max(max, quatAngleDeg(first, q));
      }
    }
    return { boneIndex, degrees: Math.round(max) };
  });
}

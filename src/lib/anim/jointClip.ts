/**
 * Joint clips
 *
 * Both capture pipelines ship per-frame 3D joint positions alongside the body
 * parameters: MHR (127 joints, seated and lying) and SMPL-X (55 joints,
 * standing). Kinematics, reps and view framing only need those joints, so they
 * are written once here against a small index map per rig.
 *
 * Clip frame: metres, +Y down, +Z away from the camera. `jointAt` returns the
 * upright render frame (Y and Z negated — the 180° turn about X the stages
 * apply to the body).
 */

import { decodeBlob, type Blob } from './mhr/mhrLbs.js';
import { angleAt, type AngleSeries, type TripleJointKey } from './kinematics';
import { repsFromAngles, type RepBoundary } from './reps';

export type Rig = 'mhr' | 'smplx';

export interface JointClip {
  kind: Rig;
  url: string;
  frameCount: number;
  fps: number;
  duration: number;
  jointCount: number;
  /** frameCount x jointCount x 3, clip frame. */
  joints: Float32Array;
  /** Body offset from the capture camera (render frame); null when not exported. */
  cameraOffset: [number, number, number] | null;
}

/**
 * The leg chain the overlay draws, as the patient app does: pelvis, both hips,
 * knees, ankles and toes — nine dots and eight bones (Archive
 * assets/web/smpl_viewer.js and mhr_viewer.js, LEG_JOINTS / LEG_BONES).
 */
export interface SkeletonLayout {
  joints: number[];
  bones: [number, number][];
}

/** The joints each rig must name for framing, trails and the joint overlay. */
export interface JointMap {
  pelvis: number;
  hipL: number;
  hipR: number;
  neck: number;
  wristL: number;
  wristR: number;
  triples: Record<TripleJointKey, [number, number, number]>;
  legs: SkeletonLayout;
}

/** Decode a clip blob and pull out the fields every rig shares. */
export function decodeJointClip(buffer: ArrayBuffer, url: string, kind: Rig): { clip: JointClip; blob: Blob } {
  const blob = decodeBlob(buffer);
  const joints = blob.joints;
  if (!joints) throw new Error(`Not a ${kind} clip (no joints)`);
  const [frameCount, jointCount] = joints.shape;
  const rawFps = blob.fps?.length ? blob.fps[0] : 0;
  const fps = rawFps > 0 ? rawFps : 30;
  return {
    blob,
    clip: {
      kind,
      url,
      frameCount,
      fps,
      duration: frameCount / fps,
      jointCount,
      joints: joints as Float32Array,
      cameraOffset: medianCameraOffset(blob, frameCount),
    },
  };
}

/** Joint position in the upright render frame. */
export function jointAt(clip: JointClip, frame: number, joint: number): [number, number, number] {
  const o = (frame * clip.jointCount + joint) * 3;
  return [clip.joints[o], -clip.joints[o + 1], -clip.joints[o + 2]];
}

/**
 * Which joints the Trajectory toggle traces a path through.
 *
 * Wrists alone miss the point for a leg exercise — nothing moves there on a
 * hamstring curl or a glute bridge, so the trail looked empty. Once the
 * reviewer has pinned joints to read their angle, those are plainly the ones
 * they care about and the trail follows them instead; with none pinned yet,
 * the ankles and wrists cover most exercises' moving limb by default.
 */
export function trailJointIndices(map: JointMap, pinned: TripleJointKey[]): number[] {
  if (pinned.length) return pinned.map((k) => map.triples[k]?.[1]).filter((i): i is number => i != null);
  return [map.triples.ankleL?.[1], map.triples.ankleR?.[1], map.wristL, map.wristR].filter(
    (i): i is number => i != null
  );
}

/**
 * Per-frame joint angles, keyed like the portal's so the kinematics and rep
 * panels read every rig the same way. Trunk rotation is left out: it is a
 * horizontal-plane twist, which means nothing for a body lying down.
 */
export function angleSeries(clip: JointClip, map: JointMap): AngleSeries {
  const series: AngleSeries = {};
  for (const [key, [a, b, c]] of Object.entries(map.triples) as [TripleJointKey, [number, number, number]][]) {
    const out: number[] = new Array(clip.frameCount);
    for (let f = 0; f < clip.frameCount; f++) {
      out[f] = angleAt(jointAt(clip, f, a), jointAt(clip, f, b), jointAt(clip, f, c)) ?? NaN;
    }
    series[key] = out;
  }
  return series;
}

/**
 * How far an angle travels across the clip, trimmed to the 2nd-98th
 * percentile so one bad frame cannot pick the wrong side, while a limb that
 * passes briefly through its extremes still reads its real range.
 */
export function travelOf(series: number[] | undefined): number {
  const values = (series ?? []).filter(Number.isFinite).sort((a, b) => a - b);
  if (values.length < 2) return 0;
  const at = (q: number) => values[Math.round(q * (values.length - 1))];
  return at(0.98) - at(0.02);
}

export const repsFromSeries = (series: AngleSeries): RepBoundary[] => repsFromAngles(series);

/**
 * Where the body stood relative to the capture camera, in the upright render
 * frame, so the replay can look at it from where the phone was.
 *
 * `cam_t` is estimated per frame and its depth is noisy (metres of swing within
 * one take), so the median is used: one steady placement along the camera's
 * real line of sight rather than a body that lurches toward the lens.
 */
function medianCameraOffset(blob: Blob, frameCount: number): [number, number, number] | null {
  const t = blob.cam_t;
  if (!t || t.length < frameCount * 3) return null;
  const median = (k: number) => {
    const v = Array.from({ length: frameCount }, (_, f) => t[f * 3 + k]).sort((a, b) => a - b);
    return v[Math.floor(v.length / 2)];
  };
  return [median(0), -median(1), -median(2)];
}

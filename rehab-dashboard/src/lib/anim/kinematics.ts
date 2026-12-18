/**
 * Joint kinematics
 *
 * The portal derives ROM from the posed avatar: for each frame it reads three
 * bones' world positions and takes the angle at the middle one (ROM_TRIPLES in
 * SkeletalAnimationViewer). Same idea here, with the triples expressed as
 * indices into the avatar GLB's skeleton — which is exactly what the clip's
 * bone indices already address.
 *
 * Skeleton (mixamorig9): 0 Hips · 1 Spine · 2 Spine1 · 4 Neck · 5 Head
 *   7/8/9/10    LeftShoulder, LeftArm, LeftForeArm, LeftHand
 *   31/32/33/34 RightShoulder, RightArm, RightForeArm, RightHand
 *   55/56/57/58 LeftUpLeg, LeftLeg, LeftFoot, LeftToeBase
 *   60/61/62/63 RightUpLeg, RightLeg, RightFoot, RightToeBase
 */

/** Joints measured as a three-bone angle. */
export type TripleJointKey =
  | 'shoulderL' | 'shoulderR'
  | 'elbowL' | 'elbowR'
  | 'hipL' | 'hipR'
  | 'kneeL' | 'kneeR'
  | 'ankleL' | 'ankleR'
  | 'spine' | 'neck';

/**
 * `hipShoulderRot` is the portal's "Trunk Rot": the twist between the pelvis and
 * the shoulder girdle, which is an axis-vs-axis angle rather than a three-bone
 * one, so it is measured separately in AvatarStage.
 */
export type JointKey = TripleJointKey | 'hipShoulderRot';

/** [outer, vertex, outer] — the angle is measured at the middle bone. */
export const JOINT_TRIPLES: Record<TripleJointKey, [number, number, number]> = {
  shoulderL: [7, 8, 9],
  shoulderR: [31, 32, 33],
  elbowL: [8, 9, 10],
  elbowR: [32, 33, 34],
  hipL: [0, 55, 56],
  hipR: [0, 60, 61],
  kneeL: [55, 56, 57],
  kneeR: [60, 61, 62],
  ankleL: [56, 57, 58],
  ankleR: [61, 62, 63],
  spine: [0, 2, 4],
  neck: [2, 4, 5],
};

export const JOINT_LABELS: Record<JointKey, string> = {
  elbowL: 'L Elbow',
  elbowR: 'R Elbow',
  kneeL: 'L Knee',
  kneeR: 'R Knee',
  hipL: 'L Hip',
  hipR: 'R Hip',
  shoulderL: 'L Shoulder',
  shoulderR: 'R Shoulder',
  ankleL: 'L Ankle',
  ankleR: 'R Ankle',
  spine: 'Spine',
  neck: 'Neck',
  hipShoulderRot: 'Trunk Rot',
};

/** Bone indices the trunk-rotation axes are read from. */
export const TRUNK_BONES = { hipL: 55, hipR: 60, shoulderL: 8, shoulderR: 32 } as const;

export interface JointMetric {
  joint: JointKey;
  label: string;
  /** Range of motion across the clip, in degrees. */
  rom: number;
  stats: { min: number; mean: number; max: number };
  /** Angular velocity in deg/s. */
  velocityStats: { min: number; mean: number; max: number };
  angles: number[];
}

export type AngleSeries = Partial<Record<JointKey, number[]>>;

/** Angle at point b, in degrees. */
export function angleAt(
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number]
): number | null {
  const bax = a[0] - b[0], bay = a[1] - b[1], baz = a[2] - b[2];
  const bcx = c[0] - b[0], bcy = c[1] - b[1], bcz = c[2] - b[2];
  const magA = Math.hypot(bax, bay, baz);
  const magC = Math.hypot(bcx, bcy, bcz);
  if (magA === 0 || magC === 0) return null;
  let cos = (bax * bcx + bay * bcy + baz * bcz) / (magA * magC);
  cos = Math.max(-1, Math.min(1, cos));
  return (Math.acos(cos) * 180) / Math.PI;
}

/**
 * Twist between the pelvis and the shoulder girdle, in degrees, taken in the
 * horizontal plane (the portal's hipShoulderRot). Positive = shoulders rotated
 * left of the hips.
 */
export function trunkRotation(
  hipL: [number, number, number],
  hipR: [number, number, number],
  shoulderL: [number, number, number],
  shoulderR: [number, number, number]
): number {
  const hip = Math.atan2(hipL[2] - hipR[2], hipL[0] - hipR[0]);
  const shoulder = Math.atan2(shoulderL[2] - shoulderR[2], shoulderL[0] - shoulderR[0]);
  let delta = ((shoulder - hip) * 180) / Math.PI;
  while (delta > 180) delta -= 360;
  while (delta < -180) delta += 360;
  return delta;
}

const round = (n: number) => Math.round(n * 10) / 10;

/** Turn raw per-frame angles into the metrics the panel displays. */
export function summarise(series: AngleSeries, fps: number): JointMetric[] {
  const out: JointMetric[] = [];

  for (const key of Object.keys(JOINT_LABELS) as JointKey[]) {
    const angles = (series[key] || []).filter((v) => Number.isFinite(v));
    if (angles.length < 2) continue;

    const min = Math.min(...angles);
    const max = Math.max(...angles);
    const mean = angles.reduce((a, b) => a + b, 0) / angles.length;

    // Signed frame-to-frame velocity, so Peak- and Peak+ read as they do in the portal.
    const velocities: number[] = [];
    for (let i = 1; i < angles.length; i++) {
      velocities.push((angles[i] - angles[i - 1]) * fps);
    }
    const vMin = velocities.length ? Math.min(...velocities) : 0;
    const vMax = velocities.length ? Math.max(...velocities) : 0;
    const vMean = velocities.length
      ? velocities.reduce((a, b) => a + Math.abs(b), 0) / velocities.length
      : 0;

    out.push({
      joint: key,
      label: JOINT_LABELS[key],
      rom: Math.round(max - min),
      stats: { min: round(min), mean: round(mean), max: round(max) },
      velocityStats: { min: Math.round(vMin), mean: Math.round(vMean), max: Math.round(vMax) },
      angles,
    });
  }

  return out.sort((a, b) => b.rom - a.rom);
}

/** Portal's colour scale for a ROM value. */
export function romTone(rom: number) {
  if (rom > 60) return { bg: 'bg-emerald-100', text: 'text-emerald-700', bar: '#10b981' };
  if (rom > 30) return { bg: 'bg-amber-100', text: 'text-amber-700', bar: '#f59e0b' };
  return { bg: 'bg-gray-100', text: 'text-gray-600', bar: '#9ca3af' };
}

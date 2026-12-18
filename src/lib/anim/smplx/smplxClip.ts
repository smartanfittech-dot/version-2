/**
 * SMPL-X clips — standing exercises.
 *
 * The pipeline exports, per frame, each of the 55 SMPL-X joints' local
 * axis-angle rotation (`pose`) and the posed joint positions (`joints`), plus
 * the subject's rest skeleton (`j_rest`). Forward kinematics from `j_rest` and
 * `pose` reproduces `joints` exactly, so writing `pose` onto the bones of the
 * neutral SMPL-X GLB — same joint order, no rest rotations — poses the avatar
 * the way the capture saw it.
 */

import { decodeJointClip, type JointClip, type JointMap } from '../jointClip';

export type SmplxClip = JointClip & {
  kind: 'smplx';
  /** frameCount x 55 x 3 local axis-angle rotations, clip frame. */
  pose: Float32Array;
  /** This patient's rest mesh (10,475 x 3), when the pipeline shipped it - dresses the body. */
  vShaped?: Float32Array;
  /** Their rest joints (55+ x 3), which go with `vShaped`. */
  jRest?: Float32Array;
};

/** SMPL-X's vertex count: a `v_shaped` of any other size is not this body. */
const SMPLX_VERTS = 10475;

/** Canonical SMPL-X joint order (and the GLB skin's). */
const J = {
  pelvis: 0, hipL: 1, hipR: 2, spine1: 3, kneeL: 4, kneeR: 5, spine2: 6,
  ankleL: 7, ankleR: 8, spine3: 9, footL: 10, footR: 11, neck: 12,
  collarL: 13, collarR: 14, head: 15, shoulderL: 16, shoulderR: 17,
  elbowL: 18, elbowR: 19, wristL: 20, wristR: 21,
} as const;

export const SMPLX_JOINTS = 55;

export const SMPLX_MAP: JointMap = {
  pelvis: J.pelvis,
  hipL: J.hipL,
  hipR: J.hipR,
  neck: J.neck,
  wristL: J.wristL,
  wristR: J.wristR,
  triples: {
    shoulderL: [J.spine3, J.shoulderL, J.elbowL],
    shoulderR: [J.spine3, J.shoulderR, J.elbowR],
    elbowL: [J.shoulderL, J.elbowL, J.wristL],
    elbowR: [J.shoulderR, J.elbowR, J.wristR],
    hipL: [J.spine1, J.hipL, J.kneeL],
    hipR: [J.spine1, J.hipR, J.kneeR],
    kneeL: [J.hipL, J.kneeL, J.ankleL],
    kneeR: [J.hipR, J.kneeR, J.ankleR],
    ankleL: [J.kneeL, J.ankleL, J.footL],
    ankleR: [J.kneeR, J.ankleR, J.footR],
    spine: [J.pelvis, J.spine3, J.neck],
    neck: [J.spine3, J.neck, J.head],
  },
  legs: {
    joints: [
      J.pelvis, J.hipL, J.hipR, J.kneeL, J.kneeR, J.ankleL, J.ankleR, J.footL, J.footR,
      J.spine3, J.shoulderL, J.shoulderR, J.elbowL, J.elbowR, J.wristL, J.wristR,
    ],
    bones: [
      [J.pelvis, J.hipL], [J.pelvis, J.hipR],
      [J.hipL, J.kneeL], [J.hipR, J.kneeR],
      [J.kneeL, J.ankleL], [J.kneeR, J.ankleR],
      [J.ankleL, J.footL], [J.ankleR, J.footR],
      // Torso and arms, so the overlay reaches hand to hip rather than stopping at the legs.
      [J.pelvis, J.spine3],
      [J.spine3, J.shoulderL], [J.spine3, J.shoulderR],
      [J.shoulderL, J.elbowL], [J.shoulderR, J.elbowR],
      [J.elbowL, J.wristL], [J.elbowR, J.wristR],
    ],
  },
};

export function parseSmplxClip(buffer: ArrayBuffer, url: string): SmplxClip {
  const { clip, blob } = decodeJointClip(buffer, url, 'smplx');
  const pose = blob.pose;
  if (!pose || pose.shape[1] !== SMPLX_JOINTS) throw new Error('Not an SMPL-X clip (no 55-joint pose)');
  const vShaped = blob.v_shaped as Float32Array | undefined;
  const jRest = blob.j_rest as Float32Array | undefined;
  const body =
    vShaped instanceof Float32Array && vShaped.length === SMPLX_VERTS * 3 && jRest instanceof Float32Array && jRest.length >= SMPLX_JOINTS * 3
      ? { vShaped, jRest }
      : {};
  return { ...clip, kind: 'smplx', pose: pose as Float32Array, ...body };
}

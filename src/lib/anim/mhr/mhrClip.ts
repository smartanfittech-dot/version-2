/**
 * MHR clips — seated and lying exercises.
 *
 * MHR ships no mesh, only the per-frame shape and pose parameters that generate
 * one, plus the 127 joint positions the solver produces from them. The solver
 * reproduces those joints exactly, so kinematics read them directly and the
 * mesh is solved only for drawing (see mhrStore).
 */

import { decodeJointClip, type JointClip, type JointMap } from '../jointClip';

export type MhrClip = JointClip & { kind: 'mhr' };

/**
 * MHR joint indices, read off the skeleton's hierarchy and rest pose (the
 * asset carries no names). Left is the body's own left, +X at rest.
 */
const J = {
  pelvis: 1,
  hipL: 2, kneeL: 3, ankleL: 4, ballL: 7, toeL: 8,
  hipR: 18, kneeR: 19, ankleR: 20, ballR: 23, toeR: 24,
  spineLow: 34, chest: 37, neck: 110, head: 113,
  shoulderL: 75, elbowL: 76, wristL: 77,
  shoulderR: 39, elbowR: 40, wristR: 41,
} as const;

export const MHR_MAP: JointMap = {
  pelvis: J.pelvis,
  hipL: J.hipL,
  hipR: J.hipR,
  neck: J.neck,
  wristL: J.wristL,
  wristR: J.wristR,
  triples: {
    shoulderL: [J.chest, J.shoulderL, J.elbowL],
    shoulderR: [J.chest, J.shoulderR, J.elbowR],
    elbowL: [J.shoulderL, J.elbowL, J.wristL],
    elbowR: [J.shoulderR, J.elbowR, J.wristR],
    hipL: [J.spineLow, J.hipL, J.kneeL],
    hipR: [J.spineLow, J.hipR, J.kneeR],
    kneeL: [J.hipL, J.kneeL, J.ankleL],
    kneeR: [J.hipR, J.kneeR, J.ankleR],
    ankleL: [J.kneeL, J.ankleL, J.ballL],
    ankleR: [J.kneeR, J.ankleR, J.ballR],
    spine: [J.pelvis, J.chest, J.neck],
    neck: [J.chest, J.neck, J.head],
  },
  // Toe 8 is 0.143m forward of ankle 4, which is what makes it the toe and not
  // the heel; the joints between them are twist joints and carry no anatomy.
  legs: {
    joints: [
      J.pelvis, J.hipL, J.hipR, J.kneeL, J.kneeR, J.ankleL, J.ankleR, J.toeL, J.toeR,
      J.spineLow, J.chest, J.shoulderL, J.shoulderR, J.elbowL, J.elbowR, J.wristL, J.wristR,
    ],
    bones: [
      [J.pelvis, J.hipL], [J.pelvis, J.hipR],
      [J.hipL, J.kneeL], [J.hipR, J.kneeR],
      [J.kneeL, J.ankleL], [J.kneeR, J.ankleR],
      [J.ankleL, J.toeL], [J.ankleR, J.toeR],
      // Torso and arms, so the overlay reaches hand to hip rather than stopping at the legs.
      [J.pelvis, J.spineLow], [J.spineLow, J.chest],
      [J.chest, J.shoulderL], [J.chest, J.shoulderR],
      [J.shoulderL, J.elbowL], [J.shoulderR, J.elbowR],
      [J.elbowL, J.wristL], [J.elbowR, J.wristR],
    ],
  },
};

export function parseMhrClip(buffer: ArrayBuffer, url: string): MhrClip {
  const { clip, blob } = decodeJointClip(buffer, url, 'mhr');
  if (!blob.mhr_pose || !blob.mhr_shape) throw new Error('Not an MHR clip (no mhr_pose / mhr_shape)');
  return clip as MhrClip;
}

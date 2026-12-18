/**
 * Camera rig shared by the replay stages.
 *
 * The parent owns the playback clock; each stage reports the world-space box
 * its body occupies across the clip, and this frames it from the capture
 * camera's point of view.
 */

'use client';

import React, { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { jointAt, type JointClip } from '@/lib/anim/jointClip';

/**
 * The patient app's stage, so a replay here looks like the one on the phone
 * (Archive assets/web/smpl_viewer.html, smpl_viewer.js, mhr_viewer.js,
 * lib/ui/body_colour.dart): a dark sage wash behind a sage body, lit by a
 * hemisphere light, a white key and a green rim, with no tone mapping.
 */
export const APP_BACKDROP = 'linear-gradient(#07100C, #16231B)';
export const APP_BODY_COLOUR = '#9FB8AB';
export const APP_BODY_ROUGHNESS = 0.68;

export function StageLights() {
  return (
    <>
      <hemisphereLight args={['#bfd4c8', '#0b1410', 0.9]} />
      <directionalLight position={[2.5, 4, 3]} intensity={1.15} color="#ffffff" />
      <directionalLight position={[-2.5, 1.5, -3]} intensity={0.5} color="#6fe3a8" />
    </>
  );
}

export interface Fit {
  center: THREE.Vector3;
  size: THREE.Vector3;
}

export type ControlsHandle = React.MutableRefObject<{ target: THREE.Vector3; update: () => void } | null>;

/**
 * Where the reviewer stands.
 *
 * `front` keeps the angle the clip was shot from — the phone sits in front of
 * the patient, so the capture direction is the front view. The other three are
 * fixed world directions, since nothing in the clip defines them.
 */
export type StageView = 'front' | 'side' | '3q' | 'top';

const FIXED_VIEWS: Record<Exclude<StageView, 'front'>, THREE.Vector3> = {
  side: new THREE.Vector3(1, 0, 0),
  '3q': new THREE.Vector3(0.75, 0.25, 0.75).normalize(),
  // Not exactly overhead: straight down leaves the camera's up vector
  // undefined and the body spins on the smallest orbit.
  top: new THREE.Vector3(0, 1, 0.08).normalize(),
};

/** Every frame's joints through `matrix`, padded for the body around them. */
export function clipJointsBox(clip: JointClip, matrix: THREE.Matrix4, pad: number): THREE.Box3 {
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  for (let f = 0; f < clip.frameCount; f++) {
    for (let j = 0; j < clip.jointCount; j++) {
      box.expandByPoint(p.fromArray(jointAt(clip, f, j)).applyMatrix4(matrix));
    }
  }
  return box.expandByScalar(pad);
}

/**
 * Look at the body from the capture camera's side.
 *
 * The stages place the body at its offset from the phone, so the camera sits
 * on the line from the capture position (the origin) through the body, backed
 * off or brought in just enough to frame the whole clip. That keeps the angle
 * the video was shot from while filling the viewport.
 */
export function StageRig({
  fit,
  controls,
  view = 'front',
}: {
  fit: Fit | null;
  controls: ControlsHandle;
  view?: StageView;
}) {
  const { camera, size: viewport } = useThree();

  useEffect(() => {
    if (!fit) return;
    const cam = camera as THREE.PerspectiveCamera;
    const { center, size } = fit;

    const halfV = Math.tan((cam.fov * Math.PI) / 360);
    const halfH = halfV * (viewport.width / Math.max(1, viewport.height));
    const distance = Math.max(size.y / 2 / halfV, size.x / 2 / halfH) * 1.15 + size.z / 2;

    // Toward the capture camera; a body at the origin (no offset exported)
    // falls back to looking from the front.
    const toCamera =
      view === 'front'
        ? center.lengthSq() > 1e-6
          ? center.clone().negate().normalize()
          : new THREE.Vector3(0, 0, 1)
        : FIXED_VIEWS[view];
    camera.position.copy(center).addScaledVector(toCamera, distance);
    camera.lookAt(center);

    if (controls.current) {
      controls.current.target.copy(center);
      controls.current.update();
    }
  }, [fit, view, camera, controls, viewport.width, viewport.height]);

  return null;
}

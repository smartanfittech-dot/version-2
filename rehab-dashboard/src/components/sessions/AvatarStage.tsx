/**
 * Avatar stage — one 3D viewport.
 *
 * Canvas only: the playback clock lives in the parent so the front and side
 * viewports stay frame-locked to a single scrubber, the way the portal's
 * dual-view Motion Replay does it.
 */

'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { SkeletonUtils } from 'three-stdlib';
import type { AnimClip } from '@/lib/anim/parseAnim';
import {
  JOINT_TRIPLES,
  TRUNK_BONES,
  angleAt,
  trunkRotation,
  type AngleSeries,
  type TripleJointKey,
} from '@/lib/anim/kinematics';
import { applyAvatarTextures } from '@/lib/anim/avatarTextures';
import type { ConstraintFrame } from '@/lib/anim/constraints';
import { createSurfaceHeatField, frameBoneSeverity } from '@/lib/anim/heatmap';

/** Standing (SMPL-pipeline) clips pose this rig; seated and lying use MhrStage. */
const MODEL_PATH = '/models/avatar.glb';

export type StageView = 'front' | 'side-left' | 'side-right';

function Avatar({
  clip,
  frameRef,
  onFit,
  onKinematics,
  trails,
  constraintFrames,
  heatmap,
}: {
  clip: AnimClip;
  frameRef: React.MutableRefObject<number>;
  onFit: (fit: { height: number; centerY: number }) => void;
  onKinematics?: (series: AngleSeries) => void;
  trails: boolean;
  constraintFrames: ConstraintFrame[];
  heatmap: boolean;
}) {
  const { scene } = useGLTF(MODEL_PATH);
  const model = useMemo(() => SkeletonUtils.clone(scene), [scene]);

  const skeletonRef = useRef<THREE.Skeleton | null>(null);
  const restRef = useRef<THREE.Vector3 | null>(null);
  const trailRef = useRef<THREE.Points | null>(null);
  const trailPos = useRef<Float32Array>(new Float32Array(clip.frameCount * 2 * 3));

  // One field per viewport — front and side must not share uniforms.
  const heat = useMemo(() => createSurfaceHeatField(), []);
  const heatFrameRef = useRef(-1);

  useEffect(() => {
    // Clothing is applied at runtime by material name (Body/Hair/Shirt/Pant/Shoe).
    // Textures clone the materials first, so the heat patch lands on this
    // viewport's own copies rather than the shared GLTF cache.
    applyAvatarTextures(model)
      .then(() => {
        model.traverse((child) => {
          const mesh = child as THREE.SkinnedMesh;
          if (!mesh.isSkinnedMesh) return;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => m && heat.patchMaterial(m));
        });
      })
      .catch((err) => console.warn('[AvatarStage] texture apply failed', err));
  }, [model, heat]);

  useEffect(() => {
    heat.setVisible(heatmap);
    heatFrameRef.current = -1;
  }, [heat, heatmap]);

  useEffect(() => {
    let skinned: THREE.SkinnedMesh | null = null;
    model.traverse((child) => {
      if ((child as THREE.SkinnedMesh).isSkinnedMesh && !skinned) skinned = child as THREE.SkinnedMesh;
    });
    if (skinned) {
      skeletonRef.current = (skinned as THREE.SkinnedMesh).skeleton;
      restRef.current = (skinned as THREE.SkinnedMesh).skeleton.bones[0].position.clone();
    }

    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    onFit({ height: size.y || 1.8, centerY: center.y });

    if (!skeletonRef.current) return;
    const skeleton = skeletonRef.current;
    const scratch = new THREE.Vector3();
    const worldOf = (idx: number): [number, number, number] | null => {
      const bone = skeleton.bones[idx];
      if (!bone) return null;
      bone.getWorldPosition(scratch);
      return [scratch.x, scratch.y, scratch.z];
    };

    // One pass over the clip: joint angles for the kinematics panel, and the
    // wrist path used by the motion trail.
    const series: AngleSeries = {};
    const keys = Object.keys(JOINT_TRIPLES) as TripleJointKey[];
    for (const k of keys) series[k] = [];
    series.hipShoulderRot = [];
    const trail = trailPos.current;

    for (let f = 0; f < clip.frameCount; f++) {
      const frame = clip.frames[f];
      if (!frame) continue;
      for (let b = 0; b < frame.length; b++) {
        const bone = skeleton.bones[clip.boneIndices[b]];
        const q = frame[b];
        if (!bone || !q) continue;
        const len = Math.hypot(q.x, q.y, q.z, q.w);
        if (len > 0.001) bone.quaternion.set(q.x / len, q.y / len, q.z / len, q.w / len);
      }
      model.updateMatrixWorld(true);

      for (const k of keys) {
        const [ai, bi, ci] = JOINT_TRIPLES[k];
        const a = worldOf(ai), bb = worldOf(bi), c = worldOf(ci);
        series[k]!.push(a && bb && c ? (angleAt(a, bb, c) ?? NaN) : NaN);
      }

      // Trunk rotation is an axis-vs-axis measure, not a three-bone angle.
      const thL = worldOf(TRUNK_BONES.hipL);
      const thR = worldOf(TRUNK_BONES.hipR);
      const tsL = worldOf(TRUNK_BONES.shoulderL);
      const tsR = worldOf(TRUNK_BONES.shoulderR);
      series.hipShoulderRot!.push(
        thL && thR && tsL && tsR ? trunkRotation(thL, thR, tsL, tsR) : NaN
      );

      // Wrists: 10 = LeftHand, 34 = RightHand
      const lh = worldOf(10);
      const rh = worldOf(34);
      if (lh) trail.set(lh, f * 6);
      if (rh) trail.set(rh, f * 6 + 3);
    }

    if (trailRef.current) {
      trailRef.current.geometry.setAttribute('position', new THREE.BufferAttribute(trail, 3));
      trailRef.current.geometry.attributes.position.needsUpdate = true;
    }

    onKinematics?.(series);
  }, [model, onFit, onKinematics, clip]);

  useFrame(() => {
    const skeleton = skeletonRef.current;
    if (!skeleton) return;

    const f = Math.min(clip.frameCount - 1, Math.max(0, Math.round(frameRef.current)));
    const frame = clip.frames[f];
    if (!frame) return;

    for (let b = 0; b < frame.length; b++) {
      const bone = skeleton.bones[clip.boneIndices[b]];
      const q = frame[b];
      if (!bone || !q) continue;
      const len = Math.hypot(q.x, q.y, q.z, q.w);
      if (len > 0.001) bone.quaternion.set(q.x / len, q.y / len, q.z / len, q.w / len);
    }

    const root = clip.rootTranslations[f];
    const rest = restRef.current;
    if (root && rest && skeleton.bones[0]) {
      skeleton.bones[0].position.set(rest.x, rest.y + root.y, rest.z);
    }

    // Form heat: pick this frame's posture row, re-arm the sources when the
    // frame changes, then follow the bones every frame. The analysis timeline
    // can be longer than the exported clip, so rows are sampled by progress.
    if (heatmap && constraintFrames.length && f !== heatFrameRef.current) {
      heatFrameRef.current = f;
      const t = clip.frameCount > 1 ? f / (clip.frameCount - 1) : 0;
      const row = constraintFrames[Math.round(t * (constraintFrames.length - 1))];
      heat.setSources(row ? frameBoneSeverity(row) : null);
    }
    // Always written: with the heat switched off the field reports no sources,
    // which is what clears the glow from the shader.
    heat.writePositions(skeleton.bones);
  });

  return (
    <>
      <primitive object={model} />
      <points ref={trailRef} visible={trails}>
        <bufferGeometry />
        <pointsMaterial size={0.02} color="#a4feb7" transparent opacity={0.75} />
      </points>
    </>
  );
}

function Rig({
  view,
  fit,
  controls,
}: {
  view: StageView;
  fit: { height: number; centerY: number } | null;
  controls: React.MutableRefObject<{ target: THREE.Vector3; update: () => void } | null>;
}) {
  const { camera } = useThree();

  useEffect(() => {
    if (!fit) return;
    const fov = ((camera as THREE.PerspectiveCamera).fov * Math.PI) / 180;
    const distance = (fit.height / 2 / Math.tan(fov / 2)) * 1.12;

    if (view === 'front') camera.position.set(0, fit.centerY, distance);
    else if (view === 'side-left') camera.position.set(-distance, fit.centerY, 0);
    else camera.position.set(distance, fit.centerY, 0);
    camera.lookAt(0, fit.centerY, 0);

    if (controls.current) {
      controls.current.target.set(0, fit.centerY, 0);
      controls.current.update();
    }
  }, [view, fit, camera, controls]);

  return null;
}

export default function AvatarStage({
  clip,
  frameRef,
  view,
  onKinematics,
  trails = false,
  smartanMode = true,
  constraintFrames = [],
  heatmap = true,
}: {
  clip: AnimClip;
  frameRef: React.MutableRefObject<number>;
  view: StageView;
  onKinematics?: (series: AngleSeries) => void;
  trails?: boolean;
  smartanMode?: boolean;
  /** Per-frame posture rows the form heat is coloured from. */
  constraintFrames?: ConstraintFrame[];
  heatmap?: boolean;
}) {
  const [fit, setFit] = useState<{ height: number; centerY: number } | null>(null);
  const controlsRef = useRef<{ target: THREE.Vector3; update: () => void } | null>(null);
  const handleFit = React.useCallback((next: { height: number; centerY: number }) => setFit(next), []);

  return (
    <Canvas
      camera={{ fov: 35, position: [0, 1, 3.2] }}
      style={{ background: smartanMode ? '#0d2f27' : '#ffffff' }}
    >
      <ambientLight intensity={smartanMode ? 0.9 : 1.1} />
      <directionalLight position={[3, 6, 4]} intensity={1.5} />
      <directionalLight position={[-3, 2, -4]} intensity={0.5} />
      <Suspense fallback={null}>
        <Avatar
          clip={clip}
          frameRef={frameRef}
          onFit={handleFit}
          onKinematics={onKinematics}
          trails={trails}
          constraintFrames={constraintFrames}
          heatmap={heatmap}
        />
      </Suspense>
      <Rig view={view} fit={fit} controls={controlsRef} />
      <OrbitControls
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ref={controlsRef as any}
        enablePan={false}
        minDistance={1}
        maxDistance={8}
      />
    </Canvas>
  );
}

useGLTF.preload(MODEL_PATH);

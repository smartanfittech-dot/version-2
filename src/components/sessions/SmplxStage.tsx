/**
 * SMPL-X stage — one 3D viewport for a standing exercise.
 *
 * Same contract as MhrStage: the parent owns the clock, so front and side stay
 * in step with the analysis. The body is the neutral SMPL-X GLB, whose 55 bones are in the
 * clip's joint order with no rest rotations, so each frame's local axis-angle
 * rotations are written straight onto the bones.
 *
 * The clip's root rotation carries the capture camera's frame (+Y down), so the
 * body is turned upright by a 180° turn about X and placed where it stood
 * relative to the capture camera, so the replay shows the recorded angle.
 *
 * When the clip carries the patient's own body (`v_shaped`), that body replaces
 * the neutral GLB and wears the mobile app's tee and shorts, exactly as the
 * app's standing viewer does (see smplxDressing). Otherwise the GLB plays bare.
 */

'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { SkeletonUtils } from 'three-stdlib';
import { jointAt, trailJointIndices } from '@/lib/anim/jointClip';
import { SMPLX_JOINTS, SMPLX_MAP, type SmplxClip } from '@/lib/anim/smplx/smplxClip';
import {
  buildDressedBody,
  loadSmplxDressing,
  type SmplxDressingAssets,
} from '@/lib/anim/smplx/smplxDressing';
import type { FigureGauge } from '@/lib/sessions/display';
import type { TripleJointKey } from '@/lib/anim/kinematics';
import SkeletonOverlay, { type JointReader, type JointPins, type StoredJointReader } from './SkeletonOverlay';
import {
  createCardTrailLine,
  createReadDot,
  createTrailLine,
  disposeReadDot,
  disposeTrailLine,
  revealCardTrail,
  revealTrailLine,
  setReadDotVisible,
  setTrailResolution,
} from './trailLine';
import {
  APP_BODY_COLOUR,
  APP_BODY_ROUGHNESS,
  StageLights,
  StageRig,
  clipJointsBox,
  type Fit,
  type StageView,
} from './StageRig';

const MODEL_PATH = '/models/smplx_neutral.glb';

const axis = new THREE.Vector3();

function SmplxBody({
  clip,
  frameRef,
  onFit,
  trails,
  gauge,
  showJoints,
  pins,
  theme,
  highlighted,
  activeHighlight,
  onHighlightChange,
  dotColourOf,
  pinValueOf,
}: {
  clip: SmplxClip;
  frameRef: React.MutableRefObject<number>;
  onFit: (fit: Fit) => void;
  trails: boolean;
  gauge: FigureGauge | null;
  showJoints: boolean;
  pins?: JointPins;
  theme: 'light' | 'dark';
  highlighted?: TripleJointKey[];
  activeHighlight?: TripleJointKey | null;
  onHighlightChange?: (key: TripleJointKey | null) => void;
  dotColourOf?: (key: TripleJointKey) => string;
  /** A clicked joint's number from the analysis (the phone's corrected angle), on clip frame `frame`; null where it has none. */
  pinValueOf?: (key: TripleJointKey, frame: number) => number | null;
}) {
  const { scene } = useGLTF(MODEL_PATH);
  const model = useMemo(() => SkeletonUtils.clone(scene), [scene]);
  const groupRef = useRef<THREE.Group>(null);
  const shownRef = useRef(-1);

  const { bones: glbBones, material } = useMemo(() => {
    let skinned: THREE.SkinnedMesh | null = null;
    model.traverse((child) => {
      if (!skinned && (child as THREE.SkinnedMesh).isSkinnedMesh) skinned = child as THREE.SkinnedMesh;
    });
    const mesh = skinned as THREE.SkinnedMesh | null;
    const mat = new THREE.MeshStandardMaterial({
      color: APP_BODY_COLOUR,
      roughness: APP_BODY_ROUGHNESS,
      metalness: 0,
      // As the mobile viewer draws it: the masked skin leaves open edges at the hems.
      side: THREE.DoubleSide,
    });
    if (mesh) {
      mesh.material = mat;
      // Posed every frame, so the bind-pose bounds are wrong by design.
      mesh.frustumCulled = false;
    }
    return { bones: mesh ? mesh.skeleton.bones.slice(0, SMPLX_JOINTS) : [], material: mat };
  }, [model]);

  useEffect(() => () => material.dispose(), [material]);

  // The shared body and garments; until they arrive (or if they cannot), the GLB plays.
  const [shared, setShared] = useState<SmplxDressingAssets | null>(null);
  useEffect(() => {
    let live = true;
    loadSmplxDressing().then((a) => {
      if (live) setShared(a);
    });
    return () => {
      live = false;
    };
  }, []);

  /** This patient's body, dressed - only for clips that ship `v_shaped`. */
  const patient = useMemo(() => {
    if (!shared || !clip.vShaped || !clip.jRest) return null;
    try {
      return buildDressedBody(shared, clip.vShaped, clip.jRest, material);
    } catch (err) {
      console.warn('[smplx] could not build the patient body', err);
      return null;
    }
  }, [shared, clip, material]);
  useEffect(() => () => patient?.dispose(), [patient]);

  const bones = useMemo(() => (patient ? patient.bones.slice(0, SMPLX_JOINTS) : glbBones), [patient, glbBones]);

  /** Pose the clothes onto the body as its bones now stand. */
  const follow = () => {
    if (!patient || !groupRef.current) return;
    groupRef.current.updateMatrixWorld(true);
    patient.follow();
  };

  const poseFrame = (f: number) => {
    for (let j = 0; j < bones.length; j++) {
      const o = (f * SMPLX_JOINTS + j) * 3;
      const x = clip.pose[o], y = clip.pose[o + 1], z = clip.pose[o + 2];
      const angle = Math.hypot(x, y, z);
      if (angle < 1e-8) bones[j].quaternion.identity();
      else bones[j].quaternion.setFromAxisAngle(axis.set(x / angle, y / angle, z / angle), angle);
    }
  };

  useEffect(() => {
    if (!groupRef.current) return;
    poseFrame(0);
    shownRef.current = 0;
    groupRef.current.updateMatrixWorld(true);
    follow();
    // The joints carry the whole clip's reach; pad for head, hands and feet.
    const box = clipJointsBox(clip, groupRef.current.matrixWorld, 0.15);
    onFit({ center: box.getCenter(new THREE.Vector3()), size: box.getSize(new THREE.Vector3()) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip, bones, onFit]);

  // A reading card on show draws its own path (card_overlay.js's drawTrail);
  // without one, whichever joints are pinned, else the ankles and wrists.
  const cardTrail = gauge?.trail ?? null;

  const trails_ = useMemo(() => {
    if (cardTrail) return [];
    const idxs = trailJointIndices(SMPLX_MAP, pins?.pinned ?? []);
    return idxs.map((idx) => {
      const pts = new Float32Array(clip.frameCount * 3);
      for (let f = 0; f < clip.frameCount; f++) pts.set(jointAt(clip, f, idx), f * 3);
      return createTrailLine(pts, theme);
    });
  }, [clip, pins?.pinned, theme, cardTrail]);

  useEffect(() => () => trails_.forEach(disposeTrailLine), [trails_]);

  const cardTrailLine = useMemo(() => {
    if (!cardTrail) return null;
    const idx = SMPLX_MAP.triples[cardTrail.joint]?.[1];
    if (idx == null) return null;
    return createCardTrailLine(
      (f) => jointAt(clip, Math.max(0, Math.min(clip.frameCount - 1, f)), idx),
      cardTrail.loFrame,
      cardTrail.hiFrame,
      cardTrail.hotStart,
      cardTrail.hotEnd,
      theme
    );
  }, [clip, cardTrail, theme]);
  useEffect(() => {
    return () => {
      if (cardTrailLine) disposeTrailLine(cardTrailLine);
    };
  }, [cardTrailLine]);

  const readDot = useMemo(() => {
    if (!cardTrail) return null;
    const idx = SMPLX_MAP.triples[cardTrail.joint]?.[1];
    if (idx == null) return null;
    const at = jointAt(clip, Math.max(0, Math.min(clip.frameCount - 1, cardTrail.readFrame)), idx);
    return createReadDot(at, theme);
  }, [clip, cardTrail, theme]);
  useEffect(() => {
    return () => {
      if (readDot) disposeReadDot(readDot);
    };
  }, [readDot]);

  const glSize = useThree((state) => state.size);
  useEffect(() => {
    trails_.forEach((t) => setTrailResolution(t, glSize.width, glSize.height));
    if (cardTrailLine) setTrailResolution(cardTrailLine, glSize.width, glSize.height);
  }, [trails_, cardTrailLine, glSize]);

  useFrame(() => {
    const f = Math.min(clip.frameCount - 1, Math.max(0, Math.round(frameRef.current)));
    trails_.forEach((t) => revealTrailLine(t, f));
    if (cardTrailLine) revealCardTrail(cardTrailLine, f);
    if (readDot) setReadDotVisible(readDot, trails && !!cardTrail && f >= cardTrail.readFrame);
    if (f === shownRef.current) return;
    poseFrame(f);
    follow();
    shownRef.current = f;
  });

  // Off the posed bones rather than the clip's joints: the GLB is the neutral
  // body, so bones are what the dots must sit on to line up with the mesh.
  const readJoint = React.useCallback<JointReader>(
    (index, out) => (bones[index] ? bones[index].getWorldPosition(out) : out.set(0, 0, 0)),
    [bones]
  );

  const readFrame = React.useCallback(() => Math.max(0, shownRef.current), []);

  // Another frame's joints, off the clip itself - only a ghost limb's direction is read from them.
  const readJointAt = React.useCallback<StoredJointReader>(
    (index, f, out) => {
      out.fromArray(jointAt(clip, Math.max(0, Math.min(clip.frameCount - 1, f)), index));
      return groupRef.current ? groupRef.current.localToWorld(out) : out;
    },
    [clip]
  );

  return (
    <>
      <group ref={groupRef} position={clip.cameraOffset ?? [0, 0, 0]}>
        <group rotation={[Math.PI, 0, 0]}>
          <primitive object={patient ? patient.mesh : model} />
        </group>
        {trails_.map((t, i) => (
          <primitive key={i} object={t.object} visible={trails} />
        ))}
        {cardTrailLine && <primitive object={cardTrailLine.object} visible={trails} />}
        {readDot && <primitive object={readDot} />}
      </group>
      {/* In world space: the wrap writes positions already posed, turned and placed. */}
      {patient?.clothes.map((c) => (
        <mesh key={c.tag} geometry={c.geometry} frustumCulled={false}>
          <meshStandardMaterial color={c.colour} roughness={0.88} metalness={0} side={THREE.DoubleSide} />
        </mesh>
      ))}
      <SkeletonOverlay
        map={SMPLX_MAP}
        gauge={gauge}
        read={readJoint}
        readAt={readJointAt}
        frame={readFrame}
        visible={showJoints}
        pins={pins}
        highlighted={highlighted}
        activeHighlight={activeHighlight}
        onHighlightChange={onHighlightChange}
        dotColourOf={dotColourOf}
        pinValueOf={pinValueOf}
      />
    </>
  );
}

export default function SmplxStage({
  clip,
  frameRef,
  trails = false,
  gauge,
  showJoints = true,
  view = 'front',
  pins,
  theme = 'light',
  highlighted,
  activeHighlight,
  onHighlightChange,
  dotColourOf,
  pinValueOf,
}: {
  clip: SmplxClip;
  frameRef: React.MutableRefObject<number>;
  trails?: boolean;
  /** What the figure reads out - the working knee, or the card being looked at; null for none. */
  gauge: FigureGauge | null;
  showJoints?: boolean;
  /** Which side the reviewer watches from; the rig reframes when it changes. */
  view?: StageView;
  /** Click a joint to label it with its angle. */
  pins?: JointPins;
  /** The replay's own theme, so the trajectory's fade suits the studio backdrop behind it. */
  theme?: 'light' | 'dark';
  /** The exercise's key joints, lit up on the figure the whole clip. */
  highlighted?: TripleJointKey[];
  /** Narrows the highlighted joints down to just this one, driven from outside (e.g. the angle table). */
  activeHighlight?: TripleJointKey | null;
  onHighlightChange?: (key: TripleJointKey | null) => void;
  /** A highlighted joint's own colour (e.g. left/right-coded), in place of the default mint. */
  dotColourOf?: (key: TripleJointKey) => string;
  /** A clicked joint's number from the analysis (the phone's corrected angle), on clip frame `frame`; null where it has none. */
  pinValueOf?: (key: TripleJointKey, frame: number) => number | null;
}) {
  // Keyed by clip, so a new take never inherits the last body's framing.
  const [fitFor, setFitFor] = useState<{ url: string; fit: Fit } | null>(null);
  const fit = fitFor?.url === clip.url ? fitFor.fit : null;
  const controlsRef = useRef<{ target: THREE.Vector3; update: () => void } | null>(null);
  const handleFit = React.useCallback((next: Fit) => setFitFor({ url: clip.url, fit: next }), [clip.url]);

  return (
    <Canvas flat gl={{ alpha: true, preserveDrawingBuffer: true }} camera={{ fov: 35, near: 0.01, far: 100, position: [0, 1, 3.2] }}>
      <StageLights />
      <Suspense fallback={null}>
        <SmplxBody
          clip={clip}
          frameRef={frameRef}
          onFit={handleFit}
          trails={trails}
          gauge={gauge}
          showJoints={showJoints}
          pins={pins}
          theme={theme}
          highlighted={highlighted}
          activeHighlight={activeHighlight}
          onHighlightChange={onHighlightChange}
          dotColourOf={dotColourOf}
          pinValueOf={pinValueOf}
        />
      </Suspense>
      <StageRig fit={fit} controls={controlsRef} view={view} />
      <OrbitControls
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ref={controlsRef as any}
        enablePan={false}
        minDistance={0.6}
        maxDistance={12}
      />
    </Canvas>
  );
}

useGLTF.preload(MODEL_PATH);

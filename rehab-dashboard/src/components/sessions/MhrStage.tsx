/**
 * MHR stage — one 3D viewport for a seated or lying exercise.
 *
 * Same contract as AvatarStage (the parent owns the clock, so front and side
 * stay frame-locked), but there is no GLB to pose: the body is the MHR solver's
 * output, drawn from vertex buffers a worker fills in (see mhrStore). Frame 0
 * lands first so a body is on screen while the rest of the clip is solved;
 * until a frame is solved, playback holds the nearest earlier one.
 *
 * Solver output has +Y down. The body is turned upright by rotating its group
 * 180° about X — a proper rotation, so winding and normals stay valid — then
 * placed where it stood relative to the capture camera.
 *
 * The body wears the mobile app's tee and shorts: fitted to this patient and
 * bound to the body's surface in the worker, then re-wrapped onto each shown
 * frame here (garments.js, as mhr_viewer.js does it). The skin under them is
 * left undrawn, so it cannot show through in any pose.
 */

'use client';

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { jointAt, trailJointIndices } from '@/lib/anim/jointClip';
import { MHR_MAP, type MhrClip } from '@/lib/anim/mhr/mhrClip';
import Garments from '@/lib/anim/mhr/garments.js';
import {
  getMhrSolve,
  requestMhrSolve,
  subscribeMhrSolve,
  type MhrSolveState,
} from '@/lib/anim/mhr/mhrStore';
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

function useMhrSolve(clipUrl: string): MhrSolveState | null {
  useEffect(() => requestMhrSolve(clipUrl), [clipUrl]);
  return useSyncExternalStore(
    subscribeMhrSolve,
    () => getMhrSolve(clipUrl),
    () => null
  );
}

/** Nearest solved frame at or before `f`, falling back to the first solved. */
function solvedFrame(frames: (Float32Array | null)[], f: number): number {
  for (let i = f; i >= 0; i--) if (frames[i]) return i;
  return frames.findIndex(Boolean);
}

function MhrBody({
  clip,
  solve,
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
  clip: MhrClip;
  solve: MhrSolveState;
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
  const groupRef = useRef<THREE.Group>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const shownRef = useRef(-1);
  const hasFirst = !!solve.frames[0];

  // Another set keeps this component but not its frames: forget the frame the
  // last one was showing, or it is looked up in a clip that has not solved it.
  // Layout, so it runs before the effects below pose that frame.
  React.useLayoutEffect(() => {
    shownRef.current = -1;
  }, [clip]);

  const geometry = useMemo(() => {
    if (!solve.faces || !solve.vertexCount) return null;
    const g = new THREE.BufferGeometry();
    const pos = new THREE.BufferAttribute(new Float32Array(solve.vertexCount * 3), 3);
    pos.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', pos);
    g.setIndex(new THREE.BufferAttribute(solve.faces, 1));
    return g;
  }, [solve.faces, solve.vertexCount]);

  useEffect(() => () => geometry?.dispose(), [geometry]);

  const dressed = solve.garments;

  /** One mesh per garment, its positions rewritten from the binding every shown frame. */
  const clothes = useMemo(
    () =>
      (dressed?.pieces ?? []).map((piece) => {
        const g = new THREE.BufferGeometry();
        const pos = new THREE.BufferAttribute(new Float32Array(piece.fitted), 3);
        pos.setUsage(THREE.DynamicDrawUsage);
        g.setAttribute('position', pos);
        g.setIndex(new THREE.BufferAttribute(piece.faces, 1));
        g.computeVertexNormals();
        return { piece, geometry: g };
      }),
    [dressed]
  );
  useEffect(() => () => clothes.forEach((c) => c.geometry.dispose()), [clothes]);

  /**
   * Pose the body at a solved frame, and the clothes with it. Normals are taken
   * from every face, not just the drawn ones: with the skin under the clothes
   * masked out, the covered vertices have no triangle to light them and the
   * hem's edge would come out black.
   */
  const showFrame = React.useCallback(
    (f: number) => {
      const posed = solve.frames[f];
      // A new set's frames are still being solved; nothing to pose yet.
      if (!geometry || !solve.faces || !posed) return;
      const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
      (pos.array as Float32Array).set(posed);
      pos.needsUpdate = true;
      const normals = Garments.meshNormals(posed, solve.faces);
      geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      for (const { piece, geometry: cloth } of clothes) {
        const cpos = cloth.getAttribute('position') as THREE.BufferAttribute;
        // 2 mm of lift stands in for the fabric the zero-thickness shell does not model.
        Garments.wrapApply(piece.binding, posed, normals, solve.faces, 0.002, cpos.array as Float32Array);
        cpos.needsUpdate = true;
        cloth.computeVertexNormals();
      }
    },
    [geometry, solve.faces, solve.frames, clothes]
  );

  // Dressed, the skin under the clothes is not drawn.
  useEffect(() => {
    if (!geometry || !solve.faces) return;
    geometry.setIndex(new THREE.BufferAttribute(dressed?.maskedIndex ?? solve.faces, 1));
    // Clothes that arrive after the first frame is up go straight onto it.
    if (shownRef.current >= 0) showFrame(shownRef.current);
  }, [geometry, solve.faces, dressed, showFrame]);

  // Frame the camera once, from the first solved pose.
  useEffect(() => {
    if (!geometry || !hasFirst || !groupRef.current || !meshRef.current) return;
    showFrame(0);
    geometry.computeBoundingBox();
    shownRef.current = 0;

    groupRef.current.updateMatrixWorld(true);
    const box = geometry.boundingBox!.clone().applyMatrix4(meshRef.current.matrixWorld);

    // Frame 0 is one pose; the moving limb reaches past it (a knee extension
    // swings the foot well forward), so cover every frame's joints too.
    box.union(clipJointsBox(clip, groupRef.current.matrixWorld, 0.08));
    onFit({ center: box.getCenter(new THREE.Vector3()), size: box.getSize(new THREE.Vector3()) });
  }, [geometry, hasFirst, onFit, clip, showFrame]);

  // A reading card on show draws its own path (card_overlay.js's drawTrail);
  // without one, whichever joints are pinned, else the ankles and wrists.
  const cardTrail = gauge?.trail ?? null;

  const trails_ = useMemo(() => {
    if (cardTrail) return [];
    const idxs = trailJointIndices(MHR_MAP, pins?.pinned ?? []);
    return idxs.map((idx) => {
      const pts = new Float32Array(clip.frameCount * 3);
      for (let f = 0; f < clip.frameCount; f++) pts.set(jointAt(clip, f, idx), f * 3);
      return createTrailLine(pts, theme);
    });
  }, [clip, pins?.pinned, theme, cardTrail]);

  useEffect(() => () => trails_.forEach(disposeTrailLine), [trails_]);

  const cardTrailLine = useMemo(() => {
    if (!cardTrail) return null;
    const idx = MHR_MAP.triples[cardTrail.joint]?.[1];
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
    const idx = MHR_MAP.triples[cardTrail.joint]?.[1];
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

  // The joints of the frame the mesh is showing, which lags playback while the
  // tail of the clip is still being solved.
  const readJoint = React.useCallback<JointReader>(
    (index, out) => {
      const f = shownRef.current >= 0 ? shownRef.current : 0;
      out.fromArray(jointAt(clip, f, index));
      return groupRef.current ? groupRef.current.localToWorld(out) : out;
    },
    [clip]
  );

  useFrame(() => {
    if (!geometry) return;
    const want = Math.min(clip.frameCount - 1, Math.max(0, Math.round(frameRef.current)));
    trails_.forEach((t) => revealTrailLine(t, want));
    if (cardTrailLine) revealCardTrail(cardTrailLine, want);
    if (readDot) setReadDotVisible(readDot, trails && !!cardTrail && want >= cardTrail.readFrame);
    const f = solvedFrame(solve.frames, want);
    if (f < 0 || f === shownRef.current) return;
    // Normals must follow the vertices, or the shading stays stuck in the
    // first pose — on an untextured body that reads as the mesh not moving.
    showFrame(f);
    shownRef.current = f;
  });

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
          {geometry && hasFirst && (
            // Re-posed every frame, so a bounding volume computed once is wrong
            // by design; culling against it can blank the body mid-clip.
            <mesh ref={meshRef} geometry={geometry} frustumCulled={false}>
              <meshStandardMaterial
                color={APP_BODY_COLOUR}
                roughness={APP_BODY_ROUGHNESS}
                metalness={0}
              />
            </mesh>
          )}
          {hasFirst &&
            clothes.map(({ piece, geometry: cloth }) => (
              // Same material as the mobile viewer's garments.
              <mesh key={piece.tag} geometry={cloth} frustumCulled={false}>
                <meshStandardMaterial color={piece.colour} roughness={0.85} metalness={0} side={THREE.DoubleSide} />
              </mesh>
            ))}
        </group>
        {trails_.map((t, i) => (
          <primitive key={i} object={t.object} visible={trails} />
        ))}
        {cardTrailLine && <primitive object={cardTrailLine.object} visible={trails} />}
        {readDot && <primitive object={readDot} />}
      </group>
      <SkeletonOverlay
        map={MHR_MAP}
        gauge={gauge}
        read={readJoint}
        readAt={readJointAt}
        frame={readFrame}
        visible={showJoints && hasFirst}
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

function SolveOverlay({ solve }: { solve: MhrSolveState | null }) {
  if (solve?.status === 'error') {
    return (
      <div className="absolute inset-0 flex items-center justify-center p-6">
        <p className="max-w-xs text-center text-xs text-red-200 bg-red-900/60 rounded-lg px-3 py-2">
          Could not build the body: {solve.error}
        </p>
      </div>
    );
  }

  const bodyShown = !!solve?.frames[0];
  if (bodyShown && solve?.status === 'ready') return null;

  if (!bodyShown) {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 pointer-events-none">
        <span className="w-8 h-8 rounded-full border-2 border-white/20 border-t-[#4FC1A9] animate-spin" />
        <span className="text-xs text-white/70">
          {solve?.status === 'solving' ? 'Solving first frame…' : 'Loading body model…'}
        </span>
      </div>
    );
  }

  const pct = solve.total ? Math.round((solve.solved / solve.total) * 100) : 0;
  return (
    <div className="absolute top-3 left-1/2 -translate-x-1/2 pointer-events-none px-2.5 py-1 rounded-md bg-black/40 text-white/80 text-[11px] font-medium">
      Solving frames {solve.solved}/{solve.total} · {pct}%
    </div>
  );
}

export default function MhrStage({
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
  clip: MhrClip;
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
  const solve = useMhrSolve(clip.url);
  // Keyed by clip, so a new exercise never inherits the last body's framing.
  const [fitFor, setFitFor] = useState<{ url: string; fit: Fit } | null>(null);
  const fit = fitFor?.url === clip.url ? fitFor.fit : null;
  const controlsRef = useRef<{ target: THREE.Vector3; update: () => void } | null>(null);
  const handleFit = React.useCallback((next: Fit) => setFitFor({ url: clip.url, fit: next }), [clip.url]);

  return (
    <div className="relative w-full h-full">
      <Canvas flat gl={{ alpha: true, preserveDrawingBuffer: true }} camera={{ fov: 35, near: 0.01, far: 100, position: [0, 1, 3.2] }}>
        {/* The asset has no UVs or texture, so form reads entirely from
            shading: key for shape, fill off the shadow side, rim to separate. */}
        <StageLights />
        {fit && (
          // The seated/lying viewer's floor grid, under the body's lowest point:
          // these patients are on a chair or a mat, so the floor is not at zero.
          <gridHelper
            args={[4, 16, '#2A3140', '#1B2130']}
            position={[fit.center.x, fit.center.y - fit.size.y / 2, fit.center.z]}
          />
        )}
        {solve && (
          <MhrBody
            clip={clip}
            solve={solve}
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
        )}
        <StageRig fit={fit} controls={controlsRef} view={view} />
        <OrbitControls
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ref={controlsRef as any}
          enablePan={false}
          minDistance={0.6}
          maxDistance={12}
        />
      </Canvas>
      <SolveOverlay solve={solve} />
    </div>
  );
}

/**
 * Leg overlay — the same points the patient app marks, drawn the same way
 * (Archive assets/web/leg_overlay.js + knee_overlay.js).
 *
 * Nine dots and eight bones: pelvis, both hips, knees, ankles and toes,
 * whatever the exercise is — which is what the app shows on every clip.
 *
 * The figure carries one gauge (joint-gauge/JOINT_GAUGE.md): a glass pill
 * reading a number, and for an angle a wedge in the joint. By default it is
 * the working knee, or display.npz's figure card; when the reviewer taps a
 * card in the panel, it is that card - its angle, height, hold or tempo -
 * frame by frame (`FigureGauge`). Every other joint stays unlabelled until the
 * reviewer clicks it. The number is the one the backend saved for the frame,
 * never measured here; the wedge is swept through the figure's own joints only
 * so the drawing sits on the limb, as bend (0° straight) or as the angle at
 * the joint, to match the number. Frames with no saved value show no gauge.
 *
 * A card can also draw lines on the body (display.npz's shapes): the floor
 * and the heel's height, the path it should have kept to, the gap from it,
 * a ghost of the limb at its best. They are placed on the live joints every
 * frame, so they stay on the body as it moves.
 *
 * Everything renders with depthTest off: the joints sit inside the body, and
 * with depth testing the overlay is buried for most of a rep. Bones are
 * cylinders because WebGL ignores line width.
 */

'use client';

import React, { useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { JointMap } from '@/lib/anim/jointClip';
import type { TripleJointKey } from '@/lib/anim/kinematics';
import type { FigureGauge, FigureLine, PoseReader, Vec3 } from '@/lib/sessions/display';

/** Fills `out` with joint `index`'s world position for the frame on screen. */
export type JointReader = (index: number, out: THREE.Vector3) => THREE.Vector3;

/** The clip frame the body is showing, which the gauge's number is read at. */
export type FrameReader = () => number;

/** Fills `out` with joint `index`'s world position on another frame of the clip. */
export type StoredJointReader = (index: number, frame: number, out: THREE.Vector3) => THREE.Vector3;

// The app's values, kept verbatim so the two surfaces look like one feature.
const DOT_RADIUS = 0.017;
const BONE_RADIUS = 0.0098;
const DOT_COLOUR = '#0e4a3a';
const BONE_COLOUR = '#7ed1a8';
const GAUGE_COLOUR = '#7ed1a8';
const ARC_SEGMENTS = 24;
const ARC_RADIUS = 0.105;

// A gauge reading that judges itself (the knee gauge's peak-only tone):
// green held cleanly, orange moderate, red an error - lib4's SEVERITY_HEX.
const TONE_COLOUR: Record<'ok' | 'moderate' | 'bad', string> = {
  ok: '#22cc3e',
  moderate: '#ff8c1a',
  bad: '#ff2626',
};
/** A tone's border for the pill, lighter than the fill so the glass still reads as glass. */
const TONE_BORDER: Record<'ok' | 'moderate' | 'bad', string> = {
  ok: 'rgba(34,204,62,0.5)',
  moderate: 'rgba(255,140,26,0.5)',
  bad: 'rgba(255,38,38,0.5)',
};

// The exercise's key joints (app's jointIndicator spheres, joint-gauge/JOINT_GAUGE.md):
// a bright core on the joint with a soft halo round it, lit up for the whole
// clip rather than only while the reviewer has it clicked.
const HIGHLIGHT_COLOUR = '#00ff88';
/** Every key point's colour by side, as the Angles section and the cards mark them: left mint, right amber. */
export const SIDE_DOT_COLOUR = { L: '#2FE3B0', R: '#FFC46B' } as const;
/** A joint key's side colour (kneeL, hipR); the spine and neck keep the plain highlight. */
export const sideDotColour = (key: string) =>
  key.endsWith('L') ? SIDE_DOT_COLOUR.L : key.endsWith('R') ? SIDE_DOT_COLOUR.R : HIGHLIGHT_COLOUR;

/** Each skeleton slot's side colour: a limb joint's own, its foot and hand with it; the middle keeps DOT_COLOUR. */
function slotColours(map: JointMap): Map<number, string> {
  const out = new Map<number, string>();
  for (const [key, [, joint, beyond]] of Object.entries(map.triples)) {
    const colour = sideDotColour(key);
    if (colour === HIGHLIGHT_COLOUR) continue;
    out.set(joint, colour);
    if (key.startsWith('ankle')) out.set(beyond, colour);
  }
  out.set(map.wristL, SIDE_DOT_COLOUR.L);
  out.set(map.wristR, SIDE_DOT_COLOUR.R);
  return out;
}
const HIGHLIGHT_CORE_RADIUS = 0.026;
const HIGHLIGHT_HALO_RADIUS = 0.05;

const UP = new THREE.Vector3(0, 1, 0);

/**
 * How far round a joint a click still picks it, in metres.
 *
 * A standing clip's camera sits further back than a lying one's to fit the
 * leg's full swing, which shrinks this target on screen - wide enough here
 * that it still reads as "click the knee" rather than "click this one pixel".
 */
const PICK_RADIUS = 0.09;
/** The thin leader from a pinned joint out to its tag. */
const LEADER_COLOUR = '#8A9691';
/**
 * A clicked joint's tag: the same dark glass card the app's own gauge wears
 * (`TAG_STYLE`, below), so a joint the reviewer picked reads like one more
 * measurement on the figure rather than a different kind of label.
 */
const PIN_TAG_STYLE: React.CSSProperties = {
  background: 'rgba(10,28,21,0.6)',
  border: '1px solid rgba(126,209,168,0.42)',
  color: '#a4feb7',
  boxShadow: '0 3px 12px rgba(0,0,0,0.34)',
};
/** How far out from the body a tag stands, so it never sits on the figure. */
const TAG_REACH = 0.2;

/** Joints that read as bend on standing and lying exercises, like the main gauge. */
const BEND_JOINTS = new Set<TripleJointKey>(['kneeL', 'kneeR', 'hipL', 'hipR']);

/** A joint's name on its tag. */
export const JOINT_LABELS: Record<TripleJointKey, string> = {
  shoulderL: 'left shoulder',
  shoulderR: 'right shoulder',
  elbowL: 'left elbow',
  elbowR: 'right elbow',
  hipL: 'left hip',
  hipR: 'right hip',
  kneeL: 'left knee',
  kneeR: 'right knee',
  ankleL: 'left ankle',
  ankleR: 'right ankle',
  spine: 'spine',
  neck: 'neck',
};

/**
 * Joints the reviewer has clicked to label. Each pinned joint carries a tag
 * with its name and its angle, read live, frame by frame: knees and hips as
 * bend (0° straight) where the exercise reads that way, the rest as the angle
 * between the two bones meeting there, 180° straight.
 */
export interface JointPins {
  pinned: TripleJointKey[];
  onToggle: (joint: TripleJointKey) => void;
}

/** The pill every tag on the figure wears, so a capture can find and redraw them. */
const TAG_STYLE: React.CSSProperties = {
  background: 'rgba(10,28,21,0.52)',
  border: '1px solid rgba(126,209,168,0.42)',
  color: GAUGE_COLOUR,
  boxShadow: '0 3px 12px rgba(0,0,0,0.34)',
};

/* A card's lines, in web 1's colours: the reference it is measured from, the
   limit it should stay inside, the target it is reaching for, and a faint
   ghost limb. Widths are pixels. */
const LINE_LOOK: Record<FigureLine['style'], { colour: string; width: number; opacity: number }> = {
  reference: { colour: '#22b8cf', width: 2.2, opacity: 0.95 },
  limit: { colour: '#fbbf24', width: 1.6, opacity: 0.85 },
  target: { colour: '#34d399', width: 2.2, opacity: 0.95 },
  ghost: { colour: '#f2ede4', width: 7, opacity: 0.3 },
};
/** Dashes along a dashed line (a gap). */
const DASHES = 7;
const LINE_DOT_RADIUS = 0.012;

/** An engine (SMPL-24) slot as this rig's joint index, or -1. */
function slotIndex(map: JointMap, slot: number): number {
  switch (slot) {
    case 0: return map.pelvis;
    case 1: return map.triples.hipL[1];
    case 2: return map.triples.hipR[1];
    case 4: return map.triples.kneeL[1];
    case 5: return map.triples.kneeR[1];
    case 7: return map.triples.ankleL[1];
    case 8: return map.triples.ankleR[1];
    case 10: return map.triples.ankleL[2];
    case 11: return map.triples.ankleR[2];
    default: return -1;
  }
}

/** One line's three.js object: a dot for one point, else fat segments. */
function makeLine(spec: FigureLine): LineSegments2 | THREE.Mesh {
  const look = LINE_LOOK[spec.style];
  if (spec.count === 1) {
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(LINE_DOT_RADIUS, 12, 8),
      new THREE.MeshBasicMaterial({ color: look.colour, transparent: true, opacity: look.opacity, depthTest: false })
    );
    dot.renderOrder = 999;
    dot.frustumCulled = false;
    return dot;
  }
  const geometry = new LineSegmentsGeometry();
  geometry.setPositions(new Float32Array((spec.dashed ? DASHES : spec.count - 1) * 6));
  const material = new LineMaterial({
    color: look.colour,
    linewidth: look.width,
    transparent: true,
    opacity: look.opacity,
    depthTest: false,
  });
  const line = new LineSegments2(geometry, material);
  line.renderOrder = spec.style === 'ghost' ? 996 : 999;
  line.frustumCulled = false;
  return line;
}

/** Place one line on this frame's body; hidden where it has no points. */
function drawLine(spec: FigureLine, obj: LineSegments2 | THREE.Mesh, pts: Vec3[] | null) {
  obj.visible = !!pts && pts.length === spec.count;
  if (!obj.visible || !pts) return;
  if (spec.count === 1) {
    obj.position.set(...pts[0]);
    return;
  }
  const attr = (obj.geometry as LineSegmentsGeometry).getAttribute('instanceStart') as THREE.InterleavedBufferAttribute;
  const out = attr.data.array as Float32Array;
  if (spec.dashed) {
    const [a, b] = pts;
    const along = (t: number) => a.map((v, k) => v + (b[k] - v) * t);
    for (let d = 0; d < DASHES; d++) out.set([...along(d / DASHES), ...along((d + 0.55) / DASHES)], d * 6);
  } else {
    for (let k = 0; k + 1 < pts.length; k++) out.set([...pts[k], ...pts[k + 1]], k * 6);
  }
  attr.data.needsUpdate = true;
}

/** Tell three.js a buffer was rewritten in place, so it re-uploads it. */
function markDirty(geometry: THREE.BufferGeometry) {
  geometry.attributes.position.needsUpdate = true;
}

function makeArc() {
  const wedge = new THREE.BufferGeometry();
  wedge.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC_SEGMENTS * 9), 3));
  const rim = new THREE.BufferGeometry();
  rim.setAttribute('position', new THREE.BufferAttribute(new Float32Array((ARC_SEGMENTS + 1) * 3), 3));
  const line = new THREE.Line(
    rim,
    new THREE.LineBasicMaterial({ color: GAUGE_COLOUR, opacity: 0.75, transparent: true, depthTest: false })
  );
  line.renderOrder = 998;
  line.frustumCulled = false;
  return { wedge, rim, line };
}

export default function SkeletonOverlay({
  map,
  gauge,
  read,
  readAt,
  frame,
  visible,
  pins,
  highlighted,
  activeHighlight: controlledActive,
  onHighlightChange,
  dotColourOf,
  pinValueOf,
}: {
  map: JointMap;
  /** What the figure reads out on each frame, or null to draw no gauge. */
  gauge: FigureGauge | null;
  read: JointReader;
  /** Joints on other frames, for a ghost limb; without it, no ghost is drawn. */
  readAt?: StoredJointReader;
  frame: FrameReader;
  visible: boolean;
  /** Click-to-label joints; absent where the figure is not interactive. */
  pins?: JointPins;
  /** The exercise's key joints (app's jointIndicator spheres) - lit up the whole clip, not just on click. */
  highlighted?: TripleJointKey[];
  /**
   * Which highlighted joint is narrowed down to, from outside this component
   * (e.g. a click on the angle table). Omit both this and `onHighlightChange`
   * to let the figure track its own clicks instead.
   */
  activeHighlight?: TripleJointKey | null;
  onHighlightChange?: (key: TripleJointKey | null) => void;
  /** A highlighted joint's own colour, in place of its side's (sideDotColour). */
  dotColourOf?: (key: TripleJointKey) => string;
  /** A clicked joint's number from the analysis (the phone's corrected angle), on clip frame `frame`; null where it has none. */
  pinValueOf?: (key: TripleJointKey, frame: number) => number | null;
}) {
  // The joint the gauge labels, so a clicked pin does not tag it twice.
  const gaugeKey: TripleJointKey | null = useMemo(
    () => gauge?.frames.find((f) => f && f.arc)?.joint ?? null,
    [gauge]
  );

  const points = map.legs.joints;
  const bones = map.legs.bones;


  const arc = useMemo(() => makeArc(), []);
  React.useEffect(
    () => () => {
      arc.wedge.dispose();
      arc.rim.dispose();
      (arc.line.material as THREE.Material).dispose();
    },
    [arc]
  );
  // The card's lines, rebuilt when the card changes and freed when it goes.
  const lineObjects = useMemo(() => (gauge?.lines ?? []).map((spec) => ({ spec, obj: makeLine(spec) })), [gauge]);
  React.useEffect(
    () => () => {
      for (const { obj } of lineObjects) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    },
    [lineObjects]
  );
  // Fat lines are sized in pixels, so they need the canvas's size.
  const size = useThree((state) => state.size);
  React.useEffect(() => {
    for (const { obj } of lineObjects) {
      if (obj instanceof LineSegments2) (obj.material as LineMaterial).resolution.set(size.width, size.height);
    }
  }, [lineObjects, size]);
  const pose = useMemo((): PoseReader => {
    const at = new THREE.Vector3();
    return {
      live: (slot) => {
        const i = slotIndex(map, slot);
        return i < 0 ? null : (read(i, at).toArray() as Vec3);
      },
      stored: (slot, f) => {
        const i = slotIndex(map, slot);
        return i < 0 || !readAt ? null : (readAt(i, f, at).toArray() as Vec3);
      },
    };
  }, [map, read, readAt]);

  const dots = useRef<THREE.InstancedMesh>(null);

  // Left points mint, right amber, the middle its own dark green, per instance.
  React.useLayoutEffect(() => {
    const mesh = dots.current;
    if (!mesh) return;
    const side = slotColours(map);
    const colour = new THREE.Color();
    points.forEach((slot, i) => mesh.setColorAt(i, colour.set(side.get(slot) ?? DOT_COLOUR)));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [map, points]);
  const tubes = useRef<THREE.InstancedMesh>(null);
  // Only joints this rig actually has; a key for an exercise's other leg (say)
  // on a rig that has no arms just draws nothing rather than throwing.
  const highlightKeys = useMemo(() => (highlighted ?? []).filter((k) => map.triples[k]), [highlighted, map]);
  // Clicking one key point narrows the figure down to just it; clicking it
  // again brings the rest back. Uncontrolled by default (the figure tracks
  // its own clicks, among the always-lit major joints); a caller driving it
  // from elsewhere (the angle table, say) passes `activeHighlight` /
  // `onHighlightChange` and can point at *any* joint the rig has - a hip or
  // an ankle, even when it is not one of the always-lit major ones - not only
  // a member of `highlighted`, which is only the major-joint glow's own list.
  const [internalActive, setInternalActive] = useState<TripleJointKey | null>(null);
  const rawActive = controlledActive !== undefined ? controlledActive : internalActive;
  const effectiveHighlight = rawActive && map.triples[rawActive] ? rawActive : null;
  const shownHighlights = effectiveHighlight ? [effectiveHighlight] : highlightKeys;
  // The joint pinned via `pins` (JointPicker's own click-to-label tags), if any.
  const pinnedKey: TripleJointKey | null = pins?.pinned[0] ?? null;
  // The default gauge hides while a different point is picked - by either
  // mechanism a joint can be picked through - so only one point's reading
  // ever shows at a time. Picking the gauge's own joint leaves the gauge as
  // that one point, rather than hiding it too.
  const gaugeOn =
    !!gauge && (!effectiveHighlight || effectiveHighlight === gaugeKey) && (!pinnedKey || pinnedKey === gaugeKey);
  const setActiveHighlight = (next: TripleJointKey | null) => {
    if (onHighlightChange) onHighlightChange(next);
    else setInternalActive(next);
  };
  const highlightGroups = useRef<Partial<Record<TripleJointKey, THREE.Group | null>>>({});
  const gaugeGroup = useRef<THREE.Group>(null);
  const gaugeWedge = useRef<THREE.Mesh>(null);
  const tag = useRef<THREE.Group>(null);
  const value = useRef<HTMLElement>(null);
  const tagRoot = useRef<HTMLElement>(null);
  const titleText = useRef<HTMLElement>(null);
  const captionText = useRef<HTMLElement>(null);
  const unitText = useRef<HTMLElement>(null);
  const subText = useRef<HTMLElement>(null);

  // The reading's own name ("Max Knee Bend") is the same for every frame of
  // this gauge, so it is written once here rather than every frame in writeTag.
  React.useEffect(() => {
    if (!titleText.current) return;
    titleText.current.textContent = gauge?.title ?? '';
    titleText.current.style.display = gauge?.title ? '' : 'none';
  }, [gauge]);

  const v = useMemo(
    () => ({
      a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(),
      u: new THREE.Vector3(), w: new THREE.Vector3(), n: new THREE.Vector3(),
      rim: new THREE.Vector3(), prev: new THREE.Vector3(), bis: new THREE.Vector3(), from: new THREE.Vector3(),
      mid: new THREE.Vector3(), dir: new THREE.Vector3(), scale: new THREE.Vector3(),
      quat: new THREE.Quaternion(), mat: new THREE.Matrix4(),
    }),
    []
  );

  /** Write the pill's words straight into the DOM, so playback never re-renders React. */
  function writeTag(at: { caption: string; value: string; unit: string; sub: string }) {
    if (captionText.current) captionText.current.textContent = at.caption;
    if (value.current) value.current.textContent = at.value;
    if (unitText.current) unitText.current.textContent = at.unit;
    if (subText.current) {
      subText.current.textContent = at.sub;
      subText.current.style.display = at.sub ? '' : 'none';
    }
  }

  /** The gauge's wedge and pill for this frame; hidden where nothing was saved, or while another point is picked. */
  function drawGauge() {
    const group = gaugeGroup.current;
    if (!group) return;
    if (!gaugeOn) {
      group.visible = false;
      return;
    }
    const frameIdx = Math.round(frame());
    const at = gauge?.frames[frameIdx] ?? null;
    const triple = at ? map.triples[at.joint] : null;
    if (!at || !gauge || !triple) {
      group.visible = false;
      return;
    }

    // The card's own reading window (card_overlay.js's `.cardTag.lead`): the
    // tag brightens while the frame on screen is inside it, same as the app's.
    if (tagRoot.current) {
      const lead = !!gauge.trail && frameIdx >= gauge.trail.hotStart && frameIdx <= gauge.trail.hotEnd;
      tagRoot.current.classList.toggle('tag-lead', lead);
    }

    // A reading that judges itself (the knee gauge's peak) wears its own
    // green/orange/red instead of the default mint - the wedge, its rim and
    // the pill's text all swap over.
    const toneColour = at.tone ? TONE_COLOUR[at.tone] : GAUGE_COLOUR;
    const wedgeMat = gaugeWedge.current?.material as THREE.MeshBasicMaterial | undefined;
    if (wedgeMat) wedgeMat.color.set(toneColour);
    (arc.line.material as THREE.LineBasicMaterial).color.set(toneColour);
    if (tagRoot.current) {
      tagRoot.current.style.color = toneColour;
      tagRoot.current.style.borderColor = at.tone ? TONE_BORDER[at.tone] : '';
    }

    const [from, joint, to] = triple;
    const pos = arc.wedge.attributes.position.array as Float32Array;
    const rimPos = arc.rim.attributes.position.array as Float32Array;

    // A reading that is not an angle (a height, a hold, a tempo) is printed
    // beside its joint, with no wedge.
    if (!at.arc) {
      read(joint, v.b);
      group.visible = true;
      pos.fill(0);
      rimPos.fill(0);
      markDirty(arc.wedge);
      markDirty(arc.rim);
      if (tag.current) tag.current.position.set(v.b.x + ARC_RADIUS * 1.4, v.b.y + ARC_RADIUS * 0.6, v.b.z);
      writeTag(at);
      return;
    }

    read(from, v.a);
    read(joint, v.b);
    read(to, v.c);
    v.u.subVectors(v.a, v.b);
    v.w.subVectors(v.c, v.b);
    const lu = v.u.length();
    const lw = v.w.length();
    if (lu < 1e-6 || lw < 1e-6) {
      group.visible = false;
      return;
    }
    group.visible = true;
    v.u.divideScalar(lu);
    v.w.divideScalar(lw);

    // Only for the drawing: how far to sweep. Bend is swept from where the
    // thigh would carry on if the knee were straight, round to the shin.
    const interior = Math.acos(Math.max(-1, Math.min(1, v.u.dot(v.w))));
    const sweep = gauge.bend ? Math.PI - interior : interior;
    v.n.crossVectors(v.u, v.w);
    v.from.copy(v.u);
    if (gauge.bend) v.from.negate();

    // A straight limb has no plane to draw the wedge in; the number still stands.
    if (v.n.length() < 1e-5 || sweep < 1e-4) {
      pos.fill(0);
      rimPos.fill(0);
    } else {
      v.n.normalize();
      if (gauge.bend) v.n.negate();
      for (let i = 0; i <= ARC_SEGMENTS; i++) {
        v.rim.copy(v.from).applyAxisAngle(v.n, (i / ARC_SEGMENTS) * sweep).multiplyScalar(ARC_RADIUS).add(v.b);
        v.rim.toArray(rimPos, i * 3);
        if (i > 0) {
          const o = (i - 1) * 9;
          v.b.toArray(pos, o);
          v.prev.toArray(pos, o + 3);
          v.rim.toArray(pos, o + 6);
        }
        v.prev.copy(v.rim);
      }
    }
    markDirty(arc.wedge);
    markDirty(arc.rim);

    // The pill sits out past the arc, along the middle of the swept wedge.
    if (tag.current) {
      v.bis.copy(v.from).applyAxisAngle(v.n.lengthSq() > 0.5 ? v.n : UP, sweep / 2);
      if (v.bis.lengthSq() < 1e-8) v.bis.copy(v.u);
      tag.current.position.copy(v.b).add(v.bis.normalize().multiplyScalar(ARC_RADIUS * 1.55));
    }
    writeTag(at);
  }

  useFrame(() => {
    if (!visible || !dots.current || !tubes.current) return;

    for (let i = 0; i < points.length; i++) {
      read(points[i], v.a);
      dots.current.setMatrixAt(i, v.mat.compose(v.a, v.quat.identity(), v.scale.setScalar(DOT_RADIUS)));
    }
    dots.current.instanceMatrix.needsUpdate = true;

    for (let k = 0; k < bones.length; k++) {
      read(bones[k][0], v.a);
      read(bones[k][1], v.b);
      v.dir.subVectors(v.b, v.a);
      const len = v.dir.length();
      if (len < 1e-6) {
        v.mat.makeScale(0, 0, 0);
      } else {
        v.mid.addVectors(v.a, v.b).multiplyScalar(0.5);
        v.quat.setFromUnitVectors(UP, v.dir.divideScalar(len));
        v.mat.compose(v.mid, v.quat, v.scale.set(BONE_RADIUS, len, BONE_RADIUS));
      }
      tubes.current.setMatrixAt(k, v.mat);
    }
    tubes.current.instanceMatrix.needsUpdate = true;

    for (const key of shownHighlights) {
      const g = highlightGroups.current[key];
      const triple = map.triples[key];
      if (!g || !triple) continue;
      read(triple[1], v.a);
      g.position.copy(v.a);
    }

    drawGauge();

    const shown = Math.round(frame());
    for (const { spec, obj } of lineObjects) drawLine(spec, obj, spec.points(shown, pose));
  });

  return (
    <group visible={visible}>
      <instancedMesh
        key={`dots-${points.join()}`}
        ref={dots}
        args={[undefined, undefined, points.length]}
        frustumCulled={false}
        renderOrder={999}
      >
        <sphereGeometry args={[1, 14, 10]} />
        <meshBasicMaterial color="#ffffff" depthTest={false} transparent />
      </instancedMesh>
      <instancedMesh
        key={`bones-${bones.length}`}
        ref={tubes}
        args={[undefined, undefined, bones.length]}
        frustumCulled={false}
        renderOrder={997}
      >
        <cylinderGeometry args={[1, 1, 1, 12, 1, true]} />
        <meshBasicMaterial color={BONE_COLOUR} depthTest={false} transparent opacity={0.55} />
      </instancedMesh>

      {/* Clicking one narrows the figure to just it; clicking it again brings the rest back. */}
      {shownHighlights.map((key) => {
        const toggle = (e: { delta?: number; stopPropagation: () => void }) => {
          if ((e.delta ?? 0) > 4) return; // a drag to turn the model, not a click
          e.stopPropagation();
          setActiveHighlight(effectiveHighlight === key ? null : key);
        };
        const colour = (dotColourOf ?? sideDotColour)(key);
        return (
          <group
            key={key}
            ref={(g) => {
              highlightGroups.current[key] = g;
            }}
          >
            {/* Soft halo, under the core so the core always reads as the brighter point. */}
            <mesh frustumCulled={false} renderOrder={999} onClick={toggle} onPointerOver={(e) => { e.stopPropagation(); document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = ''; }}>
              <sphereGeometry args={[HIGHLIGHT_HALO_RADIUS, 14, 10]} />
              <meshBasicMaterial color={colour} depthTest={false} transparent opacity={0.28} />
            </mesh>
            <mesh frustumCulled={false} renderOrder={1000} onClick={toggle}>
              <sphereGeometry args={[HIGHLIGHT_CORE_RADIUS, 14, 10]} />
              <meshBasicMaterial color={colour} depthTest={false} transparent opacity={0.95} />
            </mesh>
          </group>
        );
      })}

      {lineObjects.map(({ obj }, i) => (
        <primitive key={i} object={obj} />
      ))}

      <group ref={gaugeGroup} visible={false}>
        <mesh ref={gaugeWedge} geometry={arc.wedge} frustumCulled={false} renderOrder={997}>
          <meshBasicMaterial
            color={GAUGE_COLOUR}
            transparent
            opacity={0.22}
            side={THREE.DoubleSide}
            depthTest={false}
          />
        </mesh>
        <primitive object={arc.line} />
        {visible && gauge && gaugeOn && (
          <group ref={tag}>
            <Html center zIndexRange={[20, 10]} style={{ pointerEvents: 'none' }}>
              <span
                ref={tagRoot}
                data-stage-tag
                className="flex flex-col items-start gap-0.5 whitespace-nowrap rounded-xl px-3 py-1.5 leading-none backdrop-blur-md transition-colors"
                style={TAG_STYLE}
              >
                <i
                  ref={titleText}
                  className="text-[9.5px] not-italic font-bold uppercase tracking-wide opacity-80"
                  style={{ display: 'none' }}
                />
                <span className="flex items-baseline gap-1 text-[13px] font-semibold tabular-nums">
                  <i ref={captionText} className="text-[10px] not-italic font-medium opacity-70" />
                  <span>
                    <b ref={value}>--</b>
                    <i ref={unitText} className="ml-px text-[9px] not-italic opacity-55" />
                  </span>
                </span>
                <i ref={subText} className="text-[10px] not-italic font-medium opacity-70" style={{ display: 'none' }} />
              </span>
            </Html>
          </group>
        )}
      </group>

      {visible && pins && (
        <JointPicker map={map} read={read} frame={frame} pins={pins} skip={gaugeKey} bend={!!gauge?.bend} valueOf={pinValueOf} />
      )}
    </group>
  );
}

/**
 * Invisible targets over every joint with an angle, to click; and a tag on
 * each pinned one. Tags follow their joint and re-read the angle every frame,
 * written straight into the DOM so playback never re-renders React.
 */
function JointPicker({
  map,
  read,
  frame,
  pins,
  skip,
  bend,
  valueOf,
}: {
  map: JointMap;
  read: JointReader;
  frame: FrameReader;
  pins: JointPins;
  /**
   * The analysis's number for a joint (the phone's corrected angle), shown in
   * place of the bones' own wherever it has one: only a joint it does not
   * measure reads off the bones.
   */
  valueOf?: (key: TripleJointKey, frame: number) => number | null;
  /** The knee the gauge labels itself, with its analysed angle - no second tag there. */
  skip: TripleJointKey | null;
  /**
   * Knees and hips read as bend (0° straight), as the main gauge does on a
   * standing or lying exercise; every other joint reads its angle, 180° straight.
   */
  bend: boolean;
}) {
  const keys = useMemo(() => Object.keys(map.triples) as TripleJointKey[], [map]);
  const targets = useRef<(THREE.Mesh | null)[]>([]);
  const tags = useRef<Partial<Record<TripleJointKey, THREE.Group | null>>>({});
  const values = useRef<Partial<Record<TripleJointKey, HTMLElement | null>>>({});
  const v = useMemo(
    () => ({
      a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), u: new THREE.Vector3(),
      w: new THREE.Vector3(), p: new THREE.Vector3(), out: new THREE.Vector3(),
    }),
    []
  );

  /** One white leader per joint, from the joint out to its tag; unpinned ones collapse to nothing. */
  const leaders = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(keys.length * 6), 3));
    const lines = new THREE.LineSegments(
      geometry,
      new THREE.LineBasicMaterial({ color: LEADER_COLOUR, depthTest: false, transparent: true, opacity: 0.95 })
    );
    lines.renderOrder = 1001;
    lines.frustumCulled = false;
    return lines;
  }, [keys.length]);
  React.useEffect(
    () => () => {
      leaders.geometry.dispose();
      (leaders.material as THREE.Material).dispose();
    },
    [leaders]
  );

  /** Moves the click targets onto the joints, and each pinned tag and its leader out beside its joint. */
  function place() {
    const seg = leaders.geometry.attributes.position.array as Float32Array;
    seg.fill(0);
    read(map.pelvis, v.p);

    keys.forEach((key, i) => {
      const [from, joint, to] = map.triples[key];
      read(joint, v.b);
      targets.current[i]?.position.copy(v.b);

      const tag = tags.current[key];
      if (!tag) return;
      // Out from the body's middle, level, and a little up: the tag stands clear
      // of the figure and of the joint, joined back to it by the white leader.
      v.out.subVectors(v.b, v.p).setY(0);
      if (v.out.lengthSq() < 1e-4) v.out.set(1, 0, 0);
      v.out.normalize().multiplyScalar(TAG_REACH).setY(0.06);
      tag.position.copy(v.b).add(v.out);
      v.b.toArray(seg, i * 6);
      tag.position.toArray(seg, i * 6 + 3);

      read(from, v.a);
      read(to, v.c);
      v.u.subVectors(v.a, v.b);
      v.w.subVectors(v.c, v.b);
      const el = values.current[key];
      if (el) {
        const theta = v.u.lengthSq() > 1e-10 && v.w.lengthSq() > 1e-10 ? THREE.MathUtils.radToDeg(v.u.angleTo(v.w)) : NaN;
        const deg = valueOf?.(key, frame()) ?? (bend && BEND_JOINTS.has(key) ? 180 - theta : theta);
        el.textContent = Number.isFinite(deg) ? String(Math.round(deg)) : '--';
      }
    });
    markDirty(leaders.geometry);
  }

  useFrame(() => place());

  return (
    <>
      <primitive object={leaders} />
      {keys.map((key, i) => (
        <mesh
          key={key}
          ref={(m) => {
            targets.current[i] = m;
          }}
          renderOrder={1000}
          onClick={(e) => {
            // A drag to turn the model is not a click on a joint. The gauge's
            // own joint takes its click too (its tag is the gauge's), or the
            // click falls through to whichever joint sits behind it.
            if (e.delta > 4) return;
            e.stopPropagation();
            pins.onToggle(key);
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            document.body.style.cursor = '';
          }}
        >
          <sphereGeometry args={[PICK_RADIUS, 10, 8]} />
          <meshBasicMaterial transparent opacity={0} depthTest={false} depthWrite={false} />
        </mesh>
      ))}

      {pins.pinned
        .filter((key) => map.triples[key] && key !== skip)
        .map((key) => (
          <group
            key={key}
            ref={(g) => {
              tags.current[key] = g;
            }}
          >
            <Html zIndexRange={[20, 10]} style={{ pointerEvents: 'none' }}>
              <span
                data-stage-tag="pin"
                className="flex -translate-x-1/2 -translate-y-1/2 flex-col items-start gap-0.5 whitespace-nowrap rounded-xl px-3 py-1.5 leading-none backdrop-blur-md"
                style={PIN_TAG_STYLE}
              >
                <i className="text-[9.5px] not-italic font-semibold uppercase tracking-wide opacity-75">
                  {JOINT_LABELS[key]}
                </i>
                <span className="text-[13px] font-semibold tabular-nums">
                  <b
                    ref={(el) => {
                      values.current[key] = el;
                    }}
                  >
                    --
                  </b>
                  <i className="ml-px text-[9px] not-italic font-medium opacity-60">°</i>
                </span>
              </span>
            </Html>
          </group>
        ))}
    </>
  );
}

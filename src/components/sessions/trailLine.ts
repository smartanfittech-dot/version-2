/**
 * Trajectory line
 *
 * The Trajectory toggle's path for one joint: a glowing, pixel-width line
 * (`LineMaterial` ignores `linewidth` on a plain `THREE.Line`, which is why
 * the app's own overlay lines use it too), dim at the frame it started and
 * bright by the frame it is drawn to - the same read as the mobile app's
 * fading trail. Revealed up to the frame on screen rather than drawn whole,
 * so it grows with playback instead of showing the whole clip at once.
 */

import * as THREE from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

/**
 * The fade's two ends, per theme. Dark mode's stage is a near-black studio
 * backdrop, so a near-black dim end reads as "fading into the backdrop"; the
 * light mode stage is a pale grey-white, where that same near-black dim end
 * just reads as a dark smudge - so there it fades toward a pale mint instead.
 */
const FADE = {
  light: { dim: new THREE.Color('#d7f5df'), bright: new THREE.Color('#1aa352') },
  dark: { dim: new THREE.Color('#123222'), bright: new THREE.Color('#a4feb7') },
} as const;

export interface TrailLine {
  object: Line2;
  /** Segments in the path - the frame count the line was built for, minus one. */
  segmentCount: number;
}

/** `positions` is one point per frame, flattened (x0,y0,z0, x1,y1,z1, …). */
export function createTrailLine(positions: Float32Array, theme: 'light' | 'dark' = 'dark'): TrailLine {
  const { dim, bright } = FADE[theme];
  const frameCount = positions.length / 3;
  const colors = new Float32Array(positions.length);
  for (let i = 0; i < frameCount; i++) {
    const t = frameCount > 1 ? i / (frameCount - 1) : 1;
    const c = dim.clone().lerp(bright, t);
    colors.set([c.r, c.g, c.b], i * 3);
  }

  const geometry = new LineGeometry();
  geometry.setPositions(positions);
  geometry.setColors(colors);

  const material = new LineMaterial({
    vertexColors: true,
    linewidth: 3,
    worldUnits: false,
    transparent: true,
    opacity: 0.95,
    depthTest: false,
  });

  const object = new Line2(geometry, material);
  object.renderOrder = 998;
  object.frustumCulled = false;

  return { object, segmentCount: Math.max(0, frameCount - 1) };
}

/** Draw only the path up to `frame`, so the line grows as playback reaches each point. */
export function revealTrailLine(trail: TrailLine, frame: number) {
  trail.object.geometry.instanceCount = Math.max(0, Math.min(trail.segmentCount, Math.round(frame)));
}

export function disposeTrailLine(trail: TrailLine) {
  trail.object.geometry.dispose();
  (trail.object.material as LineMaterial).dispose();
}

export function setTrailResolution(trail: TrailLine, width: number, height: number) {
  (trail.object.material as LineMaterial).resolution.set(width, height);
}

export interface CardTrailLine extends TrailLine {
  /** The replay frame the path's first point sits on - `revealCardTrail` counts from here. */
  loFrame: number;
}

/**
 * A reading card's own trajectory (card_overlay.js's `drawTrail`): two FLAT
 * tones, not a gradient - dim outside the card's own reading window, bright
 * inside it, over just the window the card's path covers rather than the
 * whole clip.
 */
export function createCardTrailLine(
  jointAt: (frame: number) => [number, number, number],
  loFrame: number,
  hiFrame: number,
  hotStart: number,
  hotEnd: number,
  theme: 'light' | 'dark' = 'dark'
): CardTrailLine {
  const { dim, bright } = FADE[theme];
  const count = Math.max(2, hiFrame - loFrame + 1);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const frame = loFrame + i;
    positions.set(jointAt(frame), i * 3);
    const c = frame >= hotStart && frame <= hotEnd ? bright : dim;
    colors.set([c.r, c.g, c.b], i * 3);
  }

  const geometry = new LineGeometry();
  geometry.setPositions(positions);
  geometry.setColors(colors);

  const material = new LineMaterial({
    vertexColors: true,
    linewidth: 3.4,
    worldUnits: false,
    transparent: true,
    opacity: 0.95,
    depthTest: false,
  });

  const object = new Line2(geometry, material);
  object.renderOrder = 998;
  object.frustumCulled = false;

  return { object, segmentCount: count - 1, loFrame };
}

/** Like `revealTrailLine`, but counting from the card trail's own first frame rather than 0. */
export function revealCardTrail(trail: CardTrailLine, frame: number) {
  trail.object.geometry.instanceCount = Math.max(0, Math.min(trail.segmentCount, Math.round(frame - trail.loFrame)));
}

/** The dot `drawTrail` drops on the frame the card's number was read on. */
export function createReadDot(position: [number, number, number], theme: 'light' | 'dark' = 'dark'): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.016, 12, 8),
    new THREE.MeshBasicMaterial({ color: FADE[theme].bright, transparent: true, opacity: 0.95, depthTest: false })
  );
  mesh.position.set(...position);
  mesh.renderOrder = 999;
  mesh.frustumCulled = false;
  return mesh;
}

export function disposeReadDot(mesh: THREE.Mesh) {
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
}

/** The dot only pops in once the trail has grown as far as its frame. */
export function setReadDotVisible(mesh: THREE.Mesh, visible: boolean) {
  mesh.visible = visible;
}

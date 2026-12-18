/**
 * Surface form heatmap
 *
 * Port of the portal's `frameConstraints` joint mapping plus its GLSL surface
 * heat field (itself a port of the floor app's posture engine). The pipeline's
 * per-frame posture rows name body parts in prose — "L Elbow Over-bent", "Spine
 * Upright" — so each phrase is resolved to the joints it talks about, ranked by
 * risk, and blended into the avatar's own materials as a soft glow:
 *
 *   green  — checked this frame and fine        (OK)
 *   orange — moderate risk                      (Caution)
 *   red    — high risk                          (Violation)
 *
 * The glow is injected through `onBeforeCompile`, so the body keeps its
 * textures, lighting and skinning; only the fragment colour is mixed. Each
 * viewport owns a field of its own, since front and side must not share
 * uniforms.
 */

import * as THREE from 'three';
import type { ConstraintFrame, Risk } from './constraints';

/* ---------- posture phrase → joints ---------- */

/**
 * SMPL joint indices, the vocabulary the portal's mapping is written in:
 * 0 Pelvis · 1/2 L/R Hip · 3 Spine1 · 4/5 L/R Knee · 6 Spine2 · 7/8 L/R Ankle ·
 * 9 Spine3 · 10/11 L/R Foot · 12 Neck · 13/14 L/R Collar · 15 Head ·
 * 16/17 L/R Shoulder · 18/19 L/R Elbow · 20/21 L/R Wrist · 22/23 L/R Hand.
 */
export type SmplIndex = number;

/** SMPL index → index into the avatar GLB's mixamo skeleton. */
export const SMPL_TO_BONE: Record<SmplIndex, number> = {
  0: 0, // Hips
  1: 55, 2: 60, // UpLeg
  3: 1, // Spine
  4: 56, 5: 61, // Leg
  6: 2, // Spine1
  7: 57, 8: 62, // Foot
  9: 3, // Spine2
  10: 58, 11: 63, // ToeBase
  12: 4, // Neck
  13: 7, 14: 31, // Shoulder (collar)
  15: 5, // Head
  16: 8, 17: 32, // Arm
  18: 9, 19: 33, // ForeArm
  20: 10, 21: 34, // Hand
  22: 10, 23: 34,
};

const hasWord = (s: string, w: string) => new RegExp(`\\b${w}\\b`).test(s);

/** The joints a posture phrase refers to, keyed on body-part nouns and side. */
export function postureBoneIndices(phrase: string): Set<SmplIndex> {
  const p = phrase.toLowerCase();
  const left = hasWord(p, 'l') || p.includes('left');
  const right = hasWord(p, 'r') || p.includes('right');

  const out = new Set<SmplIndex>();
  const addLR = (l: number, r: number) => {
    if (left && !right) out.add(l);
    else if (right && !left) out.add(r);
    else {
      out.add(l);
      out.add(r);
    }
  };

  // Order matters: the more specific part is matched first.
  if (p.includes('wrist')) addLR(20, 21);
  if (p.includes('forearm') || p.includes('elbow')) addLR(18, 19);
  else if (p.includes('arm')) addLR(16, 17);
  if (p.includes('shoulder') || p.includes('scapula') || p.includes('scapular')) addLR(16, 17);
  if (p.includes('knee')) addLR(4, 5);
  if (p.includes('ankle') || p.includes('heel') || p.includes('foot')) addLR(7, 8);
  if (p.includes('thigh') || p.includes('leg')) addLR(1, 2);
  if (p.includes('hip') || p.includes('pelvis')) {
    out.add(0);
    addLR(1, 2);
  }
  if (
    p.includes('spine') ||
    p.includes('back') ||
    p.includes('lumbar') ||
    p.includes('torso') ||
    p.includes('trunk')
  ) {
    out.add(3);
    out.add(6);
    out.add(9);
  }
  if (p.includes('neck') || p.includes('head')) out.add(12);
  return out;
}

const RISK_RANK: Record<Risk, number> = { low: 0, moderate: 1, high: 2 };

/**
 * One frame's joint severity: SMPL index → worst rank across its checks. A
 * passing check still lights its joint green, so a monitored-but-fine joint
 * reads as watched rather than absent; a failing check on the same joint wins.
 */
export function frameBoneSeverity(frame: ConstraintFrame): Record<number, number> {
  const out: Record<number, number> = {};
  const apply = (posture: string, risk: Risk) => {
    const rank = RISK_RANK[risk] ?? 0;
    for (const idx of postureBoneIndices(posture)) {
      if (out[idx] === undefined || rank > out[idx]) out[idx] = rank;
    }
  };
  frame.correct.forEach((c) => apply(c.posture, 'low'));
  frame.incorrect.forEach((c) => apply(c.posture, c.risk));
  return out;
}

/* ---------- the shader field ---------- */

export const HEAT_MAX = 24;

/** Rank → glow tint: clean green, caution orange, violation red. */
export const SEVERITY_HEX = [0x22cc3e, 0xff8c1a, 0xff2626];
/**
 * Surface falloff radius per rank, in metres. Risk still escalates, but the
 * warm ranks are kept tighter than the portal's so a caution over the trunk
 * reads as a marked region rather than a flood.
 */
const HEAT_RADIUS = [0.12, 0.14, 0.16];
/**
 * Tint strength per rank. Deliberately gentler than the portal's — the glow is
 * there to point at a joint, not to repaint the avatar, and the body's own
 * shading has to stay legible underneath it.
 */
const HEAT_INTENSITY = [0.6, 0.45, 0.35];

/** Deep torso bones need the full radius to reach skin; thin limbs stay local. */
const REGION_SCALE: Record<number, number> = {
  0: 1.0,
  1: 0.8, 2: 0.8,
  3: 1.0,
  4: 0.8, 5: 0.8,
  6: 0.8,
  7: 0.7, 8: 0.7,
  9: 1.0,
  10: 0.6, 11: 0.6,
  12: 0.6,
  13: 0.8, 14: 0.8,
  16: 0.7, 17: 0.7,
  18: 0.6, 19: 0.6,
  20: 0.6, 21: 0.6,
  22: 0.6, 23: 0.6,
};

/** Spine joints sit on the posterior centreline — push their glow onto the chest. */
const FRONT_OFFSET: Record<number, number> = { 3: 0.12, 6: 0.1, 9: 0.12 };

/** The head is never lit — a source there floods the whole skull. */
const EXCLUDE = new Set([15]);

const radiusFor = (index: number, rank: number) => HEAT_RADIUS[rank] * (REGION_SCALE[index] ?? 1);

interface HeatSource {
  index: number;
  hex: number;
  radius: number;
  intensity: number;
  front: number;
}

export interface SurfaceHeatField {
  patchMaterial: (material: THREE.Material) => void;
  setSources: (severityByIndex: Record<number, number> | null) => void;
  setVisible: (on: boolean) => void;
  writePositions: (bones: THREE.Bone[]) => void;
}

export function createSurfaceHeatField(): SurfaceHeatField {
  const pos: THREE.Vector3[] = [];
  const col: THREE.Color[] = [];
  const rad: number[] = [];
  const inten: number[] = [];
  const gate: number[] = [];
  for (let i = 0; i < HEAT_MAX; i++) {
    pos.push(new THREE.Vector3());
    col.push(new THREE.Color(0x000000));
    rad.push(0.0001);
    inten.push(0);
    gate.push(0);
  }

  const uniforms = {
    uHeatCount: { value: 0 },
    uHeatPos: { value: pos },
    uHeatColor: { value: col },
    uHeatRadius: { value: rad },
    uHeatIntensity: { value: inten },
    uHeatGate: { value: gate },
  };

  let activeSources: HeatSource[] = [];
  let visible = true;

  const _tmp = new THREE.Vector3();
  const _up = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _fwd = new THREE.Vector3();
  const _a = new THREE.Vector3();
  const _b = new THREE.Vector3();

  function patchMaterial(material: THREE.Material) {
    const mat = material as THREE.Material & { userData: { _heatPatched?: boolean } };
    if (!mat || mat.userData._heatPatched) return;
    mat.userData._heatPatched = true;

    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = function (shader, renderer) {
      if (prev) prev.call(this, shader, renderer);

      Object.assign(shader.uniforms, uniforms);

      shader.vertexShader = `varying vec3 vHeatWPos;\nvarying vec3 vHeatWNormal;\n${shader.vertexShader}`;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n' +
          '  vHeatWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n' +
          '  vHeatWNormal = normalize(mat3(modelMatrix) * objectNormal);'
      );

      shader.fragmentShader =
        'varying vec3 vHeatWPos;\n' +
        'varying vec3 vHeatWNormal;\n' +
        'uniform int uHeatCount;\n' +
        `uniform vec3 uHeatPos[${HEAT_MAX}];\n` +
        `uniform vec3 uHeatColor[${HEAT_MAX}];\n` +
        `uniform float uHeatRadius[${HEAT_MAX}];\n` +
        `uniform float uHeatIntensity[${HEAT_MAX}];\n` +
        `uniform float uHeatGate[${HEAT_MAX}];\n` +
        shader.fragmentShader;

      // Every source accumulates into one field, then tints once, so overlapping
      // sources merge into a gradient instead of reading as bright dots.
      const heatCode =
        '  vec3 heatAccum = vec3(0.0);\n' +
        '  float heatW = 0.0;\n' +
        '  vec3 heatN = normalize(vHeatWNormal);\n' +
        `  for (int hi = 0; hi < ${HEAT_MAX}; hi++) {\n` +
        '    if (hi >= uHeatCount) break;\n' +
        '    vec3 hToS = uHeatPos[hi] - vHeatWPos;\n' +
        '    float hd = length(hToS);\n' +
        '    float hr = max(uHeatRadius[hi], 0.0001);\n' +
        '    float hf = 1.0 - smoothstep(0.0, hr, hd);\n' +
        '    float w = hf * uHeatIntensity[hi];\n' +
        '    if (uHeatGate[hi] > 0.5) {\n' +
        '      float facing = dot(heatN, hToS / max(hd, 1e-4));\n' +
        '      w *= smoothstep(-0.25, 0.35, facing);\n' +
        '    }\n' +
        '    heatAccum += uHeatColor[hi] * w;\n' +
        '    heatW += w;\n' +
        '  }\n' +
        '  if (heatW > 0.0001) {\n' +
        '    vec3 heatColor = heatAccum / heatW;\n' +
        '    float cov = smoothstep(0.0, 1.0, clamp(heatW, 0.0, 1.0));\n' +
        '    gl_FragColor.rgb = mix(gl_FragColor.rgb, heatColor, cov * 0.55);\n' +
        '    gl_FragColor.rgb += heatColor * cov * 0.04;\n' +
        '  }\n';

      if (shader.fragmentShader.includes('#include <dithering_fragment>')) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          `#include <dithering_fragment>\n${heatCode}`
        );
      } else {
        shader.fragmentShader = shader.fragmentShader.replace(/}\s*$/, `${heatCode}}\n`);
      }
    };

    mat.needsUpdate = true;
  }

  function setSources(severityByIndex: Record<number, number> | null) {
    const list: HeatSource[] = [];
    if (severityByIndex) {
      for (const key of Object.keys(severityByIndex)) {
        const index = Number(key);
        if (EXCLUDE.has(index)) continue;
        const rank = Math.max(0, Math.min(2, severityByIndex[index] | 0));
        list.push({
          index,
          hex: SEVERITY_HEX[rank],
          radius: radiusFor(index, rank),
          intensity: HEAT_INTENSITY[rank],
          front: FRONT_OFFSET[index] ?? 0,
        });
        if (list.length >= HEAT_MAX) break;
      }
    }
    activeSources = list;
  }

  const setVisible = (on: boolean) => {
    visible = on;
  };

  /** Per frame: follow the animated bones so the glow stays on the body. */
  function writePositions(bones: THREE.Bone[]) {
    let n = 0;
    const boneAt = (smpl: number) => bones[SMPL_TO_BONE[smpl]] ?? null;

    if (visible && bones.length) {
      // Anterior axis from live bones: up = Hips→Neck, right = L→R hip,
      // forward = up × right, flipped toward the camera.
      let haveFwd = false;
      const hips = boneAt(0);
      const neck = boneAt(12);
      const lhip = boneAt(1);
      const rhip = boneAt(2);
      if (hips && neck && lhip && rhip) {
        hips.getWorldPosition(_a);
        neck.getWorldPosition(_b);
        _up.subVectors(_b, _a);
        lhip.getWorldPosition(_a);
        rhip.getWorldPosition(_b);
        _right.subVectors(_a, _b);
        _fwd.crossVectors(_up, _right);
        if (_fwd.lengthSq() > 1e-8) {
          _fwd.normalize();
          if (_fwd.z < 0) _fwd.negate();
          haveFwd = true;
        }
      }

      for (let i = 0; i < activeSources.length && n < HEAT_MAX; i++) {
        const h = activeSources[i];
        const bone = boneAt(h.index);
        if (!bone) continue;
        bone.getWorldPosition(_tmp);
        if (h.front > 0 && haveFwd) _tmp.addScaledVector(_fwd, h.front);
        uniforms.uHeatPos.value[n].copy(_tmp);
        uniforms.uHeatColor.value[n].set(h.hex);
        uniforms.uHeatRadius.value[n] = h.radius;
        uniforms.uHeatIntensity.value[n] = h.intensity;
        uniforms.uHeatGate.value[n] = 0;
        n++;
      }
    }
    uniforms.uHeatCount.value = n;
  }

  return { patchMaterial, setSources, setVisible, writePositions };
}

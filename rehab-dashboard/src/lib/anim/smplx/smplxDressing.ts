/**
 * The patient's own SMPL-X body, dressed - the mobile app's standing viewer.
 *
 * Ported from the mobile app (assets/web/smplx_body.js and smpl_viewer.js).
 * The neutral GLB is every patient's build; a pose blob carries `v_shaped`
 * (this patient's rest mesh) and `j_rest` (their rest joints), and with the
 * shared skinning in smplx_body_v1.bin they make a body that is this person
 * and still bends. The tee and shorts are then fitted to it, pushed back
 * outside it, and bound to its surface (garments.js); every frame the body is
 * posed on the CPU only so the clothes can ride its triangles - the GPU still
 * draws the body. The skin under the clothes is not drawn at all.
 *
 * Why not dress the GLB: its 11,313 vertices are the clip's 10,475 split along
 * UV seams and interleaved, so the garments' binding (SMPL-X vertex order)
 * cannot reach it. Clips without `v_shaped` keep the bare GLB, as on mobile.
 */

import * as THREE from 'three';
import { decodeBlob, type Blob } from '../mhr/mhrLbs.js';
import Garments, { type GarmentAsset, type WrapBinding } from '../mhr/garments.js';

/** The shared body: parents, faces and skin from smplx_asset_v1.bin, and nothing else. */
export const SMPLX_BODY_URL = '/models/smplx_body_v1.bin';
/** The mobile app's garments_v1.bin.br, unpacked. */
export const SMPLX_GARMENTS_URL = '/models/smplx_garments_v1.bin';

/** Tee and shorts, with the mobile viewer's colours and push-out clearances (Blender's, in metres). */
const GARMENT_SPEC: [string, number, number][] = [
  ['tee', 0x31b29f, 0.0015],
  ['shorts', 0x2d3b45, 0.003],
];

export interface SmplxDressingAssets {
  body: Blob;
  garments: Blob | null;
}

let assets: Promise<SmplxDressingAssets | null> | null = null;

async function fetchBuffer(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} HTTP ${res.status}`);
  return res.arrayBuffer();
}

/** The shared body and garments, fetched once. Null when the body cannot load: the GLB stands in. */
export function loadSmplxDressing(): Promise<SmplxDressingAssets | null> {
  if (!assets) {
    assets = Promise.all([
      fetchBuffer(SMPLX_BODY_URL).then(decodeBlob),
      // Optional, as on mobile: without them the patient's body plays undressed.
      fetchBuffer(SMPLX_GARMENTS_URL)
        .then(decodeBlob)
        .catch((err) => {
          console.warn('[smplx] garments unavailable', err);
          return null;
        }),
    ])
      .then(([body, garments]) => ({ body, garments }))
      .catch((err) => {
        console.warn('[smplx] patient body unavailable', err);
        assets = null;
        return null;
      });
  }
  return assets;
}

/** The strongest four bones per vertex, renormalised - smplx_body.js topFour(). */
function topFour(asset: Blob, nVerts: number) {
  const counts = asset.skin_counts;
  const joints = asset.skin_joints;
  const weights = asset.skin_weights;
  const outJ = new Uint16Array(nVerts * 4);
  const outW = new Float32Array(nVerts * 4);
  let at = 0;
  for (let v = 0; v < nVerts; v++) {
    const c = counts[v];
    const bj = [0, 0, 0, 0];
    const bw = [0, 0, 0, 0];
    for (let k = 0; k < c; k++) {
      const w = weights[at + k] / 65535;
      const j = joints[at + k];
      for (let slot = 0; slot < 4; slot++) {
        if (w > bw[slot]) {
          for (let s = 3; s > slot; s--) {
            bw[s] = bw[s - 1];
            bj[s] = bj[s - 1];
          }
          bw[slot] = w;
          bj[slot] = j;
          break;
        }
      }
    }
    let sum = bw[0] + bw[1] + bw[2] + bw[3];
    if (sum <= 0) {
      bw[0] = 1;
      sum = 1;
    }
    for (let q = 0; q < 4; q++) {
      outJ[v * 4 + q] = bj[q];
      outW[v * 4 + q] = bw[q] / sum;
    }
    at += c;
  }
  return { joints: outJ, weights: outW };
}

export interface ClothPiece {
  tag: string;
  colour: number;
  geometry: THREE.BufferGeometry;
  binding: WrapBinding;
}

export interface DressedBody {
  mesh: THREE.SkinnedMesh;
  bones: THREE.Bone[];
  /** The clothes, in world space: their positions are written from the posed body. */
  clothes: ClothPiece[];
  /** Re-wrap the clothes onto the body as its bones are posed now. Call after the world matrices update. */
  follow(): void;
  dispose(): void;
}

/**
 * Build this patient's body and dress it - smplx_body.js build() and
 * smpl_viewer.js dressPatient().
 */
export function buildDressedBody(
  shared: SmplxDressingAssets,
  vShaped: Float32Array,
  jRest: Float32Array,
  material: THREE.Material
): DressedBody {
  const asset = shared.body;
  const faces = asset.faces as unknown as Uint16Array;
  const nVerts = vShaped.length / 3;
  const parents = asset.parents;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vShaped), 3));
  const fullIndex = new THREE.BufferAttribute(new Uint16Array(faces), 1);
  geo.setIndex(fullIndex);
  const skin = topFour(asset, nVerts);
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(skin.joints, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(skin.weights, 4));
  // The asset ships no normals and the mesh is this patient's shape.
  geo.computeVertexNormals();

  // Bones carry the offset from their parent: this patient's proportions.
  const bones: THREE.Bone[] = [];
  for (let j = 0; j < parents.length; j++) {
    const bone = new THREE.Bone();
    bone.name = `J${j}`;
    const p = parents[j];
    if (p < 0) bone.position.set(jRest[0], jRest[1], jRest[2]);
    else {
      bone.position.set(jRest[j * 3] - jRest[p * 3], jRest[j * 3 + 1] - jRest[p * 3 + 1], jRest[j * 3 + 2] - jRest[p * 3 + 2]);
      bones[p].add(bone);
    }
    bones.push(bone);
  }

  const mesh = new THREE.SkinnedMesh(geo, material);
  mesh.add(bones[0]);
  // World matrices first: the Skeleton computes its inverse bind matrices from them.
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones), mesh.matrixWorld);
  mesh.frustumCulled = false;

  const clothes: ClothPiece[] = [];
  const g = shared.garments as GarmentAsset | null;
  let restNormals: Float32Array | null = null;
  if (g) {
    const normals = Garments.bodyNormals(vShaped, faces);
    const templateNormals = Garments.bodyNormals(g.v_template as Float32Array, faces);
    const vertTris = Garments.vertexTriangles(faces, nVerts);
    for (const [tag, colour, clearance] of GARMENT_SPEC) {
      if (!g[`${tag}_verts`]) continue;
      const fitted = Garments.fit(g, tag, vShaped);
      const base = Garments.baseline(g, tag, g.v_template as Float32Array, templateNormals);
      Garments.pushOut(g, tag, fitted, vShaped, normals, clearance, 4, base);
      // Bound after the push-out, so the relationship frozen is the corrected one.
      const binding = Garments.wrapBind(g, tag, fitted, vShaped, normals, vertTris, faces);
      const cloth = new THREE.BufferGeometry();
      const pos = new THREE.BufferAttribute(fitted, 3);
      pos.setUsage(THREE.DynamicDrawUsage);
      cloth.setAttribute('position', pos);
      cloth.setIndex(new THREE.BufferAttribute(new Uint16Array(g[`${tag}_faces`] as ArrayLike<number>), 1));
      cloth.computeVertexNormals();
      clothes.push({ tag, colour, geometry: cloth, binding });
    }
    restNormals = normals;
    // The skin under the fabric is not drawn, so nothing can poke through.
    // Only the index is swapped; the normals came from the whole body above.
    const hidden = Garments.hiddenBody(g, { faces }, ['tee', 'shorts'], 1.0, 3);
    geo.setIndex(new THREE.BufferAttribute(hidden.index, 1));
  }

  const posedVerts = new Float32Array(vShaped.length);
  const posedNormals = new Float32Array(vShaped.length);
  const mats = new Float32Array(bones.length * 16);
  const tmp = new THREE.Matrix4();

  /** The body posed on the CPU, only to feed the wrap - smpl_viewer.js poseBodyOnCpu(). */
  function poseBodyOnCpu() {
    const skeleton = mesh.skeleton;
    for (let b = 0; b < bones.length; b++) {
      tmp.multiplyMatrices(skeleton.bones[b].matrixWorld, skeleton.boneInverses[b]);
      tmp.toArray(mats, b * 16);
    }
    const J = skin.joints, W = skin.weights, rn = restNormals!;
    for (let i = 0; i < nVerts; i++) {
      const x = vShaped[i * 3], y = vShaped[i * 3 + 1], z = vShaped[i * 3 + 2];
      const nx = rn[i * 3], ny = rn[i * 3 + 1], nz = rn[i * 3 + 2];
      let ox = 0, oy = 0, oz = 0, mx = 0, my = 0, mz = 0;
      for (let k = 0; k < 4; k++) {
        const wgt = W[i * 4 + k];
        if (wgt <= 0) continue;
        const m = J[i * 4 + k] * 16;
        ox += wgt * (mats[m] * x + mats[m + 4] * y + mats[m + 8] * z + mats[m + 12]);
        oy += wgt * (mats[m + 1] * x + mats[m + 5] * y + mats[m + 9] * z + mats[m + 13]);
        oz += wgt * (mats[m + 2] * x + mats[m + 6] * y + mats[m + 10] * z + mats[m + 14]);
        mx += wgt * (mats[m] * nx + mats[m + 4] * ny + mats[m + 8] * nz);
        my += wgt * (mats[m + 1] * nx + mats[m + 5] * ny + mats[m + 9] * nz);
        mz += wgt * (mats[m + 2] * nx + mats[m + 6] * ny + mats[m + 10] * nz);
      }
      posedVerts[i * 3] = ox;
      posedVerts[i * 3 + 1] = oy;
      posedVerts[i * 3 + 2] = oz;
      const l = Math.sqrt(mx * mx + my * my + mz * mz) || 1;
      posedNormals[i * 3] = mx / l;
      posedNormals[i * 3 + 1] = my / l;
      posedNormals[i * 3 + 2] = mz / l;
    }
  }

  return {
    mesh,
    bones,
    clothes,
    follow() {
      if (!clothes.length) return;
      poseBodyOnCpu();
      for (const c of clothes) {
        const pos = c.geometry.getAttribute('position') as THREE.BufferAttribute;
        // 2 mm of lift stands in for the thickness these shells do not have.
        Garments.wrapApply(c.binding, posedVerts, posedNormals, faces, 0.002, pos.array as Float32Array);
        pos.needsUpdate = true;
        c.geometry.computeVertexNormals();
      }
    },
    dispose() {
      geo.dispose();
      for (const c of clothes) c.geometry.dispose();
    },
  };
}

/**
 * Avatar textures
 *
 * Port of the portal's `lib/avatarTextures.js`. The GLB exposes five materials
 * by name — Body, Hair, Shirt, Pant, Shoe — and the clothing is applied as
 * baseColor maps at runtime. Without this the avatar renders as flat untextured
 * geometry.
 *
 * GLTF UVs must not be flipped and baseColor is sRGB, matching the Flutter
 * bridge the pipeline came from. Hair is forced black regardless of its map.
 */

import * as THREE from 'three';

export const PART_NAMES = ['Body', 'Hair', 'Shirt', 'Pant', 'Shoe'] as const;
export type PartName = (typeof PART_NAMES)[number];

export const DEFAULT_TEXTURES: Record<PartName, string> = {
  Body: '/textures/male/Body/body.png',
  Hair: '/textures/male/Hair/hair.png',
  Shirt: '/textures/male/Shirt/shirt1.png',
  Pant: '/textures/male/Pant/pant.png',
  Shoe: '/textures/male/Shoe/shoe1.png',
};

function configureTexture(texture: THREE.Texture): THREE.Texture {
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** DoubleSide + no frustum culling — fixes disappearing faces on the male avatar. */
export function normalizeAvatarMaterials(scene: THREE.Object3D): void {
  scene.traverse((child) => {
    const mesh = child as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    mesh.frustumCulled = false;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      if (m) (m as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    });
  });
}

function applyPartTexture(scene: THREE.Object3D, partName: string, texture: THREE.Texture): number {
  let applied = 0;
  scene.traverse((child) => {
    const mesh = child as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      const mat = m as THREE.MeshStandardMaterial;
      if (!mat || mat.name !== partName) return;
      mat.map = texture;
      mat.side = THREE.DoubleSide;
      mat.needsUpdate = true;
      applied += 1;
    });
  });
  return applied;
}

/** PBR diffuse is colour x map, so a black colour renders black hair. */
function forceHairBlack(scene: THREE.Object3D): void {
  scene.traverse((child) => {
    const mesh = child as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      const mat = m as THREE.MeshStandardMaterial;
      if (mat?.name === 'Hair') {
        mat.color = new THREE.Color(0x000000);
        mat.needsUpdate = true;
      }
    });
  });
}

const cache = new Map<string, Promise<THREE.Texture>>();

function loadTexture(url: string, loader: THREE.TextureLoader): Promise<THREE.Texture> {
  const hit = cache.get(url);
  if (hit) return hit;
  const p = new Promise<THREE.Texture>((resolve, reject) => {
    loader.load(url, (t) => resolve(configureTexture(t)), undefined, reject);
  });
  cache.set(url, p);
  return p;
}

/**
 * Clone every material before texturing so two viewports (front + side) don't
 * fight over one shared material instance from the GLTF cache.
 */
export function cloneMaterials(scene: THREE.Object3D): void {
  scene.traverse((child) => {
    const mesh = child as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => m.clone());
    } else if (mesh.material) {
      mesh.material = mesh.material.clone();
    }
  });
}

export async function applyAvatarTextures(
  scene: THREE.Object3D,
  textureMap: Record<string, string> = DEFAULT_TEXTURES
): Promise<{ applied: Record<string, number>; missingParts: string[] }> {
  cloneMaterials(scene);
  normalizeAvatarMaterials(scene);

  const loader = new THREE.TextureLoader();
  const entries = Object.entries(textureMap);
  const results = await Promise.allSettled(
    entries.map(([part, url]) => loadTexture(url, loader).then((t) => [part, t] as const))
  );

  const applied: Record<string, number> = {};
  const missingParts: string[] = [];

  results.forEach((r, i) => {
    const part = entries[i][0];
    if (r.status !== 'fulfilled') {
      console.warn(`[avatarTextures] Failed to load ${part}:`, r.reason);
      return;
    }
    const count = applyPartTexture(scene, part, r.value[1]);
    applied[part] = count;
    if (count === 0) missingParts.push(part);
  });

  if (missingParts.length) {
    console.warn(
      `[avatarTextures] No material match for: ${missingParts.join(', ')}. ` +
        `GLB must expose materials named ${PART_NAMES.join(' / ')}.`
    );
  }

  forceHairBlack(scene);
  return { applied, missingParts };
}

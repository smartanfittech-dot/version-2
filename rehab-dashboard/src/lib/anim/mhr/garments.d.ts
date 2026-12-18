/**
 * Types for garments.js - the mobile app's garment fit and surface wrap,
 * copied verbatim. Only the parts the replay uses are typed.
 */

type Vec = Float32Array;
type Index = ArrayLike<number>;

/** A decoded garment asset: `<tag>_verts`, `<tag>_faces`, `<tag>_bind_idx`, `<tag>_bind_w`, `v_template`, `hidden`. */
export type GarmentAsset = Record<string, ArrayLike<number> & { length: number }> & { v_template?: Float32Array };

/** Where each garment vertex rides on the body: a triangle, a point in it, and an offset in its frame. */
export interface WrapBinding {
  tri: Int32Array;
  bary: Float32Array;
  off: Float32Array;
  support: Float32Array;
  count: number;
}

declare const Garments: {
  K: number;
  /** Move the garment onto a body at rest, by the binding's displacement field. */
  fit(g: GarmentAsset, tag: string, vShaped: Vec): Float32Array;
  /** Per-vertex normals for an indexed mesh. */
  meshNormals(verts: Vec, faces: Index): Float32Array;
  /** Body vertex -> the triangles touching it. */
  vertexTriangles(faces: Index, n: number): { start: Int32Array; tri: Int32Array };
  /** Bind each fitted garment vertex to the body surface. */
  wrapBind(
    g: GarmentAsset,
    tag: string,
    fitted: Vec,
    body: Vec,
    normals: Vec,
    vertTris: { start: Int32Array; tri: Int32Array },
    faces: Index
  ): WrapBinding;
  /** Area-weighted body normals. */
  bodyNormals(vShaped: Vec, faces: Index): Float32Array;
  /** How each garment vertex sat on the template it was sculpted over (cached on `g`). */
  baseline(g: GarmentAsset, tag: string, vTemplate: Vec, templateNormals: Vec): Float32Array;
  /** Push the fitted garment back outside the body; returns how many vertices were behind. */
  pushOut(
    g: GarmentAsset,
    tag: string,
    fitted: Float32Array,
    vShaped: Vec,
    normals: Vec,
    clearance: number,
    rounds: number,
    sculpted?: Float32Array
  ): { penetrating: number; worst: number };
  /** The body's triangles with the skin under the clothes dropped (cached on `g`). */
  hiddenBody(
    g: GarmentAsset,
    asset: { faces: Index },
    tags: string[],
    threshold: number,
    rings: number
  ): { index: Uint16Array | Uint32Array; dropped: number; total: number };
  /** Rebuild the garment on a posed body; writes into `out`. `lift` is metres along the normal. */
  wrapApply(binding: WrapBinding, verts: Vec, normals: Vec, faces: Index, lift: number, out: Float32Array): Float32Array;
};

export default Garments;

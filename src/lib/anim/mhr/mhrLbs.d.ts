/**
 * Types for mhrLbs.js — the MHR forward pass, copied verbatim from the mobile
 * viewer (validated against Meta's TorchScript model at 0.46 mm). Kept as
 * plain JS so it stays diffable against its source.
 */

export type BlobArray = (Float32Array | Int32Array | Uint8Array | Int8Array | Uint16Array) & {
  shape: number[];
};

export type Blob = Record<string, BlobArray>;

/** Decode the shared envelope: u32 header length, JSON header, packed arrays. */
export function decodeBlob(buf: ArrayBuffer): Blob;

export class MhrSolver {
  constructor(asset: Blob);
  readonly nJoints: number;
  readonly nVerts: number;
  readonly nShape: number;
  /** Global [tx,ty,tz, qx,qy,qz,qw, scale] per joint, centimetres, Y/Z negated. */
  readonly skel: Float64Array;
  /** Vertices in metres in the clip's frame. The buffer is reused per call. */
  frame(shape: Float32Array, pose: Float32Array, correctives?: boolean): Float32Array;
}

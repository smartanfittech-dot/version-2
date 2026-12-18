// MHR forward pass in JavaScript.
//
// A direct port of reference/mhr_forward_reference.py, which was itself
// validated against Meta's TorchScript model at 0.46 mm max. Read the Python
// first — it carries the commentary; this file carries the arithmetic.
//
// Works in the browser and in node. No dependencies.

const DTYPES = {
  float32: Float32Array, int32: Int32Array,
  uint8: Uint8Array, int8: Int8Array, uint16: Uint16Array,
};

/** Decode the shared envelope: u32 header length, JSON header, packed arrays. */
export function decodeBlob(buf) {
  const headerLen = new DataView(buf).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, headerLen)));
  const dataStart = 4 + headerLen;
  const out = {};
  for (const [name, meta] of Object.entries(header)) {
    if (typeof meta !== 'object' || meta === null || !meta.dtype) continue;
    const Ctor = DTYPES[meta.dtype];
    if (!Ctor) throw new Error(`unsupported dtype ${meta.dtype} for ${name}`);
    const n = meta.shape.reduce((a, b) => a * b, 1);
    out[name] = new Ctor(buf.slice(dataStart + meta.offset,
                                   dataStart + meta.offset + n * Ctor.BYTES_PER_ELEMENT));
    out[name].shape = meta.shape;
  }
  return out;
}

// ── quaternion helpers, XYZW (scalar LAST) ─────────────────────────────────

function qmul(a, ai, b, bi, out, oi) {
  const ax = a[ai], ay = a[ai + 1], az = a[ai + 2], aw = a[ai + 3];
  const bx = b[bi], by = b[bi + 1], bz = b[bi + 2], bw = b[bi + 3];
  out[oi]     = aw * bx + ax * bw + ay * bz - az * by;
  out[oi + 1] = aw * by - ax * bz + ay * bw + az * bx;
  out[oi + 2] = aw * bz + ax * by - ay * bx + az * bw;
  out[oi + 3] = aw * bw - ax * bx - ay * by - az * bz;
}

/** Rotate a 3-vector by a quaternion. v' = v + 2w(q×v) + 2(q×(q×v)). */
function qrot(q, qi, vx, vy, vz, out, oi) {
  const x = q[qi], y = q[qi + 1], z = q[qi + 2], w = q[qi + 3];
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  out[oi]     = vx + w * tx + (y * tz - z * ty);
  out[oi + 1] = vy + w * ty + (z * tx - x * tz);
  out[oi + 2] = vz + w * tz + (x * ty - y * tx);
}

/**
 * Extrinsic XYZ Euler -> quaternion (XYZW).
 *
 * Extrinsic means the axes are fixed, applied X then Y then Z, so the composed
 * rotation is Rz·Ry·Rx and the quaternion is qz⊗qy⊗qx. Getting this backwards
 * gives a plausible body that is ~37 mm out.
 */
function eulerXYZToQuat(rx, ry, rz, out, oi) {
  const cx = Math.cos(rx / 2), sx = Math.sin(rx / 2);
  const cy = Math.cos(ry / 2), sy = Math.sin(ry / 2);
  const cz = Math.cos(rz / 2), sz = Math.sin(rz / 2);
  // qz ⊗ qy first
  const zy = [-sy * sz, cz * sy, cy * sz, cy * cz];
  // then ⊗ qx
  const bx = sx, bw = cx;
  out[oi]     = zy[3] * bx + zy[0] * bw;
  out[oi + 1] = zy[1] * bw + zy[2] * bx;
  out[oi + 2] = zy[2] * bw - zy[1] * bx;
  out[oi + 3] = zy[3] * bw - zy[0] * bx;
}

// ── the solver ─────────────────────────────────────────────────────────────

export class MhrSolver {
  /** @param {object} a decoded asset arrays, straight from decodeBlob. */
  constructor(a) {
    this.a = a;
    this.nJoints = a.joint_parents.length;
    this.nVerts = a.base_shape.shape[0];
    this.nShape = a.shape_vectors.shape[0];
    this.skel = new Float64Array(this.nJoints * 8);
    this.xf = new Float64Array(this.nJoints * 8);
    this.rest = new Float64Array(this.nVerts * 3);
    this.out = new Float32Array(this.nVerts * 3);
    this.jp = new Float64Array(this.nJoints * 7);
    this.feat = new Float64Array((this.nJoints - 2) * 6);
    this.hidden = new Float64Array(a.corr_l0_shape[0]);
  }

  /** model_parameters (204) -> joint parameters (127 x 7), zero-padded to 249. */
  _jointParams(pose) {
    const P = this.a.parameter_transform, cols = P.shape[1], rows = P.shape[0];
    const jp = this.jp;
    for (let d = 0; d < rows; d++) {
      let s = 0;
      const base = d * cols;
      for (let n = 0; n < pose.length; n++) s += P[base + n] * pose[n];
      jp[d] = s;                       // trailing 45 inputs are zero, so skipped
    }
    return jp;
  }

  /** 6D rotation features for joints 2..126, diagonal decremented. */
  _poseFeatures() {
    const jp = this.jp, f = this.feat;
    for (let j = 2, k = 0; j < this.nJoints; j++, k += 6) {
      const rx = jp[j * 7 + 3], ry = jp[j * 7 + 4], rz = jp[j * 7 + 5];
      const cx = Math.cos(rx), sx = Math.sin(rx);
      const cy = Math.cos(ry), sy = Math.sin(ry);
      const cz = Math.cos(rz), sz = Math.sin(rz);
      f[k]     = cy * cz - 1;                     // m00 - 1
      f[k + 1] = cy * sz;
      f[k + 2] = -sy;
      f[k + 3] = -cx * sz + sx * sy * cz;
      f[k + 4] = cx * cz + sx * sy * sz - 1;      // m11 - 1
      f[k + 5] = sx * cy;
    }
    return f;
  }

  /** y = M @ x for a CSR matrix held as {data, indices, indptr}. */
  _csrMatvec(data, indices, indptr, x, y) {
    for (let r = 0; r < y.length; r++) {
      let s = 0;
      for (let p = indptr[r]; p < indptr[r + 1]; p++) s += data[p] * x[indices[p]];
      y[r] = s;
    }
    return y;
  }

  /** Rest pose from the identity coefficients, plus correctives. */
  _restPose(shape, correctives) {
    const a = this.a, V3 = this.nVerts * 3, rest = this.rest;
    for (let i = 0; i < V3; i++) rest[i] = a.base_shape[i];
    for (let n = 0; n < this.nShape; n++) {
      const c = shape[n];
      if (c === 0) continue;
      const off = n * V3;
      for (let i = 0; i < V3; i++) rest[i] += a.shape_vectors[off + i] * c;
    }
    if (correctives) {
      this._csrMatvec(a.corr_l0_data, a.corr_l0_indices, a.corr_l0_indptr,
                      this._poseFeatures(), this.hidden);
      for (let i = 0; i < this.hidden.length; i++) {
        if (this.hidden[i] < 0) this.hidden[i] = 0;       // ReLU
      }
      const l2 = a.corr_l2_data, li = a.corr_l2_indices, lp = a.corr_l2_indptr;
      for (let r = 0; r < V3; r++) {
        let s = 0;
        for (let p = lp[r]; p < lp[r + 1]; p++) s += l2[p] * this.hidden[li[p]];
        rest[r] += s;
      }
    }
    return rest;
  }

  /** Joint parameters -> global [tx,ty,tz, qx,qy,qz,qw, scale] per joint. */
  _skeleton() {
    const a = this.a, jp = this.jp, S = this.skel, NJ = this.nJoints;
    const lq = new Float64Array(4), gq = new Float64Array(4), tmp = new Float64Array(3);
    for (let j = 0; j < NJ; j++) {
      const p = j * 7, o = j * 8;
      const ltx = a.joint_translation_offsets[j * 3]     + jp[p];
      const lty = a.joint_translation_offsets[j * 3 + 1] + jp[p + 1];
      const ltz = a.joint_translation_offsets[j * 3 + 2] + jp[p + 2];
      eulerXYZToQuat(jp[p + 3], jp[p + 4], jp[p + 5], gq, 0);
      qmul(a.joint_prerotations, j * 4, gq, 0, lq, 0);    // prerotation ⊗ euler
      const ls = Math.pow(2, jp[p + 6]);
      const par = a.joint_parents[j];
      if (par < 0) {
        S[o] = ltx; S[o + 1] = lty; S[o + 2] = ltz;
        S[o + 3] = lq[0]; S[o + 4] = lq[1]; S[o + 5] = lq[2]; S[o + 6] = lq[3];
        S[o + 7] = ls;
      } else {
        const q = par * 8;
        qrot(S, q + 3, ltx, lty, ltz, tmp, 0);
        const sp = S[q + 7];
        S[o]     = S[q]     + sp * tmp[0];
        S[o + 1] = S[q + 1] + sp * tmp[1];
        S[o + 2] = S[q + 2] + sp * tmp[2];
        qmul(S, q + 3, lq, 0, S, o + 3);
        S[o + 7] = sp * ls;
      }
    }
    return S;
  }

  /**
   * One frame: parameters in, vertices out, in metres and the clip's frame.
   *
   * @param {Float32Array} shape mhr_shape for this frame (45)
   * @param {Float32Array} pose  mhr_pose  for this frame (204)
   * @param {boolean} correctives leave true; false costs ~3.2 mm mean
   */
  frame(shape, pose, correctives = true) {
    const a = this.a;
    this._jointParams(pose);
    const rest = this._restPose(shape, correctives);
    const S = this._skeleton(), X = this.xf, NJ = this.nJoints;
    const t = new Float64Array(3);
    for (let j = 0; j < NJ; j++) {                        // skel ∘ inverseBind
      const s = j * 8, b = j * 8;
      qrot(S, s + 3, a.inverse_bind_pose[b], a.inverse_bind_pose[b + 1],
           a.inverse_bind_pose[b + 2], t, 0);
      X[s]     = S[s]     + S[s + 7] * t[0];
      X[s + 1] = S[s + 1] + S[s + 7] * t[1];
      X[s + 2] = S[s + 2] + S[s + 7] * t[2];
      qmul(S, s + 3, a.inverse_bind_pose, b + 3, X, s + 3);
      X[s + 7] = S[s + 7] * a.inverse_bind_pose[b + 7];
    }
    const out = this.out;
    out.fill(0);
    const vi = a.vert_indices, si = a.skin_indices, sw = a.skin_weights;
    const p = new Float64Array(3);
    for (let k = 0; k < vi.length; k++) {
      const v = vi[k] * 3, j = si[k] * 8, w = sw[k];
      qrot(X, j + 3, rest[v], rest[v + 1], rest[v + 2], p, 0);
      const s = X[j + 7];
      out[v]     += w * (X[j]     + s * p[0]);
      out[v + 1] += w * (X[j + 1] + s * p[1]);
      out[v + 2] += w * (X[j + 2] + s * p[2]);
    }
    // MHR is centimetres with Y and Z negated relative to the clip's frame.
    for (let i = 0; i < out.length; i += 3) {
      out[i] /= 100; out[i + 1] /= -100; out[i + 2] /= -100;
    }
    return out;
  }
}

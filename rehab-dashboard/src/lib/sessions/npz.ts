/**
 * A numpy `.npz` archive, decoded into plain arrays.
 *
 * An `.npz` is a zip of `.npy` files, one per array (np.savez stores them,
 * np.savez_compressed deflates them). This reads both, and the dtypes the
 * pipeline's display.npz uses: bools, signed and unsigned integers, floats and
 * fixed-width unicode strings. Every array comes back flat, in C order -
 * callers know their own shapes, as the pipeline's contract describes them.
 *
 * No dependency: Node's zlib inflates, and the zip's central directory is read
 * by hand (it is a dozen fixed offsets).
 */

import { inflateRawSync } from 'node:zlib';

export type NpyArray = number[] | boolean[] | string[];

/** A 0-d array (a scalar) comes back as its one value. */
export type NpzValue = NpyArray | number | boolean | string;

/** The entries of a zip, by name: [compression method, compressed bytes]. */
function zipEntries(buf: Buffer): Map<string, Buffer> {
  // The end-of-central-directory record is the last 22 bytes, unless the
  // archive has a comment; scan back for its signature.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('npz: not a zip archive');

  const count = buf.readUInt16LE(eocd + 10);
  let at = buf.readUInt32LE(eocd + 16);
  const out = new Map<string, Buffer>();

  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error('npz: bad central directory');
    const method = buf.readUInt16LE(at + 10);
    const size = buf.readUInt32LE(at + 20);
    const nameLen = buf.readUInt16LE(at + 28);
    const extraLen = buf.readUInt16LE(at + 30);
    const commentLen = buf.readUInt16LE(at + 32);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + nameLen);

    // The data starts after the local header, whose name and extra field
    // lengths may differ from the central directory's.
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + size);
    if (method === 0) out.set(name, raw);
    else if (method === 8) out.set(name, inflateRawSync(raw));
    else throw new Error(`npz: ${name} uses zip method ${method}, which is not supported`);

    at += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

/** One `.npy` file: its header says the dtype and shape, the rest is data. */
function parseNpy(buf: Buffer, name: string): NpzValue {
  if (buf.toString('latin1', 1, 6) !== 'NUMPY') throw new Error(`npz: ${name} is not an .npy file`);
  const major = buf[6];
  const headerLen = major === 1 ? buf.readUInt16LE(8) : buf.readUInt32LE(8);
  const headerStart = major === 1 ? 10 : 12;
  const header = buf.toString('latin1', headerStart, headerStart + headerLen);

  const descr = /'descr':\s*'([^']+)'/.exec(header)?.[1];
  const fortran = /'fortran_order':\s*True/.test(header);
  const shapeText = /'shape':\s*\(([^)]*)\)/.exec(header)?.[1] ?? '';
  if (!descr) throw new Error(`npz: ${name} has no dtype`);
  if (fortran) throw new Error(`npz: ${name} is Fortran-ordered, which is not supported`);

  const shape = shapeText
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map(Number);
  const count = shape.reduce((a, b) => a * b, 1);
  const data = buf.subarray(headerStart + headerLen);

  const order = descr[0];
  const kind = descr[1];
  const width = Number(descr.slice(2));
  if (order === '>') throw new Error(`npz: ${name} is big-endian, which is not supported`);

  let values: NpyArray;
  if (kind === 'b') {
    values = Array.from({ length: count }, (_, i) => data[i] !== 0);
  } else if (kind === 'U') {
    // Fixed-width UTF-32LE, padded with NULs.
    values = Array.from({ length: count }, (_, i) => {
      let s = '';
      for (let c = 0; c < width; c++) {
        const code = data.readUInt32LE((i * width + c) * 4);
        if (code === 0) break;
        s += String.fromCodePoint(code);
      }
      return s;
    });
  } else if (kind === 'i' || kind === 'u' || kind === 'f') {
    const read = reader(kind, width, name);
    values = Array.from({ length: count }, (_, i) => read(data, i * width));
  } else {
    throw new Error(`npz: ${name} has dtype ${descr}, which is not supported`);
  }

  return shape.length === 0 ? values[0] : values;
}

function reader(kind: string, width: number, name: string): (b: Buffer, at: number) => number {
  if (kind === 'f' && width === 4) return (b, at) => b.readFloatLE(at);
  if (kind === 'f' && width === 8) return (b, at) => b.readDoubleLE(at);
  if (kind === 'i' && width === 1) return (b, at) => b.readInt8(at);
  if (kind === 'i' && width === 2) return (b, at) => b.readInt16LE(at);
  if (kind === 'i' && width === 4) return (b, at) => b.readInt32LE(at);
  if (kind === 'i' && width === 8) return (b, at) => Number(b.readBigInt64LE(at));
  if (kind === 'u' && width === 1) return (b, at) => b.readUInt8(at);
  if (kind === 'u' && width === 2) return (b, at) => b.readUInt16LE(at);
  if (kind === 'u' && width === 4) return (b, at) => b.readUInt32LE(at);
  if (kind === 'u' && width === 8) return (b, at) => Number(b.readBigUInt64LE(at));
  throw new Error(`npz: ${name} has a ${kind}${width} dtype, which is not supported`);
}

/** Every array in the archive, by name without its `.npy`. */
export function readNpz(buf: Buffer): Record<string, NpzValue> {
  const out: Record<string, NpzValue> = {};
  for (const [file, bytes] of zipEntries(buf)) {
    if (!file.endsWith('.npy')) continue;
    out[file.slice(0, -4)] = parseNpy(bytes, file);
  }
  return out;
}

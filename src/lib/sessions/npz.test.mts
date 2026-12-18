// Requires Node >= 22.18 (native TypeScript stripping and --test globs).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { readNpz } from './npz.ts';
import { buildDisplay, cardGauge, cardValueText } from './display.ts';

/* ---------- building .npz files the way numpy writes them ---------- */

function npy(descr: string, shape: number[], data: Buffer): Buffer {
  const dims = shape.length === 1 ? `${shape[0]},` : shape.join(', ');
  let header = `{'descr': '${descr}', 'fortran_order': False, 'shape': (${dims}), }`;
  // numpy pads the header with spaces so the data starts 64-byte aligned.
  const pad = 64 - ((10 + header.length + 1) % 64);
  header += ' '.repeat(pad % 64) + '\n';
  const head = Buffer.alloc(10);
  head.write('\x93NUMPY', 0, 'latin1');
  head[6] = 1;
  head[7] = 0;
  head.writeUInt16LE(header.length, 8);
  return Buffer.concat([head, Buffer.from(header, 'latin1'), data]);
}

const ints = (v: number[]) => {
  const b = Buffer.alloc(v.length * 8);
  v.forEach((x, i) => b.writeBigInt64LE(BigInt(x), i * 8));
  return npy('<i8', [v.length], b);
};
const int = (x: number) => {
  const b = Buffer.alloc(8);
  b.writeBigInt64LE(BigInt(x));
  return npy('<i8', [], b);
};
const floats = (v: number[]) => {
  const b = Buffer.alloc(v.length * 4);
  v.forEach((x, i) => b.writeFloatLE(x, i * 4));
  return npy('<f4', [v.length], b);
};
const bools = (v: boolean[]) => npy('|b1', [v.length], Buffer.from(v.map((x) => (x ? 1 : 0))));
const strs = (v: string[]) => {
  const width = Math.max(1, ...v.map((s) => s.length));
  const b = Buffer.alloc(v.length * width * 4);
  v.forEach((s, i) => [...s].forEach((ch, c) => b.writeUInt32LE(ch.codePointAt(0)!, (i * width + c) * 4)));
  return npy(`<U${width}`, [v.length], b);
};

/** A zip with each entry stored, or deflated as np.savez_compressed does. */
function zip(files: Record<string, Buffer>, deflate = false): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, raw] of Object.entries(files)) {
    const data = deflate ? deflateRawSync(raw) : raw;
    const n = Buffer.from(`${name}.npy`);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(n.length, 26);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(deflate ? 8 : 0, 10);
    dir.writeUInt32LE(data.length, 20);
    dir.writeUInt32LE(raw.length, 24);
    dir.writeUInt16LE(n.length, 28);
    dir.writeUInt32LE(offset, 42);
    locals.push(local, n, data);
    central.push(dir, n);
    offset += 30 + n.length + data.length;
  }
  const dirBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(dirBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dirBuf, end]);
}

/* ---------- tests ---------- */

for (const deflate of [false, true]) {
  test(`readNpz decodes every dtype display.npz uses (${deflate ? 'deflated' : 'stored'})`, () => {
    const out = readNpz(
      zip(
        {
          version: int(2),
          knee: ints([167, -3, 161]),
          fps: floats([10.5]),
          knee_valid: bools([true, false, true]),
          card_label: strs(['Most bent knee angle', 'Rep tempo']),
        },
        deflate
      )
    );
    assert.equal(out.version, 2);
    assert.deepEqual(out.knee, [167, -3, 161]);
    assert.deepEqual(out.fps, [10.5]);
    assert.deepEqual(out.knee_valid, [true, false, true]);
    assert.deepEqual(out.card_label, ['Most bent knee angle', 'Rep tempo']);
  });
}

test('a version 1 file becomes still cards that draw their angle at the frame they were read on', () => {
  const rows = 4;
  const display = buildDisplay(
    readNpz(
      zip({
        version: int(1),
        fps: floats([10]),
        frame_idxs: ints([0, 2, 4, 6]),
        side: ints([1, 1, -1, 1]),
        knee: ints([170, 165, 160, 168]),
        knee_valid: bools([true, true, true, true]),
        heel: ints([1, 2, 3, 2]),
        heel_valid: bools([true, true, true, true]),
        card_label: strs(['Most bent knee angle', 'Highest heel raise']),
        card_series: strs(['knee', 'heel']),
        card_value: ints([165, 3]),
        card_frame: ints([1, 2]),
      })
    )
  );

  assert.equal(display.version, 1);
  assert.equal(display.rows, rows);
  const [knee, heel] = display.cards;
  assert.equal(cardValueText(knee), '165');
  assert.equal(knee.frame, 1);
  assert.equal(knee.loop, false);

  const kneeOnFigure = cardGauge(display, knee, rows);
  assert.deepEqual(kneeOnFigure?.frames[1], {
    joint: 'kneeR',
    arc: true,
    caption: 'knee',
    value: '165',
    unit: '°',
    sub: '',
  });
  // A row whose leg the file does not know draws nothing.
  assert.equal(kneeOnFigure?.frames[2], null);

  // The heel's height is printed at the ankle, with no wedge.
  const heelAt = cardGauge(display, heel, rows)?.frames[3];
  assert.equal(heelAt?.joint, 'ankleR');
  assert.equal(heelAt?.arc, false);
  assert.equal(heelAt?.value, '2');
  assert.equal(heelAt?.unit, 'cm');
});

test("a version 2 card's gap is drawn exactly as long as the number it prints", () => {
  // One row, one card ("Furthest off the line" 7.8cm) with one dashed gap
  // from the heel's panel joint to a point 7.8cm along the panel's z axis.
  const display = buildDisplay(
    readNpz(
      zip({
        version: int(2),
        fps: floats([10]),
        frame_idxs: ints([0]),
        side: ints([1]),
        figure_card: int(0),
        offline: ints([78]),
        offline_valid: bools([true]),
        offline_dp: int(1),
        card_label: strs(['Furthest off the line']),
        card_unit: strs(['cm']),
        card_note: strs(['']),
        card_overlay: strs(['offline']),
        card_series: strs(['offline']),
        card_live: strs(['']),
        card_panel: strs(['heel']),
        card_mode: ints([0]),
        card_value: ints([78]),
        card_dp: ints([1]),
        card_has_value: bools([true]),
        card_frame: ints([0]),
        card_start: ints([0]),
        card_end: ints([0]),
        card_play_start: ints([0]),
        card_play_end: ints([0]),
        card_joints: ints([-1, -1, -1, -1, -1, -1]),
        card_geo: ints([0, 1]),
        geo_points: ints([0, 1]),
        geo_kind: ints([2]),
        geo_style: ints([0]),
        geo_value: ints([0]),
        geo_frame: ints([-1]),
        pt_x: floats([0]),
        pt_y: floats([0]),
        pt_z: floats([7.8]),
        pt_rel: ints([0]),
        pt_track: ints([-1]),
        // No moving points: an empty string array.
        ptrack_name: npy('<U1', [0], Buffer.alloc(0)),
        panel_name: strs(['heel']),
        panel_joint: ints([8]),
        panel_axes: floats([1, 0, 0, 0, 1, 0, 0, 0, 1]),
        panel_xyz: floats([0, 0, 0]),
      })
    )
  );

  const [card] = display.cards;
  assert.equal(cardValueText(card), '7.8');
  const [gap] = cardGauge(display, card, 1)!.lines;
  assert.equal(gap.dashed, true);

  // The heel's joint at (1, 1, 1); the gap must run 7.8cm from it.
  const pts = gap.points(0, { live: () => [1, 1, 1], stored: () => null })!;
  assert.deepEqual(pts[0], [1, 1, 1]);
  const length = Math.hypot(pts[1][0] - 1, pts[1][1] - 1, pts[1][2] - 1);
  assert.ok(Math.abs(length - 0.078) < 1e-6, `gap is ${length}m`);
});

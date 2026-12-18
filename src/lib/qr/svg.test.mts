import { test } from 'node:test';
import assert from 'node:assert/strict';
import qrcode from 'qrcode-generator';
import { qrSvg } from './svg.ts';

test('renders a scalable self-contained svg', () => {
  const svg = qrSvg('https://example.com/join/SMA-REHAB-001');

  assert.match(svg, /^<svg /);
  assert.match(svg, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /viewBox="0 0 \d+ \d+"/);
  assert.ok(!/^<svg[^>]*\s(width|height)=/.test(svg), 'svg tag must not pin a width or height');
  assert.match(svg, /<path d="M/);
});

test('different payloads produce different codes', () => {
  assert.notEqual(qrSvg('SMA-REHAB-001'), qrSvg('SMA-REHAB-002'));
});

test('encodes a long url without throwing', () => {
  const long = `https://rehab.example.com/join/${'SMA-REHAB-999'.repeat(8)}`;
  assert.match(qrSvg(long), /^<svg /);
});

test('places modules at their own coordinates inside a 4-module quiet zone', () => {
  const text = 'https://example.com/join/SMA-REHAB-001';
  const svg = qrSvg(text);

  // Rebuilt here rather than read from the implementation, so this test
  // fails if qrSvg starts disagreeing with the library.
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const modules = qr.getModuleCount();

  assert.ok(
    svg.includes(`viewBox="0 0 ${modules + 8} ${modules + 8}"`),
    'viewBox must be the module count plus a 4-module quiet zone on each side'
  );

  // A QR matrix is not symmetric, so a transposed render would put this
  // module at the mirrored coordinate instead of its own.
  let asymmetric: [number, number] | null = null;
  for (let row = 0; row < modules && !asymmetric; row += 1) {
    for (let col = 0; col < modules; col += 1) {
      if (qr.isDark(row, col) && !qr.isDark(col, row)) {
        asymmetric = [row, col];
        break;
      }
    }
  }
  assert.ok(asymmetric, 'expected at least one asymmetric module');

  const [row, col] = asymmetric;
  assert.ok(
    svg.includes(`M${col + 4} ${row + 4}h1v1h-1z`),
    'dark module missing from its own position'
  );
  assert.ok(
    !svg.includes(`M${row + 4} ${col + 4}h1v1h-1z`),
    'matrix appears transposed'
  );
});

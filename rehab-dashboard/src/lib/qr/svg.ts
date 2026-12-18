/**
 * QR rendering.
 *
 * `qrcode-generator` gives a module matrix; the SVG is built here to control
 * the fill colours and `shape-rendering="crispEdges"`, and to keep the output
 * a single predictable string the PNG download can rasterise.
 */

import qrcode from 'qrcode-generator';

/** The quiet zone the QR spec requires around the symbol, in modules. */
const MARGIN = 4;

export function qrSvg(text: string, errorCorrection: 'L' | 'M' | 'Q' | 'H' = 'M'): string {
  // 0 = pick the smallest version that fits. 'M' recovers ~15%, which
  // survives a phone camera at an angle without inflating the module count.
  // A caller drawing a logo over the QR (see AppDownloadQr) passes 'H'
  // (~30%) instead, for extra headroom against the disrupted modules.
  const qr = qrcode(0, errorCorrection);
  qr.addData(text);
  qr.make();

  const modules = qr.getModuleCount();
  const size = modules + MARGIN * 2;

  let path = '';
  for (let row = 0; row < modules; row += 1) {
    for (let col = 0; col < modules; col += 1) {
      if (qr.isDark(row, col)) path += `M${col + MARGIN} ${row + MARGIN}h1v1h-1z`;
    }
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" ` +
    `shape-rendering="crispEdges" role="img" aria-label="QR code">` +
    `<rect width="${size}" height="${size}" fill="#ffffff"/>` +
    `<path d="${path}" fill="#0e1f1a"/>` +
    `</svg>`
  );
}

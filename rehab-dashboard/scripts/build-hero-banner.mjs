/**
 * Build the dashboard hero banners.
 *
 *   npm run build:hero
 *
 * Composites artwork onto the brand gradient and fades its left edge into it,
 * so the banner reads as one image rather than a picture pasted on a colour.
 * Output is 2x the display size for dense screens.
 *
 * Three ways the artwork can meet the band:
 *
 *   photo    take a slice of a full photograph and cover the band with it.
 *            `sourceLeft` drops the part of the source that carries its own
 *            headline, leaving room for the dashboard's text.
 *   contain  fit a whole cut-out inside the band and align it right - for
 *            landscape figures, where cropping would lose the subject.
 *   cover    scale a tall cut-out past the band height and take a slice.
 */

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const W = 2400;
const H = 440;
const OUT = 'public/images';

/** Default left edge of the photo; overridden per banner where it helps. */
const DEFAULT_PHOTO_LEFT = 0.46;

const gradient = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="0.6">
      <stop offset="0%" stop-color="#0e4033"/>
      <stop offset="50%" stop-color="#176147"/>
      <stop offset="100%" stop-color="#23805a"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
</svg>`;

/** Transparent on the left, solid on the right: the artwork's fade-in. */
const fadeFor = (photoW) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${photoW}" height="${H}">
  <defs>
    <linearGradient id="f" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#000" stop-opacity="0"/>
      <stop offset="34%" stop-color="#000" stop-opacity="1"/>
      <stop offset="100%" stop-color="#000" stop-opacity="1"/>
    </linearGradient>
  </defs>
  <rect width="${photoW}" height="${H}" fill="url(#f)"/>
</svg>`;

/** Green wash, so the artwork sits in the same colour world as the band. */
const tint = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="t" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#0e4033" stop-opacity="0.45"/>
      <stop offset="45%" stop-color="#0e4033" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#0e4033" stop-opacity="0.04"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#t)"/>
</svg>`;

const sheen = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <radialGradient id="s" cx="0.55" cy="0" r="0.85">
      <stop offset="0%" stop-color="#6ee7ad" stop-opacity="0.10"/>
      <stop offset="100%" stop-color="#6ee7ad" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#s)"/>
</svg>`;

async function build(
  sourceFile,
  outName,
  {
    focusY = 0.34,
    scale = 1.35,
    mode = 'cover',
    inset = 0,
    photoLeft = DEFAULT_PHOTO_LEFT,
    sourceLeft = 0,
    // Vertical window of the source to keep, as fractions of its height. The
    // band is far wider than it is tall, so only a slice survives; picking it
    // explicitly beats anchoring to an edge and hoping.
    sourceTop = 0,
    sourceBand = 1,
    gravity = 'centre',
    lift = true,
  } = {}
) {
  const PHOTO_LEFT = Math.round(W * photoLeft);
  const PHOTO_W = W - PHOTO_LEFT;
  const fade = fadeFor(PHOTO_W);

  let slice;

  if (mode === 'photo') {
    const src = await sharp(sourceFile).metadata();
    const srcW = src.width ?? 0;
    const srcH = src.height ?? 0;

    const left = Math.round(srcW * sourceLeft);
    const top = Math.round(srcH * sourceTop);
    const height = Math.min(srcH - top, Math.round(srcH * sourceBand));

    slice = await sharp(sourceFile)
      .extract({ left, top, width: srcW - left, height })
      .resize({ width: PHOTO_W, height: H, fit: 'cover', position: gravity })
      .toBuffer();
  } else {
    // Cut-outs carry a transparent margin; trim it so the figure fills the
    // band predictably.
    const trimmed = await sharp(sourceFile).trim().toBuffer();

    if (mode === 'contain') {
      const figure = await sharp(trimmed).resize({ height: H, fit: 'inside' }).toBuffer();
      const figureMeta = await sharp(figure).metadata();
      const left = Math.max(0, PHOTO_W - (figureMeta.width ?? 0) - inset);

      slice = await sharp({
        create: { width: PHOTO_W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
      })
        .composite([{ input: figure, left, top: 0 }])
        .png()
        .toBuffer();
    } else {
      const scaled = await sharp(trimmed)
        .resize({ height: Math.round(H * scale), fit: 'inside' })
        .toBuffer();
      const scaledMeta = await sharp(scaled).metadata();

      const top = Math.max(0, Math.round((scaledMeta.height ?? 0) * focusY));
      const cropH = Math.min(H, (scaledMeta.height ?? 0) - top);

      slice = await sharp(scaled)
        .extract({ left: 0, top, width: scaledMeta.width ?? 1, height: cropH })
        .resize({ width: PHOTO_W, height: H, fit: 'cover', position: 'top' })
        .toBuffer();
    }
  }

  // Cut-outs shot flat against white read grey once the green sits over them.
  // A real photograph already has its own lighting, so leave it alone.
  const lifted = lift
    ? await sharp(slice).modulate({ brightness: 1.06, saturation: 1.14 }).toBuffer()
    : slice;

  const faded = await sharp(lifted)
    .composite([{ input: Buffer.from(fade), blend: 'dest-in' }])
    .png()
    .toBuffer();

  const out = path.join(OUT, outName);
  await sharp(Buffer.from(gradient))
    .composite([
      { input: faded, left: PHOTO_LEFT, top: 0 },
      { input: Buffer.from(tint), blend: 'over' },
      { input: Buffer.from(sheen), blend: 'over' },
    ])
    .webp({ quality: 88 })
    .toFile(out);

  console.log(
    `  ${outName.padEnd(26)} ${(fs.statSync(out).size / 1024).toFixed(0).padStart(4)}KB   from ${path.basename(sourceFile)}`
  );
}

// The supplied banner carries its own headline on the left; only the
// photograph on its right is used, so the dashboard's own text has room.
await build('public/images/branding/physio-banner.png', 'hero-physio.webp', {
  mode: 'photo',
  sourceLeft: 0.40,
  photoLeft: 0.46,
  // Chest down to the knee, as the reference crops it - the hands and the
  // joint carry the meaning, and dropping the head keeps the band calm behind
  // the text.
  // A taller slice of the source shows more of the room, so the subject sits
  // smaller in the band rather than filling it.
  sourceTop: 0.16,
  sourceBand: 0.84,
  lift: false,
});

await build('public/images/branding/docimagsigninnobg-original.png', 'hero-doctor.webp', {
  mode: 'contain',
  inset: 90,
});

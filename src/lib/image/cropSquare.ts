/**
 * Center-crop an image file to a square, client-side, before it is uploaded.
 *
 * Avoids needing a crop-UI library or a manual "pick the ratio" step: any
 * image a physio drops in - portrait, landscape, already square - becomes a
 * same-size square logo, the shape every badge/avatar slot on the page
 * actually draws. Falls back to the original file untouched if the browser
 * cannot decode it (e.g. a TIFF, which `<img>` does not support everywhere) -
 * a logo slightly off-ratio beats no logo at all.
 */

const OUTPUT_SIZE = 512;

export async function cropToSquare(file: File, size = OUTPUT_SIZE): Promise<File> {
  try {
    const bitmap = await loadImage(file);
    const side = Math.min(bitmap.width, bitmap.height);
    const sx = (bitmap.width - side) / 2;
    const sy = (bitmap.height - side) / 2;

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return file;

    const name = file.name.replace(/\.[^.]+$/, '') + '.png';
    return new File([blob], name, { type: 'image/png' });
  } catch {
    return file;
  }
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode that image.'));
    };
    img.src = url;
  });
}

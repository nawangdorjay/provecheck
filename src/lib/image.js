import sharp from 'sharp';

/**
 * Decode any image sharp understands (PNG, JPEG, WebP, GIF, AVIF, TIFF) into
 * 8-bit sRGB RGB pixels, flattened onto white so alpha never hides a blank image.
 */
export async function loadImage(file) {
  const { data, info } = await sharp(file, { failOn: 'error', animated: false })
    .flatten({ background: '#ffffff' })
    .toColorspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.channels !== 3) {
    throw new Error(`unsupported pixel layout (${info.channels} channels)`);
  }
  return { data, width: info.width, height: info.height };
}

export function boxToRect(box, width, height) {
  const x0 = Math.min(width - 1, Math.max(0, Math.round(box[0] * width)));
  const y0 = Math.min(height - 1, Math.max(0, Math.round(box[1] * height)));
  const x1 = Math.min(width, Math.max(x0 + 1, Math.round((box[0] + box[2]) * width)));
  const y1 = Math.min(height, Math.max(y0 + 1, Math.round((box[1] + box[3]) * height)));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * colors: number of distinct colors after 4-bit-per-channel quantization (12-bit key).
 * luma:   mean Rec.709 luma, 0..1.
 */
export function metrics(img, rect) {
  const { data, width } = img;
  const r = rect || { x: 0, y: 0, w: img.width, h: img.height };
  const colors = new Set();
  let lumaSum = 0;
  for (let y = r.y; y < r.y + r.h; y++) {
    let idx = (y * width + r.x) * 3;
    for (let x = 0; x < r.w; x++, idx += 3) {
      const R = data[idx];
      const G = data[idx + 1];
      const B = data[idx + 2];
      colors.add(((R >> 4) << 8) | ((G >> 4) << 4) | (B >> 4));
      lumaSum += 0.2126 * R + 0.7152 * G + 0.0722 * B;
    }
  }
  const pixels = r.w * r.h;
  return { colors: colors.size, luma: pixels ? lumaSum / (pixels * 255) : 0, pixels };
}

/**
 * Fraction of pixels whose largest per-channel delta exceeds tolerance.
 */
export function diffImages(a, b, tolerance = 10) {
  if (a.width !== b.width || a.height !== b.height) {
    return {
      sameSize: false,
      a: { width: a.width, height: a.height },
      b: { width: b.width, height: b.height },
    };
  }
  const da = a.data;
  const db = b.data;
  const total = a.width * a.height;
  let changed = 0;
  for (let i = 0; i < da.length; i += 3) {
    if (
      Math.abs(da[i] - db[i]) > tolerance ||
      Math.abs(da[i + 1] - db[i + 1]) > tolerance ||
      Math.abs(da[i + 2] - db[i + 2]) > tolerance
    ) {
      changed++;
    }
  }
  return { sameSize: true, changed, total, fraction: changed / total };
}

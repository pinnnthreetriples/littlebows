// Shared by alpha-audit.mjs and clean-alpha.mjs: thresholds and the alpha bleed.
export const DARK = 60, LOW = 24, SOLID = 200;
export const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Returns the cleaned RGBA buffer (a copy) and how many pixels changed. */
export function bleed(data, w, h) {
  const out = Buffer.from(data);
  let maxA = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > maxA) maxA = data[i];
  const T = Math.min(200, Math.max(1, Math.round(maxA * 0.5)));
  const src = new Int32Array(w * h).fill(-1); // pixel whose colour this one takes
  const queue = new Int32Array(w * h);
  let head = 0, tail = 0;
  for (let p = 0; p < w * h; p++) if (data[p * 4 + 3] >= T) { src[p] = p; queue[tail++] = p; }
  while (head < tail) {
    const p = queue[head++], x = p % w, y = (p / w) | 0, s = src[p];
    for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) if (q >= 0 && src[q] < 0) { src[q] = s; queue[tail++] = q; }
  }
  let changed = 0;
  for (let p = 0; p < w * h; p++) {
    const i = p * 4, a = data[i + 3];
    if (a >= T || src[p] < 0) continue;
    const dirty = a === 0 ? true : a <= LOW && luma(data[i], data[i + 1], data[i + 2]) < DARK;
    if (!dirty) continue;
    const s = src[p] * 4;
    if (a !== 0 && luma(data[s], data[s + 1], data[s + 2]) < luma(data[i], data[i + 1], data[i + 2])) continue;
    if (data[i] !== data[s] || data[i + 1] !== data[s + 1] || data[i + 2] !== data[s + 2]) changed++;
    out[i] = data[s]; out[i + 1] = data[s + 1]; out[i + 2] = data[s + 2];
  }
  return { out, changed };
}


// The brand colour of the game's UI. Owner 2026-12-16, after comparing four violets on the emerald tent: the
// indigo-violet #4F2BC4 instead of the neon #8600E8 («перепиши через дизайн систему всю игру»).
// One knob: `from` is the violet the UI was drawn in, `to` the one it is now. Every violet of the palette
// (tokens.ts) and every picture marked `brand` in art.ts (moved by tools/build-assets.mjs) is moved by the same
// shift of hue, saturation and brightness, so plates, buttons and colours stay one family. Colours outside the violet
// band (gold, rubies, the wheel's sectors, prizes) are not touched; the shift fades out at the band's edges so an
// anti-aliased edge between gold and violet does not get a seam.

export const brand = {
  from: 0x8600e8,
  to: 0x4f2bc4,
  /** the hues (0…1 around the colour wheel) that move fully, and how far past them the move fades to nothing */
  band: [0.68, 0.85],
  feather: 0.04,
  /** greys and near-greys stay: full move from this saturation up, fading to nothing `satFeather` below it */
  minSat: 0.25,
  satFeather: 0.1,
} as const;

type HSV = [number, number, number];

function hsv(r: number, g: number, b: number): HSV {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (mx === 0) return [0, 0, 0];
  if (d === 0) return [0, 0, mx];
  const six = 6;
  const h = mx === r ? (g - b) / d : mx === g ? 2 + (b - r) / d : 4 + (r - g) / d;
  return [(((h / six) % 1) + 1) % 1, d / mx, mx];
}

const split = (c: number): HSV => hsv(((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255);
const F = split(brand.from), T = split(brand.to);
const dh = T[0] - F[0], ks = T[1] / F[1], kv = T[2] / F[2];

const ramp = (x: number, a: number, b: number) => Math.max(0, Math.min(1, (x - a) / (b - a)));

/** How much a colour of this hue and saturation belongs to the brand violet (0 = not at all, 1 = fully). */
function weight(h: number, s: number): number {
  const [lo, hi] = brand.band;
  const wh = Math.min(ramp(h, lo - brand.feather, lo), 1 - ramp(h, hi, hi + brand.feather));
  return wh * ramp(s, brand.minSat - brand.satFeather, brand.minSat);
}

/** One pixel (0…255 channels) moved to the brand, written into `out` at `at` (no array is made: a whole picture goes through
 *  here, the violet glass of the buttons). The same numbers as `brandPixel`, which tools/build-assets.mjs uses. */
export function brandInto(r: number, g: number, b: number, out: number[] | Uint8ClampedArray, at = 0): void {
  // hsv() written out, and the way back to red, green, blue (the hue's sixths k = (n + 6h) mod 6 for n = 5, 3, 1): no array, no closure per pixel
  const rr = r / 255, gg = g / 255, bb = b / 255;
  const mx = Math.max(rr, gg, bb), d = mx - Math.min(rr, gg, bb);
  // black and greys have no saturation: nothing of the brand's
  let h = 0, w = 0;
  if (mx !== 0 && d !== 0) {
    h = (((mx === rr ? (gg - bb) / d : mx === gg ? 2 + (bb - rr) / d : 4 + (rr - gg) / d) / 6) % 1 + 1) % 1;
    w = weight(h, d / mx);
  }
  if (w === 0) {
    out[at] = r;
    out[at + 1] = g;
    out[at + 2] = b;
    return;
  }
  const h6 = ((h + dh * w + 1) % 1) * 6, s = Math.min(1, (d / mx) * (1 + (ks - 1) * w)), v = Math.min(1, mx * (1 + (kv - 1) * w));
  const k5 = (5 + h6) % 6, k3 = (3 + h6) % 6, k1 = (1 + h6) % 6;
  out[at] = Math.round((v - v * s * Math.max(0, Math.min(k5, 4 - k5, 1))) * 255);
  out[at + 1] = Math.round((v - v * s * Math.max(0, Math.min(k3, 4 - k3, 1))) * 255);
  out[at + 2] = Math.round((v - v * s * Math.max(0, Math.min(k1, 4 - k1, 1))) * 255);
}

/** One pixel (0…255 channels) moved to the brand. */
export function brandPixel(r: number, g: number, b: number): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  brandInto(r, g, b, out);
  return out;
}

/** A 0xRRGGBB colour moved to the brand. */
export function toBrand(c: number): number {
  const [r, g, b] = brandPixel((c >> 16) & 255, (c >> 8) & 255, c & 255);
  return (r << 16) | (g << 8) | b;
}

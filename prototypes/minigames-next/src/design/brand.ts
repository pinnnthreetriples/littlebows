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

function rgb(h: number, s: number, v: number): [number, number, number] {
  const six = 6, five = 5;
  const f = (n: number) => {
    const k = (n + h * six) % six;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return [f(five), f(3), f(1)];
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

/** One pixel (0…255 channels) moved to the brand. */
export function brandPixel(r: number, g: number, b: number): [number, number, number] {
  const [h, s, v] = hsv(r / 255, g / 255, b / 255);
  const w = weight(h, s);
  if (w === 0) return [r, g, b];
  const out = rgb((h + dh * w + 1) % 1, Math.min(1, s * (1 + (ks - 1) * w)), Math.min(1, v * (1 + (kv - 1) * w)));
  return [Math.round(out[0] * 255), Math.round(out[1] * 255), Math.round(out[2] * 255)];
}

/** A 0xRRGGBB colour moved to the brand. */
export function toBrand(c: number): number {
  const [r, g, b] = brandPixel((c >> 16) & 255, (c >> 8) & 255, c & 255);
  return (r << 16) | (g << 8) | b;
}

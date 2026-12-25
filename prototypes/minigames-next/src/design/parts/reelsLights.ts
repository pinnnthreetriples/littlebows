// How the soft lights of a spin fall off («Барабаны», games/reels/lights.ts): the sheen on a symbol at speed, the flash of a whole reel, the bar that runs up it,
// the ribbon of magic, the snap of the glove. Each is painted once, light by light, on one small page of its own. A fall is all look, so it lives here (as the
// shader of the fire does). `x`: -1..1 across, `y`: 0..1 down (of the ribbon: from its tail to its head); `out`: red, green, blue (0..1) and how much the light hides.
type Out = Float32Array;
interface Light { readonly w: number; readonly h: number; readonly paint: (x: number, y: number, out: Out) => void }

const bump = (x: number, at: number, wide: number): number => Math.exp(-(((x - at) / wide) ** 2));
const up = (a: number, b: number, v: number): number => {
  const u = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
const grey = (out: Out, v: number, hide = 0): void => {
  out[0] = out[1] = out[2] = Math.min(1, v);
  out[3] = Math.min(1, v) * hide;
};
/** the threads of light in the sheen: where, how thin, how bright, where each begins and ends */
const threads = [[-0.62, 0.05, 0.5, 0.2, 0.9], [-0.36, 0.035, 0.8, 0.05, 0.97], [-0.12, 0.07, 1, 0, 1], [0.1, 0.03, 0.7, 0.12, 0.98], [0.3, 0.05, 0.9, 0.02, 0.94], [0.58, 0.04, 0.55, 0.26, 0.9]] as const;

/** the threads of gold in the ribbon: where, how thin, how bright */
const hairs = [[-0.72, 0.045, 0.9], [-0.28, 0.03, 0.5], [0.46, 0.035, 0.7], [0.74, 0.045, 1]] as const;

export const lights = {
  /** a drum at speed under the lamps: threads of light on a soft shine; it falls: brightest near its front, its tail thins out thread by thread (no round end: that made a lantern of every symbol) */
  comet: { w: 64, h: 256, paint: (x, y, out) => {
    const side = 1 - up(0.6, 1, Math.abs(x));
    let v = 0.42 * bump(x, 0, 0.75) * up(0, 0.75, y) * (1 - up(0.8, 1, y));
    for (const [at, wide, a, from, to] of threads) v += 0.7 * a * bump(x, at, wide) * up(from, from + 0.6, y) * (1 - up(to - 0.16, to, y));
    grey(out, v * side, 0.25);
  } },
  /** The ribbon of magic: a soft band of light, violet at its sides, rose where it faces the eye, a white-hot thread along it, threads of gold in it; its tail comes apart into wisps. */
  ribbon: { w: 96, h: 256, paint: (x, y, out) => {
    const wave = 0.06 * Math.sin(y * 7) + 0.02 * Math.sin(y * 15 + 1), b = (x - wave) / 0.7, side = 1 - up(0.72, 1, Math.abs(x)), along = up(0, 0.45, y) * (1 - up(0.95, 1, y));
    // each wisp of the tail ends in a place of its own
    const torn = up(0, 0.34, y - 0.5 * (0.5 + 0.5 * Math.sin(b * 10 + 2)) * (1 - y) ** 1.4), v = along * torn * side;
    const band = Math.exp(-(Math.abs(b / 0.78) ** 3)), face = bump(b, 0.12, 0.34), fold = bump(b, -0.5, 0.16) * 0.55, core = bump(b, 0.08, 0.07 + 0.05 * (1 - y)), halo = bump(x, wave, 0.6);
    let gold = 0;
    for (const [at, wide, a] of hairs) gold += a * bump(b, at + 0.05 * Math.sin(y * 9 + 9 * at), wide);
    const light = (violet: number, rose: number, shine: number): number => Math.min(1, v * (violet * (0.72 * band + 0.3 * halo) + rose * (face + fold) + shine * gold + core));
    out[0] = light(0.36, 0.5, 1);
    out[1] = light(0.07, 0.2, 0.72);
    out[2] = light(0.92, 0.12, 0.2);
    out[3] = Math.min(1, v * (0.66 * band + 0.12 * halo + 0.3 * core));
  } },
  /** a whole reel lit from its two columns inwards */
  sheet: { w: 64, h: 128, paint: (x, y, out) => {
    const edge = Math.abs(x);
    grey(out, (0.34 + 0.66 * edge ** 5) * up(0, 0.06, y) * (0.62 + 0.38 * up(0.1, 1, y)));
  } },
  /** a bar of light across a reel: a white line, its glow, more of it under than over (it goes up) */
  bar: { w: 128, h: 64, paint: (x, y, out) => {
    const d = (y - 0.34) * 2, side = 1 - up(0.6, 1, Math.abs(x)) * 0.75;
    grey(out, (bump(d, 0, 0.055) + 0.5 * bump(d, 0.06, d > 0 ? 0.62 : 0.16)) * side * (1 - up(0.72, 1, y)) * up(0, 0.1, y));
  } },
  /** the snap of the glove's fingers, seen from behind the hand: a white heart, a lilac halo, rays of unequal length */
  snap: { w: 120, h: 120, paint: (x, y, out) => {
    const v = 2 * y - 1, r = Math.hypot(x, v), turn = (Math.atan2(v, x) / (2 * Math.PI) + 1) * 13, n = Math.floor(turn), own = (n * 0.618) % 1, off = Math.abs(turn - n - 0.5) * r;
    const core = Math.exp(-((r / 0.13) ** 2)), halo = 0.34 * Math.exp(-((r / 0.46) ** 2)), ray = 0.8 * Math.exp(-((off / 0.035) ** 2)) * (1 - up(0.3 + 0.3 * own, 0.6 + 0.4 * own, r)) * up(0.06, 0.32, r), edge = 1 - up(0.86, 1, r);
    out[0] = Math.min(1, core + 0.74 * halo + 0.9 * ray) * edge;
    out[1] = Math.min(1, core + 0.6 * halo + 0.82 * ray) * edge;
    out[2] = Math.min(1, core + halo + ray) * edge;
    out[3] = 0.5 * Math.min(1, core + 0.3 * halo) * edge;
  } },
} as const satisfies Record<string, Light>;
export type LightName = keyof typeof lights;
/** the page they stand on, px, and the clear room round each */
export const lightPage = { w: 256, h: 384, gap: 2 } as const;

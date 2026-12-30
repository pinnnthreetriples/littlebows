// Gentle dimmed-palette grading for «Барабаны» in 0-attempts demo mode.
// Preserves the rich warm gold, royal blue and crimson ruby identity of LittleBows — just softly toned down
// (lamps off, saturation and brightness eased ~20-35%) so the vivid tickets capsule stands out without looking grey/muddy.
// Applied at asset-build time (tools/build-assets.mjs), costing zero filters and zero per-frame GPU passes.

export const demoSilver = {
  /** fraction of original saturation kept for warm gold/brass trim */
  goldSat: 0.68,
  /** brightness multiplier for warm gold/brass trim */
  goldDim: 0.88,
  /** fraction of original saturation kept for royal blue/violet enamel and velvet */
  blueSat: 0.72,
  /** brightness multiplier for blue/violet enamel */
  blueDim: 0.88,
  /** fraction of original saturation kept for crimson rubies */
  rubySat: 0.58,
  /** brightness multiplier for crimson rubies */
  rubyDim: 0.8,
} as const;

const clamp255 = (v: number): number => (v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v));
const smooth01 = (x: number, a: number, b: number): number => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** One pixel (0..255 channels) graded into the gently dimmed demo palette while keeping original hue warmth. */
export function demoSilverPixel(r: number, g: number, b: number): [number, number, number] {
  const rr = r / 255, gg = g / 255, bb = b / 255;
  const mx = Math.max(rr, gg, bb), mn = Math.min(rr, gg, bb), d = mx - mn;
  const lum = 0.299 * rr + 0.587 * gg + 0.114 * bb;
  let h = 0;
  const s = mx > 0 ? d / mx : 0;
  if (d > 0) {
    h = (((mx === rr ? (gg - bb) / d : mx === gg ? 2 + (bb - rr) / d : 4 + (rr - gg) / d) / 6) % 1 + 1) % 1;
  }
  const isBlue = Math.min(smooth01(h, 0.5, 0.58), 1 - smooth01(h, 0.82, 0.9)) * smooth01(s, 0.12, 0.28);
  const isRed = Math.max(1 - smooth01(h, 0.03, 0.075), smooth01(h, 0.89, 0.95)) * smooth01(s, 0.35, 0.6) * smooth01(rr - gg, 0.08, 0.22);

  let sat = demoSilver.goldSat;
  let dim = demoSilver.goldDim;
  if (isRed > 0) {
    sat += (demoSilver.rubySat - sat) * isRed;
    dim += (demoSilver.rubyDim - dim) * isRed;
  }
  if (isBlue > 0) {
    sat += (demoSilver.blueSat - sat) * isBlue;
    dim += (demoSilver.blueDim - dim) * isBlue;
  }
  const spec = smooth01(mn, 0.55, 0.92);
  const effDim = dim + (0.95 - dim) * spec * 0.4;
  const tr = (lum + (rr - lum) * sat) * effDim;
  const tg = (lum + (gg - lum) * sat) * effDim;
  const tb = (lum + (bb - lum) * sat) * effDim;
  return [clamp255(tr * 255), clamp255(tg * 255), clamp255(tb * 255)];
}

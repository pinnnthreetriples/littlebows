// The small pictures of light a win is made of: a soft glow, a ring, the halo of a card, a ray, the ribbon that links the winners. They lie on one sheet
// of their own whose colours are premultiplied over next to no alpha: drawn in the plain blend they are added to what is behind them, so that a win's
// light costs no draw call of its own among the symbols. White, to be tinted. Painted ahead, a piece a step.
import { BufferImageSource, Rectangle, Texture } from "pixi.js";
import { winLook } from "../../../design/parts/reelsWin";
import { clamp01, lerp, smooth, TAU } from "../../../fx/curves";

const S = winLook.sheet, RGBA = 4, BYTE = 255;
export type Light = keyof typeof S.at;
const NAMES = Object.keys(S.at) as Light[];
/** what a painter says of a point: how bright, how much it hides, how much of its edge's colour it has */
const out = { v: 0, cover: 0, edge: 0, fire: false };

/** a wave of light along a piece that is laid end to end: 0..1, the same at both its ends */
const wave = (u: number): number => (0.5 + 0.5 * Math.sin(TAU * u)) * (0.6 + 0.4 * Math.sin(TAU * 3 * u + 1)); // not-look: two waves of whole numbers

const PAINT: Record<Light, (u: number, v: number) => void> = {
  soft: (u, v) => {
    const r = Math.min(1, Math.hypot(2 * u - 1, 2 * v - 1));
    out.v = (1 - r * r) ** 2 * (1 - r / 2);
  },
  warm: (u, v) => {
    PAINT.soft(u, v);
    out.cover = S.warm.cover;
  },
  fire: (u, v) => {
    PAINT.soft(u, v);
    out.cover = 1;
    out.fire = true;
  },
  flame: (u, v) => {
    PAINT.ray(u, v);
    out.v = Math.min(1, out.v * winLook.gilt.ray);
    // its edges are light alone: over the fire's gold they draw no line
    out.cover = smooth(S.ray.edge[0], S.ray.edge[1], out.v);
    out.fire = true;
  },
  hoop: (u, v) => {
    const H = S.hoop, r = Math.hypot(2 * u - 1, 2 * v - 1), d = (r - H.r) / H.line;
    out.v = Math.exp(-d * d) + (r < H.r ? H.a * Math.exp(-(((r - H.r) / H.glow) ** 2)) : H.a * Math.max(0, (1 - r) / (1 - H.r)));
  },
  card: (u, v) => {
    const C = S.card, x = Math.max(0, Math.abs(2 * u - 1) - C.inner[0] + C.round), y = Math.max(0, Math.abs(2 * v - 1) - C.inner[1] + C.round), d = (Math.hypot(x, y) - C.round) / (1 - C.inner[1]);
    out.v = clamp01(1 - Math.max(0, d)) ** C.pow;
    out.cover = C.cover;
  },
  ray: (u, v) => {
    const R = S.ray;
    out.v = smooth(0, 1, 1 - Math.abs(2 * u - 1)) ** R.pow * smooth(0, R.rise, v) * (1 - v) ** R.fall;
    out.cover = R.cover;
  },
  body: (u, v) => {
    const B = S.body, d = Math.abs(2 * v - 1), on = lerp(B.low, 1, wave(u)), glow = (1 - d) ** B.pow, tube = smooth(B.tube, B.tube / 2, d);
    out.v = Math.min(1, glow * 0.8 + tube * 0.4) * on; // not-look: the glow, the body in it
    out.cover = B.cover;
    out.edge = smooth(0, 0.8, d); // not-look: all the way out
  },
  core: (u, v) => {
    const C = S.core, d = Math.abs(2 * v - 1);
    out.v = smooth(1, 1 - C.tube, d) * lerp(C.low, 1, wave(u));
    out.cover = C.cover;
  },
  comet: (u, v) => {
    const C = S.comet, d = Math.abs(2 * v - 1), long = u < C.head ? (u / C.head) ** C.pow : (1 - u) / (1 - C.head), thin = lerp(0.25, 1, u); // not-look: a tail grows thin
    out.v = long * Math.max(0, 1 - d / thin) ** 1.5; // not-look: a soft edge
    out.cover = C.cover;
  },
  blade: (u, v) => {
    out.v = smooth(0, 1, 1 - Math.abs(2 * u - 1)) * (1 - Math.abs(2 * v - 1)) ** 2;
  },
};

/** the fire's colour and cover (`i`: red, green, blue, cover) where it is so bright */
function burn(v: number, i: number): number {
  const R = S.ramp;
  let n = 1;
  while (n < R.length - 1 && R[n][0] < v) n++;
  const a = R[n - 1], b = R[n];
  return lerp(a[i + 1], b[i + 1], clamp01((v - a[0]) / (b[0] - a[0])));
}

let data: Uint8Array | null = null;
let source: BufferImageSource | null = null;
/** rows of points one step of the painting ahead does: a few ms at a processor 4 times slower; the rows of each piece that are painted */
const ROWS = 12; // not-look: a share of the work
const done = new Map<Light, number>();
const made = new Map<Light, Texture>();

/** paints `rows` more rows of a piece (all that is left of it, if none are named) */
function paint(name: Light, rows = Infinity): void {
  const [x0, y0, w, h] = S.at[name], E = S.body.edge, sheet = (data ??= new Uint8Array(S.w * S.h * RGBA)), paints = PAINT[name], from = done.get(name) ?? 0, to = Math.min(h, from + rows);
  done.set(name, to);
  for (let y = from; y < to; y++)
    for (let x = 0; x < w; x++) {
      out.cover = out.edge = 0;
      out.fire = false;
      paints((x + 0.5) / w, (y + 0.5) / h);
      // half a step of noise: a small picture drawn big shows no rings
      const v = clamp01(out.v) * BYTE, n = v > 1 ? Math.random() : 0.5, k = ((y0 + y) * S.w + x0 + x) * RGBA;
      if (out.fire) {
        for (let i = 0; i < 3; i++) sheet[k + i] = Math.min(BYTE, burn(clamp01(out.v), i) + n);
        sheet[k + 3] = Math.min(BYTE, burn(clamp01(out.v), 3) * out.cover * BYTE + n / 2); // not-look: the alpha's place
        continue;
      }
      for (let i = 0; i < 3; i++) sheet[k + i] = Math.min(BYTE, v * lerp(1, E[i], out.edge) + n);
      sheet[k + 3] = Math.min(BYTE, v * out.cover + n / 2); // not-look: the alpha's place
    }
}
/** Its pieces, made ahead a few rows a step. */
export const lightAhead = (): (() => void)[] => NAMES.flatMap((n) => Array.from({ length: Math.ceil(S.at[n][3] / ROWS) }, () => () => paint(n, ROWS)));

/** A picture of light, as many units big as it has pixels. */
export function light(name: Light): Texture {
  const was = made.get(name);
  if (was && !was.source.destroyed) return was;
  if (!source || source.destroyed) {
    for (const n of NAMES) paint(n);
    source = new BufferImageSource({ resource: data!, width: S.w, height: S.h, format: "rgba8unorm", alphaMode: "premultiplied-alpha", scaleMode: "linear", label: "rl:winLight" });
  }
  const [x, y, w, h] = S.at[name], long = name === "body" || name === "core";
  // half a pixel in from its neighbours; what is laid end to end keeps its ends
  const t = new Texture({ source, frame: new Rectangle(long ? x : x + 0.5, y + 0.5, long ? w : w - 1, h - 1) });
  made.set(name, t);
  return t;
}

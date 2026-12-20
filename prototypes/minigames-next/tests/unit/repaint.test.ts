// The night's repaint (src/fx/repaintPixels.ts) gives the same bytes as the loop it replaced (an array literal per pixel,
// which froze the page for seconds when the room baked its pictures), for every recipe the game uses.
import { describe, expect, it } from "vitest";
import { repaintPixels, type Repaint } from "../../src/fx/repaintPixels";
import { turboLook } from "../../src/design/parts/turbo";

/** The loop as it was before 2026-12-20, kept here as the reference. */
function before(d: Uint8ClampedArray, R: Repaint): void {
  const full = 360, sixth = full / 6, top = 255;
  for (let i = 0; i < d.length; i += 4) {
    const cr = d[i], cg = d[i + 1], cb = d[i + 2];
    const mx = Math.max(cr, cg, cb), mn = Math.min(cr, cg, cb), span = mx - mn;
    if (!d[i + 3] || !span) continue;
    let hue = mx === cr ? ((cg - cb) / span) * sixth : mx === cg ? ((cb - cr) / span + 2) * sixth : ((cr - cg) / span + 4) * sixth;
    if (hue < 0) hue += full;
    const off = Math.min(hue, full - hue);
    const k = off <= R.from ? 1 : off >= R.from + R.soft ? 0 : 1 - (off - R.from) / R.soft;
    if (!k) continue;
    const hh = ((hue + R.turn) % full) / sixth, sat = (span / mx) * R.saturate, val = (mx / top) * R.brightness;
    const f = hh - Math.floor(hh), p = val * (1 - sat), q = val * (1 - sat * f), u = val * (1 - sat * (1 - f));
    const out = [[val, u, p], [q, val, p], [p, val, u], [p, q, val], [u, p, val], [val, p, q]][Math.floor(hh) % (full / sixth)];
    d[i] = cr + (out[0] * top - cr) * k;
    d[i + 1] = cg + (out[1] * top - cg) * k;
    d[i + 2] = cb + (out[2] * top - cb) * k;
  }
}

/** Every 8th step of each channel at two alphas (and none), then random pixels. */
function pixels(): Uint8ClampedArray {
  const out: number[] = [];
  for (let r = 0; r < 256; r += 8) for (let g = 0; g < 256; g += 8) for (let b = 0; b < 256; b += 8) for (const a of [0, 128, 255]) out.push(r, g, b, a);
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) >> 16) & 255;
  for (let i = 0; i < 50_000; i++) out.push(rnd(), rnd(), rnd(), rnd());
  return Uint8ClampedArray.from(out);
}

const N = turboLook.night;
describe("the night's repaint", () => {
  for (const [name, R] of [["repaint", N.repaint], ["pane", N.pane], ["glitter", N.glitter]] as const)
    it(`${name}: the same bytes as before`, () => {
      const a = pixels(), b = pixels();
      before(a, R);
      repaintPixels(b, R);
      expect(Buffer.from(b).equals(Buffer.from(a))).toBe(true);
      expect(Buffer.from(b).equals(Buffer.from(pixels())), "it does repaint").toBe(false);
    });
});

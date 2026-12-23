// The unsharp mask of the shrunk pictures (ui/pixi/sharpen.ts) adds its neighbours up in columns, which is faster than reading
// eight of them for every channel. The pictures must stay the very same: here it is held against the plain sum, pixel by pixel.
import { describe, expect, it } from "vitest";
import { sharpenPixels } from "../../src/ui/pixi/sharpen";

/** the plain way: every channel of every pixel with its eight neighbours, the edge pixel repeated outside */
function plain(src: Uint8ClampedArray, W: number, H: number, k: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length);
  const at = (x: number, y: number, ch: number): number => {
    const i = (Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 4;
    return ch === 3 ? src[i + 3] : Math.fround(src[i + ch] * (src[i + 3] / 255));
  };
  const cut = (v: number): number => Math.min(255, Math.max(0, v));
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const v = [0, 1, 2, 3].map((ch) => {
        let sum = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum += (2 - Math.abs(dx)) * (2 - Math.abs(dy)) * at(x + dx, y + dy, ch);
        return at(x, y, ch) + k * (at(x, y, ch) - sum / 16);
      });
      const i = (y * W + x) * 4, a = cut(v[3]);
      out[i + 3] = a;
      for (let ch = 0; ch < 3; ch++) out[i + ch] = a > 0 ? cut(v[ch] / (a / 255)) : 0;
    }
  return out;
}

describe("the sharpening of a shrunk picture", () => {
  it.each([[3, 3], [4, 9], [31, 17], [64, 40]])("gives the plain sum's pixels, %i x %i", (W, H) => {
    let seed = W * 1000 + H;
    const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const d = new Uint8ClampedArray(W * H * 4);
    // see-through, half and whole pixels side by side, as at a button's edge
    for (let i = 0; i < d.length; i += 4) {
      const a = rnd();
      d[i + 3] = a < 0.3 ? 0 : a < 0.6 ? rnd() * 255 : 255;
      if (d[i + 3]) for (let ch = 0; ch < 3; ch++) d[i + ch] = rnd() * 255;
    }
    const want = plain(d, W, H, 0.6);
    sharpenPixels(d, W, H, 0.6);
    expect(Array.from(d)).toEqual(Array.from(want));
  });
});

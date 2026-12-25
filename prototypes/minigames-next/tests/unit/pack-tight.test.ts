// The closer packing of the sheets (tools/pack-tight.mjs): nothing lies on anything, the 2 px round every picture stay, and each keeps its
// place modulo 16, WebP's block: cut by the blocks another way, a picture comes out of the encoder a little other than it was.
import { expect, it } from "vitest";
// @ts-expect-error a plain .mjs tool without types
import { pack } from "../../tools/pack-tight.mjs";

interface Rect { key: string; x: number; y: number; w: number; h: number }
type Placed = Rect & { to: { x: number; y: number } };
/** sizes as the game's: a few tall pictures and many small ones, on a page that is mostly empty */
const rects: Rect[] = Array.from({ length: 40 }, (_, i) => ({ key: `p${i}`, x: 2 + ((i * 137) % 1500), y: 2 + ((i * 251) % 1300), w: i < 4 ? 451 : 20 + ((i * 53) % 210), h: i < 4 ? 860 : 24 + ((i * 89) % 170) }));

it("lays every picture once, apart from the others, on the blocks it had", () => {
  const { w, h, at } = pack(rects) as { w: number; h: number; at: Placed[] };
  expect(at.map((r) => r.key).sort()).toEqual(rects.map((r) => r.key).sort());
  expect(Math.max(w, h)).toBeLessThanOrEqual(2048);
  for (const [i, a] of at.entries()) {
    expect([(a.to.x - a.x) % 16, (a.to.y - a.y) % 16].map(Math.abs), a.key).toEqual([0, 0]);
    expect(a.to.x >= 2 && a.to.y >= 2 && a.to.x + a.w + 2 <= w && a.to.y + a.h + 2 <= h, `${a.key} is on the page`).toBe(true);
    for (const b of at.slice(i + 1))
      expect(a.to.x + a.w + 2 <= b.to.x || b.to.x + b.w + 2 <= a.to.x || a.to.y + a.h + 2 <= b.to.y || b.to.y + b.h + 2 <= a.to.y, `${a.key} and ${b.key}`).toBe(true);
  }
  const drawn = rects.reduce((s, r) => s + r.w * r.h, 0);
  expect(drawn / (w * h), "the share of the page with a picture on it").toBeGreaterThan(0.7);
});

it("says so when they do not fit one page", () => {
  expect(pack(Array.from({ length: 5 }, (_, i) => ({ key: `${i}`, x: 2, y: 2, w: 1000, h: 1500 })))).toBeNull();
});

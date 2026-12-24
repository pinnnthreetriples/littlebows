// What flies out of the watch of «Тапай, заводи» never leaves the reels: the four edges give it back, however fast it goes and however long a frame is.
import { describe, expect, it } from "vitest";
import { type Body, scatter } from "../../src/games/reels/windScatter";

const TOP = 300, FOOT = 1800, WIDE = 1170;
const thrown = (a: number, v: number, r: number): Body => ({ r, x: WIDE / 2, y: 900, vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: 0, spin: 9, nx: 0, ny: 0, blow: 0 });

describe("the scatter of the climax", () => {
  it("nothing leaves the screen", () => {
    for (const dt of [1 / 120, 1 / 60, 1 / 20, 0.1])
      for (let i = 0; i < 24; i++) {
        const o = thrown((i / 24) * Math.PI * 2, 900 + i * 130, 40 + i * 5);
        for (let t = 0; t < 3; t += dt) {
          scatter(o, dt, TOP, FOOT);
          expect(o.x).toBeGreaterThanOrEqual(o.r);
          expect(o.x).toBeLessThanOrEqual(WIDE - o.r);
          expect(o.y).toBeGreaterThanOrEqual(TOP + o.r);
          expect(o.y).toBeLessThanOrEqual(FOOT - o.r);
        }
      }
  });
  it("an edge gives it back slower than it came, and says how hard it was struck", () => {
    const o = thrown(0, 3000, 50);
    let hit = false;
    for (let t = 0; t < 1 && !hit; t += 1 / 60) hit = scatter(o, 1 / 60, TOP, FOOT);
    expect(hit).toBe(true);
    expect(o.nx).toBe(-1);
    expect(o.vx).toBeLessThan(0);
    expect(Math.abs(o.vx)).toBeLessThan(o.blow);
  });
});

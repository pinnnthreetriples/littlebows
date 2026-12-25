// A slow phone: frames of up to 100 ms (machine.ts `step`). A spring that moved by the whole frame went farther with each one, and the won sum was gone
// from the screen (2026-12-24, 20 frames a second and fewer).
import { Container } from "pixi.js";
import { describe, expect, it, vi } from "vitest";
import { digitsLook } from "../../src/design/parts/reelsDigits";
import { gearsLook } from "../../src/design/parts/reelsGears";
import { prizeLook } from "../../src/design/parts/reelsPrize";
import { springStep } from "../../src/fx/curves";
import { Till } from "../../src/games/reels/till";

// its pictures need a browser; its springs do not
vi.mock("../../src/ui/pixi/atlas", () => ({ ATLAS_RES: 1 }));
vi.mock("../../src/ui/pixi/frames", () => ({ capsule: () => undefined }));
vi.mock("../../src/ui/pixi/smooth", () => ({ smooth: () => undefined }));
vi.mock("../../src/games/reels/parts", () => ({ middle: () => undefined }));

const FRAMES = [1 / 60, 1 / 30, 0.05, 0.067, 0.1];

describe("springs on a slow phone", () => {
  it("the capsule springs to its new width and stands there", () => {
    for (const dt of FRAMES) {
      const till = new Till(), held = Object.assign(new Container(), { wide: 300 });
      till.hold(held);
      const from = till.wide;
      held.wide = 700;
      till.jolt(prizeLook.till.blows.strike);
      let most = 0;
      for (let t = 0; t < 4; t += dt) {
        till.step(dt);
        most = Math.max(most, till.wide);
      }
      const to = 700 + 2 * prizeLook.till.pad;
      expect(till.wide, `${dt} s a frame`).toBeCloseTo(to, 3);
      expect(most - to, `${dt} s a frame: past it`).toBeLessThan(to - from);
    }
  });
  it("the digits' and the letters' own springs come to rest", () => {
    const D = digitsLook.spring, G = gearsLook.letters.spring;
    for (const [k, c] of [[D.k, D.c], [G.k, G.damp]]) for (const dt of FRAMES) {
      let x = 1, v = 0;
      for (let t = 0; t < 4; t += dt) {
        const h = springStep(dt);
        v += (-k * x - c * v) * h;
        x += v * h;
        expect(Math.abs(x), `${k}/${c}, ${dt} s a frame`).toBeLessThanOrEqual(1);
      }
      expect(Math.abs(x), `${k}/${c}, ${dt} s a frame`).toBeLessThan(0.01);
    }
  });
});

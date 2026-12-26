// A slow phone: frames of up to 100 ms (machine.ts `step`). A spring that moved by the whole frame went farther with each one, and the won sum was gone
// from the screen (2026-12-24, 20 frames a second and fewer).
import { describe, expect, it } from "vitest";
import { digitsLook } from "../../src/design/parts/reelsDigits";
import { gearsLook } from "../../src/design/parts/reelsGears";
import { springStep } from "../../src/fx/curves";

const FRAMES = [1 / 60, 1 / 30, 0.05, 0.067, 0.1];

describe("springs on a slow phone", () => {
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

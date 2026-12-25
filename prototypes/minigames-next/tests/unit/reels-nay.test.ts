// What the console answers to a tap that can do nothing now: src/games/reels/nay.ts.
import { describe, expect, it } from "vitest";
import { deskLook } from "../../src/design/parts/reelsDesk";
import { DrumStop, shake } from "../../src/games/reels/nay";

const FRAME = 1 / 60, { stay } = deskLook.drum;
/** where the drum stands in each frame of a second after the tap */
function run(way: 1 | -1): number[] {
  const s = new DrumStop(), at: number[] = [];
  s.hit(way);
  for (let t = 0; t < 1; t += FRAME) {
    s.step(FRAME);
    at.push(s.off);
  }
  return at;
}

describe("a tap that can do nothing", () => {
  it("throws the drum of the row against its stop, the way that was asked for, and back onto its number", () => {
    for (const way of [1, -1] as const) {
      const at = run(way).map((v) => v * way);
      // it is seen in the first frame, and the next digit never takes the number's place
      expect(at[0]).toBeGreaterThan(stay);
      expect(Math.max(...at)).toBeLessThan(0.5);
      expect(Math.min(...at)).toBeGreaterThanOrEqual(0);
      expect(at.at(-1)).toBeCloseTo(0);
    }
  });
  it("comes to its number without a jump that is seen", () => {
    const at = run(1), from = at.indexOf(Math.max(...at));
    for (let i = from + 1; i < at.length; i++) if (at[i - 1] > stay) expect(at[i - 1] - at[i]).toBeLessThan(stay);
  });
  it("shakes the head to both sides and ends in the middle", () => {
    const at = Array.from({ length: 40 }, (_, i) => shake(1 - i / 40));
    expect(Math.max(...at)).toBeGreaterThan(0.4);
    expect(Math.min(...at)).toBeLessThan(-0.3);
    expect(Math.abs(shake(0))).toBe(0);
  });
});

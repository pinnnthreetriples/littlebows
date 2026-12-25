// The number of a big win (games/reels/big/count.ts): it only climbs, and each leg ends exactly where it was sent.
import { describe, expect, it } from "vitest";
import { Count } from "../../src/games/reels/big/count";

const DT = 1 / 60;
/** runs a leg to its end, gives what was shown on the way */
function run(c: Count): number[] {
  const seen: number[] = [];
  while (c.runs) {
    c.step(DT);
    seen.push(c.v);
  }
  return seen;
}

describe("the count of a big win", () => {
  it("climbs leg by leg and lands exactly", () => {
    const c = new Count();
    let last = 0;
    for (const [to, s, pow] of [[500, 1.86, 1.45], [5400, 1.2, 1], [24991, 2.4, 1.45], [24999, 1.12, 0.7]] as const) {
      c.go(to, s, pow);
      for (const v of run(c)) {
        expect(v).toBeGreaterThanOrEqual(last);
        last = v;
      }
      expect(c.v).toBe(to);
    }
    expect(c.runs).toBe(false);
  });
  it("never goes back, though it is sent to less than it shows", () => {
    const c = new Count();
    c.set(700);
    c.go(500, 0.3, 1);
    expect(Math.min(...run(c))).toBe(700);
  });
  it("goes on from the middle of a leg: a tap", () => {
    const c = new Count();
    c.go(500, 2, 1.45);
    for (let i = 0; i < 30; i++) c.step(DT);
    const at = c.v;
    c.go(24999, 0.3, 1);
    expect(c.v).toBe(at);
    run(c);
    expect(c.v).toBe(24999);
  });
});

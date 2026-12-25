// The reels' speed by the taps that wind the watch (games/reels/pace.ts): every tap is faster than the one before, a change of gear most of all.
import { describe, expect, it } from "vitest";
import { reelsLook } from "../../src/design/parts/reels";
import { rushLook } from "../../src/design/parts/reelsRush";
import { ladder } from "../../src/games/reels/pace";

const W = reelsLook.wind, step = (n: number): number => ladder(n) / ladder(n - 1);

describe("the ladder of the speeds", () => {
  it("has a rung for every tap, and the taps begin slower than a spin nobody winds", () => {
    expect(rushLook.ladder.length).toBe(W.full + 1);
    expect(ladder(0)).toBeLessThan(W.base * 0.6);
    expect(ladder(W.full)).toBeGreaterThan(W.base * 2);
    expect(ladder(W.full)).toBeLessThanOrEqual(W.peak);
  });
  it("only climbs: every tap is felt, a stage more than its neighbours", () => {
    for (let n = 1; n <= W.full; n++) expect(step(n), `tap ${n}`).toBeGreaterThan(1.07);
    for (const s of W.stages) for (const n of [s - 1, s + 1]) expect(step(s)).toBeGreaterThan(step(n));
  });
  it("runs down smoothly and never leaves its ends", () => {
    for (let l = 0.1; l <= W.full; l += 0.1) expect(ladder(l)).toBeGreaterThan(ladder(l - 0.1));
    expect(ladder(-1)).toBe(ladder(0));
    expect(ladder(99)).toBe(ladder(W.full));
  });
});

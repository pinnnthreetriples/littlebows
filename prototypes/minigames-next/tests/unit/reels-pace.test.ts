// The reels' speed by the taps that wind the watch (games/reels/pace.ts): every tap is faster than the one before, a change of gear most of all.
import { describe, expect, it } from "vitest";
import { reelsLook } from "../../src/design/parts/reels";
import { rushLook } from "../../src/design/parts/reelsRush";
import { spinLook } from "../../src/design/parts/reelsSpin";
import { ladder, onBeat } from "../../src/games/reels/pace";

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

// Before it the places were whole cells and the blows came up to half a cell off the beat: the second reel struck before the first, in the quick mode in the same frame.
describe("a reel comes to its place on the beat", () => {
  const B = spinLook.reel.beat;
  it("goes a little quicker or slower for the odd part of a cell", () => {
    expect(onBeat(4, 4)).toBe(1);
    expect(onBeat(4.4, 4)).toBeCloseTo(1.1);
    expect(onBeat(3.6, 4)).toBeCloseTo(0.9);
  });
  it("never so much that the eye sees it, and as quickly as it may when it is late", () => {
    expect(onBeat(9, 4)).toBe(1 + B);
    expect(onBeat(1, 4)).toBe(1 - B);
    expect(onBeat(2, 0)).toBe(1 + B);
  });
  it("half a cell is made up for on the way that is left at each speed, whatever a reel strikes with", () => {
    const { ahead } = reelsLook.reel, { base, wound } = reelsLook.wind, M = spinLook.reel;
    for (const v of [base, Math.min(wound, M.eye + (wound - M.eye) * M.over)]) for (const strike of M.strike) expect(0.5 / (ahead - (v * (1 + strike) * M.brakeS) / 2)).toBeLessThanOrEqual(B);
  });
});

// What a press asks for that comes before the win is shown (games/reels/wish.ts). Round 4 of the review: for .4 s after the last blow it was thrown away.
import { describe, expect, it } from "vitest";
import { onward } from "../../src/games/reels/wish";
import type { ReelsLine } from "../../src/services/reels";

const LINE = [{} as ReelsLine], shown = (stars: number, line = true, gears = false) => ({ stars, lines: line ? LINE : [], catch: gears });

describe("a press before the win is shown", () => {
  it("after nothing starts the next spin, but not over the gears", () => {
    expect(onward(shown(0, false), false)).toBe(true);
    expect(onward(shown(0, false), true)).toBe(true);
    expect(onward(shown(0, false, true), false)).toBe(false);
  });
  it("goes past a sum that is shown whole, and only hurries one that is counted", () => {
    expect(onward(shown(5), false)).toBe(true);
    expect(onward(shown(50), false)).toBe(false);
    expect(onward(shown(50), true)).toBe(true);
    expect(onward(shown(250), true)).toBe(true);
  });
  it("never goes past the great show or a prize that is not stars", () => {
    expect(onward(shown(500), true)).toBe(false);
    expect(onward(shown(1000), false)).toBe(false);
    expect(onward(shown(0), true)).toBe(false);
  });
  it("hurries won attempts, and goes past them in the quick mode alone, but not over the gears", () => {
    expect(onward({ ...shown(0), tries: 3 }, false)).toBe(false);
    expect(onward({ ...shown(0), tries: 3 }, true)).toBe(true);
    expect(onward({ ...shown(0, true, true), tries: 1 }, true)).toBe(false);
  });
});

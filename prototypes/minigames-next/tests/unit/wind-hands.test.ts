// The hands of the watch of «Тапай, заводи»: every tap is quicker than the one before, whatever numbers the ladder is given; its gears mesh.
import { describe, expect, it } from "vitest";
import { watchLook } from "../../src/design/parts/reelsWatch";
import { pace } from "../../src/games/reels/windPace";

describe("the watch that is wound", () => {
  const { ladder, top, kick, damp } = watchLook.hands, taps = watchLook.numerals;
  it("runs faster with every tap", () => {
    expect(ladder).toHaveLength(taps + 1);
    for (let i = 1; i <= taps; i++) expect(pace(i / taps) / pace((i - 1) / taps), `tap ${i}`).toBeGreaterThan(1.05);
    expect(pace(1)).toBeGreaterThanOrEqual(top);
  });
  it("a tap throws the hand on by a quarter of a round within a tenth of a second", () => {
    expect((kick / damp) * (1 - Math.exp(-damp * 0.1))).toBeGreaterThan(0.25);
  });
  it("its gears stand as far apart as their teeth ask for", () => {
    const { at, teeth } = watchLook.train, module = 6;
    for (let i = 1; i < at.length; i++) expect(Math.hypot(at[i][0] - at[i - 1][0], at[i][1] - at[i - 1][1])).toBeCloseTo((module * (teeth[i] + teeth[i - 1])) / 2, -1);
  });
});

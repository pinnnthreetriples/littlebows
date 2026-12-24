// The hands of the watch of «Тапай, заводи»: every tap is quicker than the one before, whatever numbers the ladder is given; its gears mesh.
import { describe, expect, it } from "vitest";
import { watchLook } from "../../src/design/parts/reelsWatch";
import { climbed, pace } from "../../src/games/reels/windPace";

describe("the watch that is wound", () => {
  const { ladder, storm, kick } = watchLook.hands, taps = watchLook.numerals;
  it("runs faster with every tap: a step the eye sees, and all of them within what it can follow", () => {
    expect(ladder).toHaveLength(taps + 1);
    for (let i = 1; i <= taps; i++) expect(pace(i / taps) / pace((i - 1) / taps), `tap ${i}`).toBeGreaterThan(1.12);
    expect(pace(1)).toBeLessThan(storm);
  });
  it("a tap throws it past its new speed, and the next one is still faster at once", () => {
    for (let i = 1; i <= taps; i++) expect(pace(i / taps) * kick.share + kick.more).toBeGreaterThan(pace(i / taps) - pace((i - 1) / taps));
  });
  it("what speeds up with it climbs by as much with every tap", () => {
    for (let i = 0; i <= taps; i++) expect(climbed(pace(i / taps)), `tap ${i}`).toBeCloseTo(i / taps, 5);
    expect(climbed(0)).toBe(0);
    expect(climbed(storm)).toBe(1);
  });
  it("its gears stand as far apart as their teeth ask for", () => {
    const { at, teeth, module } = watchLook.train;
    for (let i = 1; i < at.length; i++) expect(Math.hypot(at[i][0] - at[i - 1][0], at[i][1] - at[i - 1][1])).toBeCloseTo((module * (teeth[i] + teeth[i - 1])) / 2, -1);
  });
});

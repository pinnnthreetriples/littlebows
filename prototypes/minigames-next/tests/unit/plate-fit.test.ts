// The discount plate's numbers (scenes/plateFit.ts): on an upright phone the approved ones, in the panel beside the wheel every plate with
// its tag, words, clock and arrow, and clear room between them at every moment of their little moves.
import { describe, expect, it } from "vitest";
import { areas, computeLayout } from "../../src/core/layout";
import { homeLook as H } from "../../src/design/parts/home";
import { plateFit, type PlateFit } from "../../src/scenes/plateFit";
import { SIDE, WIDE } from "../windows";

const OP = H.offerPlate, CLOCK = OP.clockFit;
/** the tag's right side beside the letters at the end of its swing (`offerBar.tagDeg`), measured on its picture (pt_tag.png) */
const TAG_END = 53.8;
/** the plates' widths in the panels */
const PANELS = [...SIDE, ...WIDE].map(([width, height]) => computeLayout({ width, height, safe: { top: 0, right: 0, bottom: 0, left: 0 } }))
  .filter((l) => l.arrange === "split").map((l) => areas(l, { head: H.starsChip.h }).actions.w);

/** the free room between the parts, left to right: tag, words, (stopwatch), pill, arrow */
const gaps = (f: PlateFit): number[] => {
  const end = f.title.x + f.title.room, next = f.watch === null ? f.pill.x : f.watch - OP.watch.size / 2;
  return [f.title.x - TAG_END, next - end, ...(f.arrow === null ? [] : [f.arrow - OP.chev.nudge - OP.chev.size / 2 - f.pill.x - f.pill.w])];
};

describe("the discount plate", () => {
  // [width, arrow, stopwatch, pill's left side, the clock's middle, the words' start and room], as approved
  it.each([
    [398, 368, 254, 250, 306, 57, 180.5],
    [358, 328, 214, 210, 266, 57, 140.5],
    [328, null, 224, 220, 276, 57, 150.5],
    [296, null, null, 204, 245, 57, 144],
    [254, null, null, 162, 203, 57, 102],
  ])("upright, %i px wide, it is the approved one", (w, arrow, watch, pill, clock, x, room) => {
    const f = plateFit(w, CLOCK, false);
    expect(f).toMatchObject({ arrow, watch, clock, title: { x, room } });
    expect(f.pill.x).toBe(pill);
  });

  it("in every panel it has its arrow, and the stopwatch only where the whole plate fits", () => {
    expect(PANELS.length).toBeGreaterThan(5);
    for (const w of PANELS) {
      const f = plateFit(w, CLOCK, true), wide = w >= H.comp.chevMinW;
      expect(f.arrow, `${w}`).toBe(w - OP.chev.inset);
      expect(f.watch !== null, `${w}: the stopwatch`).toBe(wide);
      if (wide) expect(f, `${w}: the wide one is the upright one`).toEqual(plateFit(w, CLOCK, false));
    }
  });

  it("in a narrow panel at least 5 px lie between any two parts, however the tag swings and the arrow nudges, and the short words fit", () => {
    for (const w of PANELS.filter((x) => x < H.comp.chevMinW)) {
      const f = plateFit(w, CLOCK, true);
      for (const g of gaps(f)) expect(g, `${w}: ${JSON.stringify(gaps(f))}`).toBeGreaterThanOrEqual(5);
      // «−100%» at 16 px
      expect(f.title.room, `${w}`).toBeGreaterThanOrEqual(62);
    }
  });
});

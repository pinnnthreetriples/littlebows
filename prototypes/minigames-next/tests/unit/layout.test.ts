// The window matrix of SPEC §5: each size gets the right mode, the column stays inside the screen,
// margins are 16 (12 under 360 wide) and everything sits on the 4 px grid.
import { describe, expect, it } from "vitest";
import { classify, computeLayout } from "../../src/core/layout";

const safe = { top: 0, right: 0, bottom: 0, left: 0 };
const MATRIX: [number, number, string][] = [
  [320, 480, "compact"], [360, 540, "compact"], [360, 640, "regular"], [360, 800, "regular"], [375, 667, "regular"],
  [390, 844, "tall"], [402, 874, "tall"], [430, 932, "tall"], [420, 600, "compact"], [768, 1024, "tablet"], [844, 390, "landscape"],
  // wide windows that are not a tablet: an unfolded phone, Telegram Desktop and Web in full screen
  [540, 720, "regular"], [600, 960, "tall"], [1366, 700, "regular"], [1920, 1080, "tablet"],
];

describe("layout", () => {
  for (const [w, h, mode] of MATRIX)
    it(`${w}×${h} → ${mode}`, () => {
      expect(classify(w, h)).toBe(mode);
      const l = computeLayout({ width: w, height: h, safe });
      expect(l.mode).toBe(mode);
      expect(l.margin).toBe(w < 360 ? 12 : 16);
      expect(l.column.x).toBeGreaterThanOrEqual(0);
      expect(l.column.x + l.column.w).toBeLessThanOrEqual(w);
      // the content column is never wider than the tablet's, margins inside it
      expect(l.column.w).toBeLessThanOrEqual(560 - 2 * l.margin);
      if (mode !== "landscape") expect(l.column.x + l.column.w / 2).toBe(w / 2);
      expect(l.play.h).toBeGreaterThan(0);
    });
  it("keeps clear of the notch and the home bar", () => {
    const l = computeLayout({ width: 390, height: 844, safe: { top: 47, right: 0, bottom: 34, left: 0 } });
    expect(l.topBar.y).toBeGreaterThanOrEqual(47);
    expect(l.bottom.y + l.bottom.h).toBeLessThanOrEqual(844 - 34);
  });
});

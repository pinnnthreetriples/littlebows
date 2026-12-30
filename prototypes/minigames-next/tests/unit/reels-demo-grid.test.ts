// Neutral 0-attempts demo spin grid generator (src/games/reels/demoGrid.ts):
// 500 grids are all valid 4×4 SYMBOLS arrays with zero winning paylines, zero visual fake wins (cols 1–2–3, vertical,
// diagonal), and full symbol diversity.
import { describe, expect, it } from "vitest";
import { SYMBOLS, type Sym } from "../../src/design/parts/reels";
import { demoGrid, demoPlay, hasWinningLine, PATHS } from "../../src/games/reels/demoGrid";

const KNOWN = new Set<string>(SYMBOLS);

function hasAnyVisualThree(g: readonly (readonly Sym[])[]): boolean {
  // All 10 paylines: both cols 0-1-2 and cols 1-2-3
  for (const [r0, r1, r2, r3] of PATHS) {
    if (g[r0][0] === g[r1][1] && g[r1][1] === g[r2][2]) return true;
    if (g[r1][1] === g[r2][2] && g[r2][2] === g[r3][3]) return true;
  }
  // Vertical 3-in-a-row in any column
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r <= 1; r++) {
      if (g[r][c] === g[r + 1][c] && g[r + 1][c] === g[r + 2][c]) return true;
    }
  }
  // Diagonal 3-in-a-row anywhere on the 4×4 grid (both down-right and down-left)
  for (let r = 0; r <= 1; r++) {
    for (let c = 0; c <= 1; c++) {
      if (g[r][c] === g[r + 1][c + 1] && g[r + 1][c + 1] === g[r + 2][c + 2]) return true;
    }
    for (let c = 2; c < 4; c++) {
      if (g[r][c] === g[r + 1][c - 1] && g[r + 1][c - 1] === g[r + 2][c - 2]) return true;
    }
  }
  return false;
}

describe("demoGrid", () => {
  it("produces 500 valid 4×4 grids with zero 3-in-a-row on all paylines (0-1-2 & 1-2-3), verticals, and diagonals", () => {
    const seen = new Set<Sym>();
    for (let i = 0; i < 500; i++) {
      const g = demoGrid();
      expect(g).toHaveLength(4);
      for (const row of g) {
        expect(row).toHaveLength(4);
        for (const cell of row) {
          expect(KNOWN.has(cell)).toBe(true);
          seen.add(cell);
        }
      }
      expect(hasWinningLine(g)).toBe(false);
      expect(hasAnyVisualThree(g)).toBe(false);
    }
    expect(seen.size).toBe(SYMBOLS.length);
  });

  it("prevents visual fake wins even under worst-case constant RNG and never forces near-miss tease symbols", () => {
    for (const v of [0, 0.27, 0.5, 0.9999]) {
      const g = demoGrid(() => v);
      expect(g).toHaveLength(4);
      expect(hasWinningLine(g)).toBe(false);
      expect(hasAnyVisualThree(g)).toBe(false);
    }
    // Under rng = () => 0, neutral fill picks SYMBOLS[0] first rather than forcing a tease pair ("orb"/"cards"/"seven") on reels 0-1
    const first = demoGrid(() => 0);
    expect(first[0][1]).toBe(SYMBOLS[0]);
  });
});

describe("hasWinningLine", () => {
  it("detects 3-in-a-row and 4-in-a-row on every one of the 10 paylines", () => {
    for (const path of PATHS) {
      const base: Sym[][] = [
        ["hat", "seven", "cards", "orb"],
        ["horse", "watch", "heart", "jester"],
        ["cards", "orb", "hat", "seven"],
        ["heart", "jester", "horse", "watch"],
      ];
      expect(hasWinningLine(base)).toBe(false);
      // 3-in-a-row on this path
      base[path[0]][0] = "orb";
      base[path[1]][1] = "orb";
      base[path[2]][2] = "orb";
      base[path[3]][3] = "hat";
      expect(hasWinningLine(base)).toBe(true);
      // 4-in-a-row on this path
      base[path[3]][3] = "orb";
      expect(hasWinningLine(base)).toBe(true);
    }
  });
});

describe("demoPlay", () => {
  it("wraps a demo grid into a purely neutral ReelsPlay with zero prizes", () => {
    const g = demoGrid();
    const p = demoPlay(g);
    expect(p).toEqual({
      play: 0, kind: "empty", amount: 0, grid: g, lines: [], stars: 0, tries: 0, coupon: 0, videos: 0, video: false, sale: 0, catch: false,
    });
  });
});

// Neutral 0-attempts demo spin grid generator for «Барабаны»: ports the O(1) anti-fake-win cell-fill algorithm from
// src/shop_bot/services/games/reels/grid.py so demo spins never show 3-in-a-row on any of the 10 paylines (cols 0–2
// OR cols 1–3), vertically in any column, or diagonally anywhere on the 4×4 grid.
import { SYMBOLS, type Sym } from "../../design/parts/reels";
import type { ReelsPlay } from "../../services/reels";

const SIDE = 4;

/** Exact 10 paylines of «Барабаны» (services/games/reels/grid.py PATHS). */
export const PATHS: readonly (readonly [number, number, number, number])[] = [
  [0, 0, 0, 0], [1, 1, 1, 1], [2, 2, 2, 2], [3, 3, 3, 3],
  [0, 1, 2, 3], [3, 2, 1, 0], [1, 0, 0, 1], [2, 3, 3, 2], [1, 2, 1, 2], [2, 1, 2, 1],
];

/** Across, down, and the two diagonals (services/games/reels/grid.py _STEPS). */
const STEPS: readonly (readonly [number, number])[] = [[0, 1], [1, 0], [1, 1], [1, -1]];
/** Fill reels in order 1, 2, 3, 0 so every cell has at most 6 of 8 symbols forbidden (never needs retrying). */
const COL_ORDER = [1, 2, 3, 0] as const;
const FILL_ORDER: readonly number[] = COL_ORDER.flatMap((col) => [0, 1, 2, 3].map((row) => row * SIDE + col));

/** High-value symbols (video orb, discount cards, jackpot seven) that tease on reels 0–1 during some demo spins. */
const TEASE_SYMBOLS: readonly Sym[] = ["orb", "orb", "cards", "seven"];
const TEASE_CHANCE = 0.28; // not-look: matches services/games/reels/grid.py _TEASE_CHANCE

/** All forbidden 3-cell triples (as sorted cell indices `row * 4 + col`): every straight/vertical/diagonal 3-in-a-row
 *  plus cols 0–1–2 and cols 1–2–3 of all 10 PATHS (services/games/reels/grid.py _THREES). */
const THREES: readonly (readonly [number, number, number])[] = (() => {
  const seen = new Set<string>();
  const out: [number, number, number][] = [];
  const add = (a: number, b: number, c: number): void => {
    const t = [a, b, c].sort((x, y) => x - y) as [number, number, number];
    const key = `${t[0]},${t[1]},${t[2]}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(t);
  };
  for (const [dr, dc] of STEPS) {
    for (let r = 0; r < SIDE; r++) {
      for (let c = 0; c < SIDE; c++) {
        const r2 = r + 2 * dr, c2 = c + 2 * dc;
        if (r2 >= 0 && r2 < SIDE && c2 >= 0 && c2 < SIDE) {
          add(r * SIDE + c, (r + dr) * SIDE + (c + dc), r2 * SIDE + c2);
        }
      }
    }
  }
  for (const path of PATHS) {
    add(path[0] * SIDE + 0, path[1] * SIDE + 1, path[2] * SIDE + 2);
    add(path[1] * SIDE + 1, path[2] * SIDE + 2, path[3] * SIDE + 3);
  }
  return out;
})();

/** For each cell index 0..15, every other-two-cell pair that together with this cell forms a forbidden triple. */
const THROUGH: readonly (readonly (readonly [number, number])[])[] = Array.from({ length: SIDE * SIDE }, (_, idx) =>
  THREES.filter((t) => t[0] === idx || t[1] === idx || t[2] === idx).map(
    (t) => (t[0] === idx ? [t[1], t[2]] : t[1] === idx ? [t[0], t[2]] : [t[0], t[1]]) as readonly [number, number],
  ),
);

/** True when any of the 10 paylines has 3+ matching symbols from reel 0 (covers 4-in-a-row too). */
export function hasWinningLine(grid: readonly (readonly Sym[])[]): boolean {
  for (let i = 0; i < PATHS.length; i++) {
    const [r0, r1, r2] = PATHS[i];
    const a = grid[r0][0];
    if (a === grid[r1][1] && a === grid[r2][2]) return true;
  }
  return false;
}

const pick = <T>(list: readonly T[], rng: () => number): T =>
  list[Math.min(list.length - 1, Math.floor(Math.max(0, rng()) * list.length))];

/** Random 4×4 symbol grid guaranteed to have zero winning paylines or visual fake wins (no 3-in-a-row on any
 *  payline 0–2 or 1–3, vertically, or diagonally) in O(1) time without retries. */
export function demoGrid(rng: () => number = Math.random): Sym[][] {
  const cells = new Array<Sym | undefined>(SIDE * SIDE);
  if (rng() < TEASE_CHANCE) {
    const teasePath = pick(PATHS, rng);
    const teaseSym = pick(TEASE_SYMBOLS, rng);
    cells[teasePath[0] * SIDE + 0] = teaseSym;
    cells[teasePath[1] * SIDE + 1] = teaseSym;
  }
  const taken = new Set<Sym>();
  for (let i = 0; i < FILL_ORDER.length; i++) {
    const idx = FILL_ORDER[i];
    if (cells[idx] !== undefined) continue;
    taken.clear();
    const pairs = THROUGH[idx];
    for (let j = 0; j < pairs.length; j++) {
      const a = cells[pairs[j][0]];
      if (a !== undefined && a === cells[pairs[j][1]]) taken.add(a);
    }
    const safe = SYMBOLS.filter((s) => !taken.has(s));
    cells[idx] = pick(safe, rng);
  }
  return Array.from({ length: SIDE }, (_, r) => cells.slice(r * SIDE, (r + 1) * SIDE) as Sym[]);
}

/** Wraps a non-winning grid into a purely neutral ReelsPlay (zero prizes, zero side effects). */
export const demoPlay = (grid: Sym[][]): ReelsPlay => ({
  play: 0, kind: "empty", amount: 0, grid, lines: [], stars: 0, tries: 0, coupon: 0, videos: 0, video: false, sale: 0, catch: false,
});

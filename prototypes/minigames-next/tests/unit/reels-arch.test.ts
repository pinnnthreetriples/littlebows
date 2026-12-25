// How the parts of the reels' arch answer what the reels do: src/games/reels/archMoves.ts.
import { describe, expect, it } from "vitest";
import type { Moment } from "../../src/design/parts/reelsDeskMoves";
import { ArchMoves } from "../../src/games/reels/archMoves";

const FRAME = 1 / 60;
const made = (): ArchMoves => new ArchMoves({ x: 584, reels: [146, 438, 730, 1022], wings: [500, 668], palms: [210, 958], scrolls: [150, 230, 938, 1018], sides: [390, 778], swags: [121, 1047], drops: [26, 98, 1070, 1142], stars: [90, 170, 250, 918, 998, 1078], gems: [90, 170, 250, 918, 998, 1078] });
/** `s` seconds of one moment */
function live(m: ArchMoves, now: Moment, s: number, pace = 1, hits = 0): void {
  m.now = now;
  for (let t = 0; t < s; t += FRAME) m.step(FRAME, pace, hits);
}
const spread = (m: ArchMoves): number => (m.wings.at(0) + m.palms.at(0) + m.sides.at(0) + m.crown.at(0)) / 4;

describe("the arch's moving parts", () => {
  it("spreads its carving with a win, past its place first, and folds it with a loss", () => {
    const m = made();
    live(m, "wait", 1.5, 1, 3);
    expect(spread(m)).toBeLessThan(-0.4);
    m.win(1);
    let most = 0;
    m.now = "win";
    for (let i = 0; i < 40; i++) {
      m.step(FRAME, 0, 4);
      most = Math.max(most, spread(m));
    }
    live(m, "win", 2, 0, 4);
    expect(most).toBeGreaterThan(spread(m));
    expect(m.wings.at(0)).toBeGreaterThan(0.3);
    m.lose();
    live(m, "loss", 1.5, 0, 4);
    expect(spread(m)).toBeLessThan(-0.6);
  });
  it("throws what is near the reel that strikes harder than what is far from it", () => {
    const m = made();
    live(m, "rest", 1, 0, 4);
    m.struck(0, 1);
    let near = 0, far = 0;
    for (let i = 0; i < 12; i++) {
      m.step(FRAME, 0, 1);
      near = Math.max(near, Math.abs(m.drops.cord.x[0]));
      far = Math.max(far, Math.abs(m.drops.cord.x[3]));
    }
    expect(near).toBeGreaterThan(3 * far);
  });
  it("runs its rope only while the reels run", () => {
    const m = made();
    live(m, "run", 1);
    const at = m.rope.x[0];
    live(m, "run", 0.5);
    expect(m.rope.x[0] - at).toBeGreaterThan(40);
    live(m, "rest", 3, 0, 4);
    const still = m.rope.x[0];
    live(m, "rest", 1, 0, 4);
    expect(Math.abs(m.rope.x[0] - still)).toBeLessThan(1);
  });
  it("puts the great ruby out with a loss and lets it flare with a win", () => {
    const m = made();
    m.win(1);
    live(m, "win", 0.2, 0, 4);
    expect(m.heart).toBeGreaterThan(0.6);
    m.lose();
    live(m, "loss", 1.5, 0, 4);
    expect(m.heart).toBeLessThan(0.1);
    expect(m.dull).toBeGreaterThan(0.7);
  });
  it("bursts open as it claps shut on the way in", () => {
    const m = made();
    m.fold(true);
    live(m, "none", 0.5, 0, 0);
    expect(spread(m)).toBeLessThan(-1);
    m.clap();
    live(m, "rest", 0.1, 0, 4);
    expect(spread(m)).toBeGreaterThan(-0.4);
  });
  it("stays whole through long frames and every blow at once", () => {
    const m = made();
    for (let i = 0; i < 300; i++) {
      m.now = (["run", "storm", "win", "loss", "wind"] as const)[i % 5];
      m.struck(i % 4, 1);
      m.tap(1);
      m.slam();
      m.step(0.25, 1, i % 5);
    }
    for (const a of [m.wings, m.palms, m.scrolls, m.sides, m.crown]) expect(Number.isFinite(a.at(0))).toBe(true);
    for (const a of [m.rope.x, m.coins.x, m.gems, m.body.x, m.word.x, m.swags.turn.x, m.drops.cord.x]) expect(a.every(Number.isFinite)).toBe(true);
  });
});

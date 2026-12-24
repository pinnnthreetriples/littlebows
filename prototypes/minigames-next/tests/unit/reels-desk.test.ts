// How the parts of the reels' console answer what the reels do: src/games/reels/deskMoves.ts.
import { describe, expect, it } from "vitest";
import type { Moment } from "../../src/design/parts/reelsDeskMoves";
import { DeskMoves } from "../../src/games/reels/deskMoves";

const FRAME = 1 / 60, PETALS = 32, REELS = [250, 750, 1250, 1750];
const made = (): DeskMoves => new DeskMoves({ x: 1000, reels: REELS, petals: PETALS, curls: [[742, -1], [1258, -1]], tassels: [28, 640, 1360, 1972], gems: [58, 500, 1500, 1942] });
/** `s` seconds of one moment */
function live(m: DeskMoves, now: Moment, s: number, pace = 1, hits = 0, gone = 0): void {
  m.now = now;
  for (let t = 0; t < s; t += FRAME) m.step(FRAME, pace, hits, gone);
}
const finite = (m: DeskMoves): boolean => [m.trains.x, m.petals.x, m.rope.x, m.curls.x, m.tassels.x, m.cords.x, m.gems, m.rings].every((a) => a.every(Number.isFinite));

describe("the console's moving parts", () => {
  it("ticks at rest, a tooth at a time, the trains by turns", () => {
    const m = made();
    live(m, "rest", 1.5, 0, 4);
    const [a, b] = [Math.round(m.trains.x[0]), Math.round(m.trains.x[1])];
    expect(Math.abs(a - b)).toBe(1);
    live(m, "rest", 6, 0, 4);
    expect(m.trains.x[0]).toBeGreaterThan(2);
    expect(m.trains.x[0]).toBeLessThan(6);
  });
  it("stops the train of a reel that has struck, on a whole tooth, and lets the others run", () => {
    const m = made();
    live(m, "run", 1);
    m.struck(0);
    live(m, "run", 1, 1, 1);
    const at = m.trains.x[0], next = m.trains.x[1];
    live(m, "run", 0.5, 1, 1);
    expect(Math.abs(m.trains.x[0] - Math.round(m.trains.x[0]))).toBeLessThan(0.05);
    expect(Math.abs(m.trains.x[0] - at)).toBeLessThan(0.1);
    expect(m.trains.x[1] - next).toBeGreaterThan(8);
  });
  it("throws what is near the reel that strikes harder than what is far from it", () => {
    const m = made();
    live(m, "rest", 1, 0, 4);
    m.struck(0);
    let near = 0, far = 0;
    for (let i = 0; i < 12; i++) {
      m.step(FRAME, 0, 1, 0);
      near = Math.max(near, Math.abs(m.cords.x[0]));
      far = Math.max(far, Math.abs(m.cords.x[3]));
    }
    expect(near).toBeGreaterThan(3 * far);
  });
  it("shuts the petals one after another in the wait, opens them wide in a win", () => {
    const m = made(), shut = (): number => m.petals.x.filter((v) => v < -0.4).length;
    live(m, "wait", 1, 1, 3, 0.25);
    const few = shut();
    live(m, "wait", 1, 1, 3, 0.9);
    expect(few).toBeGreaterThan(0);
    expect(shut()).toBeGreaterThan(2 * few);
    m.win(1);
    live(m, "win", 2, 0, 4);
    expect(m.petals.x.reduce((a, b) => a + b, 0) / PETALS).toBeGreaterThan(0.4);
  });
  it("hangs its head for a while after a loss and no longer", () => {
    const m = made();
    live(m, "run", 0.5);
    m.lose();
    expect(m.sad).toBe(true);
    live(m, "loss", 1.5, 0, 4);
    expect(m.sad).toBe(false);
  });
  it("brings the petals' rings home upright, however long they ran", () => {
    const m = made(), step = (2 * Math.PI) / (PETALS / 2);
    live(m, "storm", 3);
    live(m, "rest", 3, 0, 4);
    for (const r of m.rings) expect(Math.abs(r / step - Math.round(r / step))).toBeLessThan(0.01);
  });
  it("stays whole through hasty taps, blows and frames of 100 ms", () => {
    const m = made(), all: readonly Moment[] = ["rest", "run", "wind", "storm", "wait", "win", "loss", "none"];
    for (let i = 0; i < 400; i++) {
      m.now = all[i % all.length];
      if (i % 2) m.tap((i % 12) / 12);
      if (i % 5 === 0) m.struck(i % 4);
      if (i % 7 === 0) m.beat();
      if (i % 11 === 0) m.win(1);
      m.press(i % 13 === 0);
      m.step(0.1, 1, i % 5, 0.5);
    }
    expect(finite(m)).toBe(true);
    expect(Math.max(...m.petals.x.map(Math.abs))).toBeLessThan(8);
    live(m, "rest", 4, 0, 4);
    expect(Math.max(...m.cords.x.map(Math.abs), ...m.tassels.x.map(Math.abs))).toBeLessThan(0.2);
  });
});

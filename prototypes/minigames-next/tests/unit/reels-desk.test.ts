// How the parts of the reels' console answer what the reels do: src/games/reels/deskMoves.ts.
import { describe, expect, it } from "vitest";
import type { Moment } from "../../src/design/parts/reelsDeskMoves";
import { DeskMoves } from "../../src/games/reels/deskMoves";

const FRAME = 1 / 60, PETALS = 32, LAMPS = 12, REELS = [250, 750, 1250, 1750];
const made = (): DeskMoves => new DeskMoves({ x: 1000, reels: REELS, petals: PETALS, curls: [742, 1258], tassels: [28, 640, 1360, 1972], scallops: [60, 500, 950, 1050, 1500, 1940], coins: [100, 500, 900, 1100, 1500, 1900], gems: [58, 500, 1500, 1942], lamps: LAMPS });
/** `s` seconds of one moment */
function live(m: DeskMoves, now: Moment, s: number, pace = 1, hits = 0, gone = 0): void {
  m.now = now;
  for (let t = 0; t < s; t += FRAME) m.step(FRAME, pace, hits, gone);
}
const finite = (m: DeskMoves): boolean => [m.trains.x, m.petals.x, m.rope.x, m.curls.x, m.tassels.turn.x, m.tassels.cord.x, m.valance.turn.x, m.valance.cord.x, m.dial.x, m.coins.x, m.lamps, m.gems, m.rings].every((a) => a.every(Number.isFinite));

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
      near = Math.max(near, Math.abs(m.tassels.cord.x[0]));
      far = Math.max(far, Math.abs(m.tassels.cord.x[3]));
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
  it("puts the lamps round the ruby out in the wait and lights them one by one, then flashes them by turns in a win", () => {
    const m = made(), lit = (): number => m.lamps.filter((v) => v > 0.8).length;
    live(m, "wait", 1, 1, 3, 0);
    expect(lit()).toBe(0);
    live(m, "wait", 1, 1, 3, 0.5);
    expect(lit()).toBe(LAMPS / 2);
    m.win(1);
    let most = 0, least = LAMPS;
    for (let i = 0; i < 60; i++) {
      live(m, "win", FRAME, 0, 4);
      most = Math.max(most, lit());
      least = Math.min(least, lit());
    }
    expect(most).toBe(LAMPS / 2);
    expect(least).toBeLessThan(most);
  });
  it("lights the lamps round the ruby one after another as the row is made longer, puts them out as it is made shorter", () => {
    const m = made(), lit = (): number => m.lamps.filter((v) => v > 0.6).length;
    live(m, "rest", 2);
    const before = lit();
    m.ripple(1);
    live(m, "rest", 0.2);
    expect(lit()).toBeGreaterThan(before);
    expect(lit()).toBeLessThan(LAMPS);
    live(m, "rest", 0.3);
    expect(lit()).toBe(LAMPS);
    m.ripple(-1);
    live(m, "rest", 0.2);
    expect(lit()).toBeLessThan(LAMPS);
    live(m, "rest", 0.3);
    expect(lit()).toBe(0);
    live(m, "rest", 2);
    expect(lit()).toBe(before);
  });
  it("lights a lamp round the ruby with each tap of the watch, and shows what is left of a row", () => {
    const m = made(), lit = (): number => m.lamps.filter((v) => v > 0.8).length;
    m.wound = 5;
    live(m, "wind", 1);
    expect(lit()).toBe(5);
    m.row(10, 5);
    live(m, "storm", 1);
    for (let i = LAMPS / 2; i < LAMPS; i++) expect(m.lamps[i]).toBeLessThan(0.1);
  });
  it("turns the stars over whole, whenever they are struck", () => {
    const m = made();
    live(m, "run", 2);
    m.struck(1);
    m.tap(1);
    live(m, "loss", 4, 0, 4);
    for (const v of m.coins.x) expect(Math.abs(Math.cos(v) - 1)).toBeLessThan(0.01);
    expect(Math.max(...m.coins.x)).toBeGreaterThan(6);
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
    expect(Math.max(...m.tassels.cord.x.map(Math.abs), ...m.tassels.turn.x.map(Math.abs))).toBeLessThan(0.2);
  });
});

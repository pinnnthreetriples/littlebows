// How the board of «Барабаны» moves (design/parts/reelsBoard.ts): its buttons stand in their places before it hears a finger, and nothing of it is left on the screen when it has gone.
import { describe, expect, it } from "vitest";
import { boardLook, type Entry, type Way } from "../../src/design/parts/reelsBoard";
import type { Track } from "../../src/design/parts/reelsRigs";
import { statesLook } from "../../src/design/parts/reelsStates";
import { track } from "../../src/games/reels/track";
import { words } from "../../src/i18n/reels/ru";

const at = (k: Track | undefined, t: number, rest: number): number => (k ? track(k, t) : rest);
const ways = Object.entries<Entry>(boardLook.ways), outs = Object.entries<Way>(boardLook.outs);

describe("the board of the reels", () => {
  it.each(ways)("%s: all of it stands before it hears", (_, w) => {
    expect(w.s).toBeLessThan(statesLook.deafS);
    for (const [k, rest] of [[w.x, 0], [w.y, 0], [w.far, 0], [w.turn, 0], [w.kx, 1], [w.ky, 1]] as const) expect(at(k, w.s, rest)).toBeCloseTo(rest, 6);
    for (const p of [w.title, w.line, w.btn]) {
      expect(p.at + p.s + p.spread).toBeLessThanOrEqual(w.s);
      expect([track(p.y, 1), track(p.kx, 1), track(p.ky, 1)]).toEqual([0, 1, 1]);
    }
    for (const b of w.blows) expect(b.at).toBeLessThan(w.s);
  });
  it.each(outs)("%s: it begins as it stood, and ends as nothing", (_, w) => {
    for (const [k, rest] of [[w.x, 0], [w.y, 0], [w.far, 0], [w.turn, 0], [w.kx, 1], [w.ky, 1]] as const) expect(at(k, 0, rest)).toBe(rest);
    expect(at(w.kx, w.s, 1) * at(w.ky, w.s, 1)).toBeLessThan(0.05);
  });
  it("every face has its way", () => {
    expect(Object.keys(boardLook.faces).sort()).toEqual(Object.keys(words.boards).sort());
  });
  it("what is pressed and what waits ends where it stood", () => {
    const { struck: S, waits: W } = boardLook;
    expect([S.k, S.y, W.btn, W.wave, W.sigh].map((k) => k[k.length - 1][1])).toEqual([1, 0, 1, 0, 0]);
  });
});

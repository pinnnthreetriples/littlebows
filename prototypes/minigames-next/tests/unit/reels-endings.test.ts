// How a spin of the reels that brings nothing ends (src/games/reels/endings.ts): every manner begins and ends as the symbol stands, and the nearest miss of a grid is found.
import { describe, expect, it } from "vitest";
import type { Sym } from "../../src/design/parts/reels";
import { endingsLook, type Manner } from "../../src/design/parts/reelsEndings";
import { Endings, nearly, pose, posture } from "../../src/games/reels/endings";
import type { Reel } from "../../src/games/reels/reel";

const grid = (...rows: string[]): Sym[][] => rows.map((r) => r.split(" ") as Sym[]);
const NONE = grid("orb seven horse heart", "cards watch jester hat", "heart orb cards seven", "hat horse watch jester");
const PAIR = grid("watch hat cards horse", "jester watch seven orb", "hat cards horse heart", "orb horse jester seven");
const THREE = grid("heart seven orb cards", "seven watch horse seven", "hat orb jester hat", "cards heart watch orb");
const all: Record<string, Manner> = { ...endingsLook.manners, here: endingsLook.here, sorry: endingsLook.sorry };

describe("the end of a spin that brings nothing", () => {
  it("leaves every symbol as it stood, at both ends of every manner", () => {
    for (const [name, m] of Object.entries(all)) for (const u of [0, 1]) for (let i = 0; i < 16; i++) {
      const p = posture();
      pose(m, u, i % 4, i >> 2, 1, p);
      for (const [k, v] of Object.entries(p)) expect(v, `${name} ${k} at ${u}`).toBeCloseTo(k === "kx" || k === "ky" || k === "lit" ? 1 : 0, 6);
    }
  });
  it("mirrors a manner, but not the look at the ruby", () => {
    const a = posture(), b = posture();
    for (const [m, k] of [[endingsLook.manners.books, -1], [endingsLook.manners.gaze, 1]] as const) {
      pose(m, 0.3, 0, 1, 1, a);
      pose(m, 0.3, 0, 1, -1, b);
      expect(b.turn).toBeCloseTo(k * a.turn, 6);
    }
    pose(endingsLook.manners.gaze, 0.36, 0, 1, 1, a);
    pose(endingsLook.manners.gaze, 0.36, 3, 1, 1, b);
    expect(a.x).toBeGreaterThan(0);
    expect(b.x).toBeCloseTo(-a.x, 6);
  });
  it("finds the nearest miss: three of a line before the first two, the straighter first", () => {
    expect(nearly(NONE)).toBeNull();
    expect(nearly(PAIR)).toMatchObject({ gap: 2, n: 2 });
    expect(nearly(PAIR)!.path.slice(0, 2)).toEqual([0, 1]);
    const near = nearly(THREE)!;
    expect(near).toMatchObject({ gap: 2, n: 3 });
    expect([near.path[0], near.path[1], near.path[3]]).toEqual([1, 0, 1]);
  });
  it("does not end ten losses in a row alike, in a row of spins neither", () => {
    for (const calls of [true, false]) {
      const seen: string[] = [];
      const names = new Map(Object.entries(all).map(([k, v]) => [v, k])), rows: string[] = [];
      const reel = { take: (m: Manner, wait: number) => (rows.push(names.get(m)!), wait), still: true, row: () => ({}) } as unknown as Reel;
      const e = new Endings({ reels: [reel, reel, reel, reel], act: () => {}, solo: () => void rows.push("solo"), call: () => {}, breeze: () => {}, thud: () => {} });
      for (let i = 0; i < 10; i++) {
        rows.length = 0;
        e.begin(NONE, false, calls);
        seen.push(rows[0]);
      }
      for (let i = 1; i < 10; i++) expect(seen[i]).not.toBe(seen[i - 1]);
      expect(new Set(seen).size).toBe(calls ? 6 : 5);
    }
  });
  it("waits for a reel that still rings: neither its thud nor its small move comes before it can take it", () => {
    const RING = 0.32, moved: number[] = [], thuds: number[] = [];
    let t = 0;
    const reel = (i: number): Reel => ({ take: (_: Manner, wait: number) => (i === 3 ? Math.max(wait, RING) : wait), get still() { return i < 3 || t >= RING; }, row: () => i }) as unknown as Reel;
    const e = new Endings({ reels: [0, 1, 2, 3].map(reel), act: (c) => void moved.push(c as unknown as number), solo: () => {}, call: () => {}, breeze: () => {}, thud: () => void thuds.push(t) });
    const play = (g: Sym[][]): void => {
      t = moved.length = thuds.length = 0;
      e.begin(g, true, false);
      while (t < 3) e.step(1 / 60), (t += 1 / 60);
    };
    play(THREE);
    expect(moved.sort()).toEqual([0, 1, 3]);
    // one whole turn of the endings: those that strike do it once a reel, the last of them after its ring
    let struck = 0;
    for (let i = 0; i < endingsLook.order.length; i++) {
      play(NONE);
      if (!thuds.length) continue;
      struck++;
      expect(thuds).toHaveLength(4);
      expect(Math.max(...thuds)).toBeGreaterThan(RING);
    }
    expect(struck).toBeGreaterThan(0);
  });
});

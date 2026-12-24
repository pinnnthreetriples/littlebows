// How the game reads a piece's sheet: the bot's own cut and the owner's one (services/games/peek.py `address`).
import { describe, expect, it } from "vitest";
import { briefFrames, cellsOf } from "../../src/games/chest/peekSheet";

const at = (jumps: Uint8Array): number[] => [...jumps.keys()].filter((i) => jumps[i]);

describe("a piece's sheet", () => {
  it("the bot's own: 24 frames in three moments", () => {
    const s = cellsOf(960, 640, "/next/peek/a.webp");
    expect([s.cell, s.cols, s.jumps.length]).toEqual([160, 6, 24]);
    expect(at(s.jumps)).toEqual([0, 8, 16]);
  });
  it("the owner's: smaller cells, as many frames as it says, its moments", () => {
    const s = cellsOf(6 * 96, 6 * 96, "/next/peek/a.webp?f=35&m=0,15");
    expect([s.cell, s.cols, s.jumps.length]).toEqual([96, 6, 35]);
    expect(at(s.jumps)).toEqual([0, 15]);
    expect(at(cellsOf(480, 480, "/a.webp?f=24").jumps)).toEqual([0]);
  });
  it("never reads past the sheet, whatever the address says", () => {
    const s = cellsOf(192, 96, "/a.webp?f=500&m=0,x,-1,1.5,99");
    expect(s.jumps.length).toBe(2);
    expect(at(s.jumps)).toEqual([0]);
  });
});

describe("a piece shown in a shorter time", () => {
  const jumps = (n: number, ...starts: number[]) => Uint8Array.from({ length: n }, (_, i) => (starts.includes(i) ? 1 : 0));
  it("shows the beginning of every moment", () => {
    expect(briefFrames(jumps(12, 0, 6), 4)).toEqual([0, 1, 6, 7]);
  });
  it("gives what a short moment leaves to the long ones", () => {
    expect(briefFrames(jumps(12, 0, 2), 8)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });
  it("is whole when there is time for it", () => {
    expect(briefFrames(jumps(5, 0), 40)).toEqual([0, 1, 2, 3, 4]);
  });
});

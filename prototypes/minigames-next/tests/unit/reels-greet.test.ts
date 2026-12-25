// The way back from a prize's own scene to the reels (games/reels/greet.ts): before it they stood there dead for half a second after a video, longer after a discount.
import { describe, expect, it } from "vitest";
import { seamsLook } from "../../src/design/parts/reelsSeams";
import { greet } from "../../src/games/reels/greet";
import type { Reel } from "../../src/games/reels/reel";

const G = seamsLook.greet, ROWS = 4;
const waits = (after: keyof typeof G.at): number[] => {
  const all: number[] = [];
  greet(Array.from({ length: 4 }, () => ({ hop: (wait: number) => void all.push(wait) }) as unknown as Reel), after);
  return all;
};

describe("the reels greet the player as the velvet opens", () => {
  it("from the middle out, as the cloth goes", () => {
    for (const after of ["film", "sale", "gears"] as const) {
      const [a, b, c, d] = waits(after);
      expect(Math.max(b, c)).toBeLessThan(Math.min(a, d));
    }
  });
  it("is all but over when a row goes on after a discount", () => {
    const over = Math.max(...waits("sale")) + (ROWS - 1) * G.lag + G.s;
    expect(over - (seamsLook.freeS + seamsLook.next)).toBeLessThan(0.1);
    expect(seamsLook.freeS + seamsLook.next - over).toBeLessThan(0.3);
  });
});

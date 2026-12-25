// A grid from the server of «Барабаны» (services/reels.ts): a symbol the script does not know froze the whole slot (its reel threw in every frame).
import { describe, expect, it, vi } from "vitest";
import { SYMBOLS } from "../../src/design/parts/reels";

vi.mock("../../src/services/api", () => ({ ApiError: Error, DEMO: true, dev: () => null }));
vi.mock("../../src/services/game", () => ({ getWallet: () => ({ stars: 0, tries: 0, keys: 0 }) }));
const { drawable, REELS_START } = await import("../../src/services/reels");

describe("a grid of the reels", () => {
  it("stays as it is when every symbol is known", () => {
    expect(drawable(REELS_START)).toEqual(REELS_START);
  });
  it("an unknown symbol is drawn as one that is nowhere else, the same in every place", () => {
    const say = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const g = drawable([["comet", "comet", "comet", "seven"], ["hat", "orb", "hat", "orb"], ["cards", "horse", "cards", "horse"], ["watch", "moon", "watch", "moon"]]);
    for (const id of g.flat()) expect(SYMBOLS).toContain(id);
    expect(new Set([g[0][0], g[0][1], g[0][2]]).size).toBe(1);
    expect(["seven", "hat", "orb", "cards", "horse", "watch", g[3][1]]).not.toContain(g[0][0]);
    expect(say).toHaveBeenCalledOnce();
    say.mockRestore();
  });
});

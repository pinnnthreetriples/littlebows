// How often the gears of «Лови шестерёнки» come in the demo (services/reels/demo.ts): every fourth spin, one later if something else comes with it.
import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/services/api", () => ({ ApiError: Error, DEMO: true, dev: () => null }));
vi.mock("../../src/services/game", () => ({ chestsOf: () => ({ count: 3, price: 6, left: 900 }), getWallet: () => ({ tries: 5, stars: 0, keys: 0 }), inPractice: () => false, reelsHere: () => {}, spinsForNothing: () => false, videoUnit: () => 0 }));
const { reelsGearsNext, reelsPlay } = await import("../../src/services/reels");

describe("how often the gears come", () => {
  it("about every fourth spin, never with a video, a discount, a great win or the spin of «Тапай, заводи»", async () => {
    const at: number[] = [], said: (number | null)[] = [];
    for (let n = 1; n <= 84; n++) {
      said[n] = reelsGearsNext();
      const show = await reelsPlay();
      if (!show.catch) continue;
      at.push(n);
      expect(show.video || !!show.sale || show.stars >= 500, `spin ${n}`).toBe(false);
      expect(n % 3, `spin ${n}`).toBeGreaterThan(0);
    }
    expect(at[0]).toBe(4);
    const gaps = at.slice(1).map((n, i) => n - at[i]);
    expect(Math.min(...gaps)).toBe(4);
    expect(gaps.reduce((a, b) => a + b, 0) / gaps.length).toBeLessThan(5.5);
    // and the scene is told before the spin
    expect(said.slice(1, 5)).toEqual([4, 3, 2, 1]);
    for (const n of at) expect(said[n], `before the spin ${n}`).toBe(1);
    for (let n = 3; n <= 84; n += 3) expect(said[n], `«Тапай, заводи» comes with the spin ${n}`).toBeGreaterThan(1);
  });
});

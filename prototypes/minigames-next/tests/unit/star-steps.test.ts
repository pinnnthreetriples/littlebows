// The picture of a star prize goes by its amount (design/catalog.ts): the room's eight sums have one each, from small to big, and the
// daily gifts' small sums keep theirs.
import { describe, expect, it } from "vitest";
import { JACKPOT, prizeOf, rigOf } from "../../src/design/catalog";

const pictures = (...stars: number[]): string[] => stars.map((n) => rigOf(prizeOf({ stars: n })));

describe("the pictures of the star prizes", () => {
  it("are one for each sum of the room, in the order they grow", () => {
    expect(pictures(30, 40, 75, 100, 200, 300, 500, 1000)).toEqual(["handful", "twins", "gift", "coinStacks", "pouch", "sack", "fountain", "royal"]);
  });
  it("stay as they were for the sums of the daily gifts and under them", () => {
    expect(pictures(1, 9, 10, 15, 25, 29)).toEqual(["star", "star", "stars3", "stars3", "stars3", "stars3"]);
  });
  it("a sum between two steps has the smaller one's", () => {
    expect(pictures(39, 74, 99, 199, 299, 499, 999, 5000)).toEqual(["handful", "twins", "gift", "coinStacks", "pouch", "sack", "fountain", "royal"]);
  });
  it("the rarities and the jackpot are by the sums they were by", () => {
    expect([5, 30, 75, 100, 1000].map((n) => prizeOf({ stars: n }).rarity)).toEqual([0, 1, 2, 3, 3]);
    expect(JACKPOT).toBe(500);
  });
});

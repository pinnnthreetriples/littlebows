// The discount window's prices need the shop's price of one video in stars (services/offerUnit.ts). The server states
// it in a won discount's counts, and in the newbie's pack when the newbie's discount is the player's best one: read
// only from the counts, the window of a player with a newbie's discount had no prices at all (owner 2026-12-20).
import { describe, expect, it } from "vitest";
import { unitOf } from "../../src/services/offerUnit";

describe("the price of one video in an offer", () => {
  it("from a won discount's counts", () => expect(unitOf({ percent: 20, left: 60, options: [{ count: 5, price: "240⭐", was: "300⭐" }] })).toBe(60));
  it("from the newbie's pack", () => expect(unitOf({ percent: 50, left: 60, pack: { count: 5, stars: 300, cents: 500 } })).toBe(60));
  it("none in dollars", () => {
    expect(unitOf({ percent: 20, left: 60, options: [{ count: 5, price: "$4.00", was: "$5.00" }] })).toBeNull();
    expect(unitOf({ percent: 50, left: 60, pack: { count: 5, stars: 0, cents: 500 } })).toBeNull();
  });
  it("none without counts and pack", () => expect(unitOf({ percent: 20, left: 60, options: [] })).toBeNull());
});

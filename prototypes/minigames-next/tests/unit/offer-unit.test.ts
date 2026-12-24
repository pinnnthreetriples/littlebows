// The discount window's prices need the shop's price of one video in stars (services/offerUnit.ts). The server states
// it in a won discount's counts, and in `video_stars` when the newbie's discount is the player's best one: read only from
// the counts, the window of a player with a newbie's discount had no prices at all (owner 2026-12-20); read from the
// newbie's pack of tries, as an older server still sends it, it had the price of a try.
import { describe, expect, it } from "vitest";
import type { ServerOffer, ServerOfferOption } from "../../src/services/api";
import { unitOf } from "../../src/services/offerUnit";

const offer = (percent: number, over: Partial<ServerOffer>): ServerOffer => ({ percent, left: 60, scope: "video", videos_url: "", ...over });
const five = (price: string, was: string): ServerOfferOption => ({ count: 5, price, was, hot: true, url: "" });

describe("the price of one video in an offer", () => {
  it("from a won discount's counts", () => expect(unitOf(offer(20, { options: [five("240⭐", "300⭐")] }))).toBe(60));
  it("from the newbie's offer", () => expect(unitOf(offer(50, { video_stars: 80 }))).toBe(80));
  it("never from the pack of tries of an older server", () => {
    const older = { ...offer(50, {}), pack: { count: 5, stars: 125, cents: 250 } };
    expect(unitOf(older)).toBeNull();
  });
  it("none in dollars", () => {
    expect(unitOf(offer(20, { options: [five("$4.00", "$5.00")] }))).toBeNull();
    expect(unitOf(offer(50, { video_stars: 0 }))).toBeNull();
  });
  it("none without counts", () => expect(unitOf(offer(20, { options: [] }))).toBeNull());
});

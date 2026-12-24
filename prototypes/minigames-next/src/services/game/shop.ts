// What is sold for money: the packs of tries and stars, the ways to pay, a video's price in stars, and the two purchases themselves.
import { call, DEMO } from "../api";
import { DEMO_PACKS } from "./demo";
import { topupHere, triesHere } from "./madeUp";
import { getOffer } from "./offer";
import { inPractice, practiceNow } from "./practice";
import { serverState } from "./state";
import { getSectors } from "./wheel";

export const packs = () => serverState()?.tries.packs ?? DEMO_PACKS;
export const topupPacks = () => serverState()?.topup.packs.slice(0, 6) ?? [50, 100, 250, 500];
/** the bounds of one's own amount (wallet.py CUSTOM_MIN/MAX; an older bot sends none) */
export const topupMin = () => serverState()?.topup.min ?? 10;
export const topupMax = () => serverState()?.topup.max ?? 10_000;
export const methods = () => serverState()?.tries.methods ?? ["stars"];

/** The shop's price of one video in stars for the discount window: the offer's, else in the owner's practice the shop's own
 * (a practice win reaches no server and brings no offer: the window had no price row and no struck-out price, owner
 * 2026-12-21), else the price the wheel's own video prizes carry (an offer without counts: the bot's name was not known
 * to the server); 0: no star price anywhere. */
export function videoUnit(): number {
  const u = getOffer()?.unit;
  if (u) return u;
  if (inPractice() && practiceNow().video_stars > 0) return practiceNow().video_stars;
  for (const s of getSectors()) if (s.prize.kind === "video" && s.prize.n > 0 && s.prize.priceStars) return s.prize.priceStars / s.prize.n;
  return 0;
}

export async function buyTries(count: number, method: string): Promise<{ url?: string }> {
  if (DEMO || inPractice()) return triesHere(count);
  return call<{ url: string }>("/api/tries/buy", { count, method });
}
export async function topup(stars: number, method: string): Promise<{ url?: string }> {
  if (DEMO || inPractice()) return topupHere(stars);
  return call<{ url: string }>("/api/wallet/topup", { stars, method });
}

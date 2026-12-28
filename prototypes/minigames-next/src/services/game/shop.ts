// What is sold for money: the packs of tries and stars, the ways to pay, a video's price in stars, and the two purchases themselves.
import { ApiError, call, DEMO, dev, isUndecided, requestId, type Bill } from "../api";
import { DEMO_PACKS } from "./demo";
import { topupHere, triesHere } from "./madeUp";
import { getOffer } from "./offer";
import { inPractice, practiceNow } from "./practice";
import { paid } from "./requests";
import { refresh, serverState } from "./state";
import { getSectors } from "./wheel";

export const packs = () => serverState()?.tries.packs ?? DEMO_PACKS;
/** The top-up of stars is closed (owner 2026-12-24: the games are paid with tries, the stars are won and taken out): a tap on the stars
 *  opens the withdrawal. The bot's setting `game_topup_enabled` opens it again. */
export const topupClosed = (): boolean => (DEMO ? dev("topup") === null : !serverState()?.topup);
export const topupPacks = () => serverState()?.topup?.packs.slice(0, 6) ?? [50, 100, 250, 500];
/** the bounds of one's own amount (wallet.py CUSTOM_MIN/MAX; none while the game is switched off) */
export const topupMin = () => serverState()?.topup?.min ?? 10;
export const topupMax = () => serverState()?.topup?.max ?? 10_000;
/** the ways to pay with money */
export const methods = () => serverState()?.tries.methods ?? ["stars"];
/** The stars of the player's account buy tries too (the bot's switch; never on the site). */
export const accountPays = (): boolean => serverState()?.tries.account ?? DEMO;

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

/** The invoices this page saw paid: the server may not have heard of the money yet, and bought again at once the same thing got the same
 *  invoice, whose second payment gives nothing. The requests name them, so it opens another. */
const paidBills: number[] = [];
export const billPaid = (id: number | undefined): void => void (id !== undefined && paidBills.push(id));
const seenPaid = (): { paid?: number[] } => (paidBills.length ? { paid: paidBills } : {});

/** `place`, here and in `topup`: where the purchase is asked for, for the owner's statistics (the bot's services/places.py: a word it does
 *  not know is left out). `price`: what the page shows for them. `method` «wallet»: the stars of the player's account, the tries come with
 *  the answer. */
export async function buyTries(count: number, method: string, price: number, place?: string): Promise<Partial<Bill>> {
  if (DEMO || inPractice()) return triesHere(count, method === "wallet" ? price : 0);
  try {
    const r = await (method === "wallet" ? buyFromAccount(count, price) : call<Bill>("/api/tries/buy", { count, method, price, ...(place && { place }), ...seenPaid() }));
    if (!r.url) await refresh().catch(() => undefined);
    return r;
  } catch (e) {
    // the new price, the stars spent meanwhile on another device, a way to pay switched off: it comes to the sheet with the state
    if (e instanceof ApiError && STALE.has(e.code!)) await refresh().catch(() => undefined);
    throw e;
  }
}
/** the refusals that say the page's numbers are old */
const STALE: ReadonlySet<string> = new Set(["price_changed", "no_stars", "account_off"]);
/** The stars of the account are taken in the answer itself, so it is a paid request (requests.ts): the answer lost, the same one goes again,
 *  by itself once the server answers at all, else with the next tap, and the stars are taken once. */
async function buyFromAccount(count: number, price: number): Promise<Bill> {
  const ask = (): Promise<Bill> => paid<Bill>("/api/tries/buy", () => ({ count, method: "wallet", price, request_id: requestId() }), `/api/tries/buy:${count}`);
  try {
    return await ask();
  } catch (e) {
    if (!isUndecided(e)) throw e;
    if (!(await refresh().then(() => true, () => false))) throw e;
    return ask();
  }
}
export async function topup(stars: number, method: string, place?: string): Promise<Partial<Bill>> {
  if (DEMO || inPractice()) return topupHere(stars);
  return call<Bill>("/api/wallet/topup", { stars, method, ...(place && { place }), ...seenPaid() });
}
/** The invoice is paid and what it is for is given, by the last read of the state. The numbers do not tell it: what came may be spent by
 *  then, and a gift grows them too. */
export const settled = (id: number | undefined): boolean => id !== undefined && !!serverState()?.settled?.includes(id);

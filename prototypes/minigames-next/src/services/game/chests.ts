// The chests for real money: the three of a won video and the three of a won discount. Those of the demo and the practice are in madeUp.ts.
import type { Prize } from "../../design/catalog";
import { DEMO, once, type ChestAnswer, type ChestChoice, type Chests, type Play, type Sale, type SaleAction } from "../api";
import { answered } from "./deck";
import { type ChestAction, demoChests, demoChoice, fakeChoice, noSaleHere, practiceChests, practiceChoice, saleHere, saleIsHere } from "./madeUp";
import { offerOf, setOffer } from "./offer";
import { last } from "./plays";
import { inPractice } from "./practice";
import { wrote } from "./requests";
import { seenPlay } from "./unseen";
import { emit, hidden, setCounts, setTries, triesToPay, wallet } from "./wallet";

// ---- the three chests of one won video (server: services/games/chests.py) ----
/** The chests of this play (a win of one video, every time: owner 2026-12-17), or null: the cards as usual. */
export function chestsOf(play: Play | null, prize: Prize): Chests | null {
  if (inPractice()) return practiceChests(prize);
  if (DEMO) return demoChests(prize);
  return play?.chests ?? null;
}

/** The choice of the chests: «some» of them (`chests`; the first he ever takes is free, the others cost `price` together on the screen, the server takes
 * no other), «one» (the first of `chests`, free), «sell» all for a key, «skip»: the others go back. `play`: a spin of the reels, else the last play. Throws
 * ApiError no_tries when the player has fewer (the page opens the shop of tries and asks again); a repeat is answered with the choice already made, so
 * the answer may differ from the ask. */
export async function chooseChests(action: ChestAction, { chests = [], price, play = last()?.play_id }: { chests?: readonly number[]; price?: number; play?: number } = {}): Promise<ChestChoice> {
  if (inPractice()) return practiceChoice(action, chests);
  if (DEMO || play === undefined) return demoChoice(action, chests);
  const r = await once<ChestAnswer>("/api/play/chest", { play_id: play, action, chest: action === "one" ? chests[0] : null, price, ...(action === "some" ? { chests } : {}) });
  wrote();
  answered(play);
  setCounts({ keys: r.keys - hidden.keys });
  setTries(r.tries);
  // the scenario's offer comes with the choice: the lobby's badge is there on the way back
  if (r.offer) setOffer(offerOf(r.offer));
  emit();
  return { ...r, keys: wallet.keys, tries: triesToPay() };
}

// ---- the chests of a «Скидка» sector (server: services/games/sale.py) ----
/** The chests of this play's discount, or null: a coupon, or a sale already over. */
export function saleOf(play: Play | null, prize: Prize): Sale | null {
  if (prize.kind !== "discount" || prize.coupon) return null;
  if (inPractice() || DEMO || !play) return saleHere(prize);
  noSaleHere();
  return play.sale && play.sale.state !== "done" ? play.sale : null;
}

/** The chests of the last play's discount stand on the screen: it is seen now, not at its window. */
export function saleSeen(): void {
  const lastPlay = last();
  if (lastPlay && !saleIsHere()) seenPlay(lastPlay);
}

/** Buys these chests of the sale as it stands `now`, all of them or none: one, some of those that are left, or all of those. */
export function buySale(now: Sale, chests: readonly number[]): Promise<Sale> {
  const { count = 3, taken = [], state, unit } = now; // not-look: the server's own number of chests
  if (chests.length === 1) return chooseSale("one", chests[0], unit);
  if (chests.length < count - taken.length) return chooseSale("some", null, unit, chests);
  return chooseSale(state === "rest" ? "rest" : "all", null, unit);
}
/** The player's choice of the sale's chests: «one» buys `chest`, «some» the ones named in `chests`, «all» the three, «rest» the other two after «one», «skip»
 * gives them up (the page closes them). `unit`: the tries of one video on the screen. Throws ApiError no_tries when the
 * player has fewer than it costs (the page opens the shop of tries and asks again); a repeat is answered with the state as it is. The
 * practice pays nothing. */
export async function chooseSale(action: SaleAction, chest: number | null, unit?: number, chests: readonly number[] = []): Promise<Sale> {
  const lastPlay = last();
  if (saleIsHere() || !lastPlay) return fakeChoice(action, chest, chests);
  const r = await once<Sale>("/api/play/sale", { play_id: lastPlay.play_id, action, chest, price: unit, ...(action === "some" ? { chests } : {}) });
  wrote();
  seenPlay(lastPlay);
  if (r.tries !== undefined) setTries(r.tries);
  emit();
  return r;
}

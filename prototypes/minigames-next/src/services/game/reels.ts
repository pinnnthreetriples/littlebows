// «Барабаны» for real money: a spin, the choice of a won video, the purchase of a won discount's chests, and what a spin won that its screen
// has not told yet. What is asked when, and what waits for the player, is in services/reels/.
import { ApiError, isUndecided, once, requestId, type Play, type Sale, type SaleAction } from "../api";
import { setWithdraw, wdOf } from "./numbers";
import { offerOf, setOffer, type Offer } from "./offer";
import { alone, took } from "./play";
import { forget, isLost, lostId, paid, wrote } from "./requests";
import { emit, hidden, holdWon, setCounts, setTries, tellWon } from "./wallet";

const SPIN = "/api/reels/spin";
/** The number of a spin whose answer has not come (null: there is none). Only the server knows whether it was made: it names the last one it
 *  has made for the player. Asked again, a made one is answered as it was, any other takes a ticket. */
export const reelsLost = (): string | null => lostId(SPIN);
/** the discount the player has since that spin: the home says it once it is seen */
let offer: Offer | null = null;

/** «Too often» may answer the repeat of a spin that the server is still busy with: under another number it would take a second ticket. */
const sameAgain = (e: unknown): boolean => isUndecided(e) || (e instanceof ApiError && e.code === "too_often");
/** One spin for a ticket. A spin whose answer was lost is asked again as it was. `gears`: the round that was caught for it; `fits` throws when
 *  the answer cannot be shown: nothing of it is written then. The numbers have all of the win and nobody has heard of it yet: `reelsHold` keeps
 *  back what is not seen and tells the rest. Throws ApiError (ReelsRefusal). */
export function askReels(gears: { round: number; caught: number } | null, fits: (p: Play) => void): Promise<Play> {
  return alone(async () => {
    const res = await paid<Play>(SPIN, () => ({ request_id: requestId(), pay: null, price: null, ...gears }), SPIN, sameAgain);
    fits(res);
    took(res, false, true);
    setTries(res.tries);
    if (res.withdraw) setWithdraw(wdOf(res.withdraw));
    offer = offerOf(res.offer) ?? offer;
    return res;
  });
}
/** The spin is in the numbers; so much of its win waits until the player has seen it. */
export function reelsHold(stars: number, tries: number): void {
  holdWon(stars, tries);
  emit();
}
/** So many of its stars are in the wallet before the player's eyes; `rest`: he has seen all the other. Nothing happens when nothing waits (it
 *  is asked every frame while the reels rest). */
export function reelsTold(stars: number, rest: boolean): void {
  const told = tellWon(stars, rest ? Infinity : 0), won = rest ? offer : null;
  if (!told && !won) return;
  if (won) setOffer(won);
  offer = won ? null : offer;
  emit();
}

const chooseKey = (play: number): string => `/api/play/choose:${play}`;
/** The videos of a spin: `sell` go for keys, `burn` were shown for their time without a choice, the others are kept. The answer says what came
 *  of it (made already, it says that). Asked again after a lost answer, it is the same choice. */
export async function chooseReels(play: number, sell: number[], burn: number[]): Promise<{ keys: number; sold: number; kept: number }> {
  const r = await paid<{ keys: number; sold: number; kept: number }>("/api/play/choose", () => ({ play_id: play, sell, burn }), chooseKey(play));
  wrote();
  setCounts({ keys: r.keys - hidden.keys });
  emit();
  return r;
}
/** Nobody asks for it any more: the server keeps the videos by itself when their time is over. */
export const choiceGivenUp = (play: number): void => forget(chooseKey(play));

const saleKey = (play: number): string => `/api/play/sale:${play}`;
/** Chests of a spin's discount: «all» or «rest», or «some» of them (`chests`), for tries; `unit`: what one costs on the screen, the server takes no other price. A lost answer: asked again, it is the same purchase. */
export async function buyReels(play: number, action: SaleAction, chests: readonly number[], unit: number): Promise<Sale> {
  const r = await paid<Sale>("/api/play/sale", () => ({ play_id: play, action, chest: null, price: unit, ...(action === "some" ? { chests } : {}) }), saleKey(play));
  wrote();
  if (r.tries !== undefined) setTries(r.tries);
  emit();
  return r;
}
/** a purchase whose answer was lost; it is known to have been made or not: it is not asked again */
export const buyLost = (play: number): boolean => isLost(saleKey(play));
export const buySettled = (play: number): void => forget(saleKey(play));
/** The discount is closed: its chests go back at once. The server does it by itself when their time is over. */
export const skipReels = (play: number): Promise<void> => once<Sale>("/api/play/sale", { play_id: play, action: "skip", chest: null }).then(() => undefined, () => undefined);

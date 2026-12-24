// «Барабаны» and the server: the scene takes everything it asks or tells from here. The server decides what a spin brings and what comes of an
// answer (services/reels/server.ts, answers.ts); in the demo and in the owner's practice the page makes it up (demo.ts).
//   reels/map: what the server says and what the reels show of it; reels/queue: what waits for the player; reels/gears: the caught gears.
import { ApiError, DEMO } from "./api";
import { getWallet, inPractice, reelsTold, spinsForNothing, type Wallet } from "./game";
import { t } from "./i18n";
import * as answers from "./reels/answers";
import * as demo from "./reels/demo";
import { caughtNow, chanceOf } from "./reels/gears";
import type { ReelsPlay } from "./reels/map";
import * as server from "./reels/server";

export { REELS_START } from "./reels/demo";
export { drawable, type ReelsLine, type ReelsPlay } from "./reels/map";
export type { Fate, Fated, Purchase, SaleTerms } from "./reels/answers";

/** nothing goes to the server */
const here = (): boolean => DEMO || inPractice();
/** the usual price of a video, tickets, when nothing says it */
const VIDEO = 3;

// ---- the way in ----
/** Before the reels are shown: what waits for the player is asked for. «off»: they are closed to him and nothing waits. Never throws. */
export const reelsEnter = async (): Promise<"in" | "off"> => (here() ? "in" : server.enter());
/** The app is in front of the player again. `busy`: a spin is asked or a win is shown, nothing is read then. Never throws. */
export const reelsReturn = async (busy: () => boolean): Promise<"in" | "off"> => (here() ? "in" : server.back(busy));
/** The wallet as the reels show it: the owner himself spins for nothing in his practice, so he never runs out of tickets. */
export function reelsWallet(): Wallet {
  const w = getWallet();
  return spinsForNothing() && w.tries < 1 ? { ...w, tries: 1 } : w;
}

// ---- a spin ----
/** One spin: a try is spent. A spin whose answer was lost is asked again as it was. Throws ApiError (ReelsRefusal). */
export const reelsPlay = (): Promise<ReelsPlay> => (here() ? demo.spin() : server.spin());
/** The reels stand on what came, or the player has gone from them: the numbers may say it all but the stars (`reelsPaid`). */
export const reelsSeen = (): void => void (here() || reelsTold(0, true));
/** The won stars are the player's: they show in his wallet from now on. */
export const reelsPaid = (stars: number): void => (here() ? demo.paid(stars) : reelsTold(stars, false));
/** A video, a discount or the gears that the player left before he saw them, and a spin whose answer had been lost: what comes first of them
 *  (null: nothing). Asked every frame while the reels rest. */
export const reelsWaits = (): ReelsPlay | null => (here() ? demo.waiting() : server.waiting());
/** null: the reels take what waits; else he has gone before he saw `show`. */
export const reelsKeep = (show: ReelsPlay | null): void => (here() ? demo.keep(show) : server.keep(show));

// ---- the gears ----
export const reelsCaught = (n: number): void => (here() ? demo.caught(n) : server.caught(n));
/** The chance that the caught gears add to the next spin, per cent (0: none wait for it). */
export const reelsChance = (): number => (here() ? demo.chance() : chanceOf(caughtNow()?.caught ?? 0));

/** How many spins until the gears may come: 1, the next one may bring them; null: they are switched off, or the server has not said. They come only to
 *  a player who has a ticket left, so the spin that takes the last one is not to be kept free for them. */
export function reelsGearsNext(): number | null {
  const n = here() ? demo.gearsNext() : server.gearsNext();
  return n === 1 && !spinsForNothing() && getWallet().tries <= 1 ? 2 : n;
}

// ---- a won video ----
/** The film is over. Never throws; the server's word is what counts, and it may be another than the player's. */
export async function reelsFate(f: answers.Fate): Promise<answers.Fated> {
  if (!here()) return answers.fate(f);
  if (f === "sell") demo.sold();
  return f === "sell" ? "sold" : f === "keep" ? "kept" : "burned";
}
/** The won video was sold for a key. */
export const reelsSold = (): void => void reelsFate("sell");

// ---- a won discount ----
/** what a video costs without a discount, tickets */
export const reelsVideo = (): number => (here() ? 0 : answers.terms().full) || VIDEO;
/** The prices of the discount on the screen, tickets, by the server's own count (`percent` is for the made-up ones), and the chests bought before. */
export function reelsSale(percent: number): answers.SaleTerms {
  const full = reelsVideo();
  return here() ? { full, unit: Math.max(1, Math.floor((full * (100 - percent)) / 100)), taken: demo.taken() } : { ...answers.terms(), full };
}
/** Buys these chests (0..2), all or none; `price`: what they cost together on the screen. Throws ApiError when it is not known what came of it. */
export async function reelsBuyChests(chests: readonly number[], price: number): Promise<answers.Purchase> {
  if (!here()) return answers.buy(chests, price);
  return demo.buy(chests, price) ? "bought" : "short";
}
/** The discount is closed: the chests that are left go back. */
export const reelsSaleClosed = (): void => void (here() || answers.closed());
/** Videos bought at the won price; false: not enough tickets. The scene does not say which chests: only all that are left can be bought so. */
export async function reelsBuy(price: number): Promise<boolean> {
  if (here()) return demo.buy([], price);
  const { unit, taken } = answers.terms(), left = [0, 1, 2].filter((i) => !taken.includes(i)); // the three chests
  const came = price === unit * left.length ? await answers.buy(left, price) : "gone";
  if (came === "gone") throw new ApiError(t("trio.restGone"), "gone", 400);
  return came === "bought";
}

/** The demo's button asks for a won video: the next spin brings it, for no ticket. */
export const reelsWant = demo.want;

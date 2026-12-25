// What the player answers to a prize of «Барабаны»: what becomes of a won video, which chests of a discount he buys. The server's answer decides
// what has come of it, not what was asked.
import { ApiError, isUndecided, type Sale } from "../api";
import { buyLost, buyReels, buySettled, choiceGivenUp, chooseReels, refresh, skipReels, triesToPay, untilBack } from "../game";
import { answer, type Wait } from "./queue";
import { acted, codeOf, list, onReels } from "./server";

/** What the film ends with: kept, sold for a key, or its time ran out. */
export type Fate = "keep" | "sell" | "gone";
/** What came of it. «late»: the time to choose was over before the server heard of it, the video is in the chat. */
export type Fated = "kept" | "sold" | "burned" | "late";
/** a choice that does not get through is sent again so many times once the server is back; then the server's own time ends it */
const ROUNDS = 6;

/** Never throws: the film is over whatever comes. */
export async function fate(f: Fate): Promise<Fated> {
  const w = onReels(), play = w?.play;
  if (!w || !play?.held || !play.cards?.length) return "late";
  const all = play.cards.map((c) => c.id), sell = f === "sell" ? all : [];
  // smoke takes the one video whose film has run out; several were not shown one by one, so none of them is taken away
  const burn = f === "gone" && all.length === 1 ? all : [];
  answer(w.id);
  for (let n = 0; n < ROUNDS; n++) {
    try {
      const r = await chooseReels(w.id, sell, burn);
      return r.sold ? "sold" : r.kept ? "kept" : "burned";
    } catch (e) {
      if (!isUndecided(e)) break;
    }
    if (!(await untilBack(() => false))) break;
  }
  choiceGivenUp(w.id);
  void refresh().catch(() => undefined);
  return "late";
}

// ---- the discount ----
/** «short»: not enough tries (the wallet is read again); «gone»: the offer is over, nothing was bought; «changed»: nothing was bought, for others than
 *  these have been bought meanwhile (`terms` says which), and the offer goes on */
export type Purchase = "bought" | "short" | "gone" | "changed";
/** the discount on the screen, with what was bought of it since it came */
interface Open { of: Wait; now: Sale }
let sale: Open | null = null;
function current(): Open | null {
  const w = onReels();
  if (sale?.of !== w) sale = w?.play?.sale && w.show.sale ? { of: w, now: w.play.sale } : null;
  return sale;
}
const COUNT = 3;

/** The price of a video in tries without the discount and with it, and the chests (0..2) bought before: he left the discount and is back. */
export interface SaleTerms { full: number; unit: number; taken: readonly number[] }
export function terms(): SaleTerms {
  const s = current()?.now;
  return s ? { full: s.price, unit: s.unit, taken: s.taken ?? [] } : { full: 0, unit: 0, taken: [] };
}
/** Buys these chests, all of them or none. `price`: what they cost on the screen. Throws ApiError when the server did not say what came of it, or in
 *  its own words. */
export async function buy(chests: readonly number[], price: number): Promise<Purchase> {
  const on = current();
  if (!on || on.now.state === "done") return "gone";
  const { id } = on.of, had = on.now.bought;
  // the last answer was lost: what came of it is known before anything else is bought
  if (buyLost(id)) {
    const r = await settle(on, chests);
    if (r !== "open") return r;
    // others than these were bought: the player chooses again
    if (on.now.bought > had) return "changed";
  }
  const { count = COUNT, taken = [], state } = on.now, whole = chests.length >= count - taken.length;
  let r: Purchase | "open", why: unknown = new ApiError("network", "network");
  try {
    r = came(on, await buyReels(id, !whole ? "some" : state === "rest" ? "rest" : "all", chests, price / chests.length).finally(acted), chests);
  } catch (e) {
    if (codeOf(e) === "no_tries") {
      if (triesToPay() >= price) await refresh().catch(() => undefined);
      return "short";
    }
    if (!isUndecided(e)) throw e;
    why = e;
    r = await settle(on, chests);
  }
  if (r !== "open") return r;
  if (on.now.bought > had || chests.some((c) => on.now.taken?.includes(c))) return "changed";
  throw why;
}
/** The answer is the discount as it stands now. These chests are his only if it names them; «open»: they are not, and the offer goes on. */
function came(on: Open, r: Sale, chests: readonly number[]): Purchase | "open" {
  on.now = { ...on.now, ...r };
  if (r.state === "done") answer(on.of.id);
  return chests.every((c) => r.taken?.includes(c)) ? "bought" : r.state === "done" ? "gone" : "open";
}
/** A purchase whose answer was lost: are these chests his? The server's list has the discount as it stands; when it is there no more it is over, and
 *  the same request asked again can buy nothing: it only says what was bought. Throws when the server is still away. */
async function settle(on: Open, chests: readonly number[]): Promise<Purchase | "open"> {
  const { id } = on.of, had = on.now.bought, { plays } = await list(), now = plays.find((p) => p.play_id === id)?.sale;
  if (now) buySettled(id);
  const r = came(on, now ?? (await buyReels(id, "rest", [], on.now.unit)), chests);
  if (now && now.bought > had) await refresh().catch(() => undefined);
  return r;
}
/** The player has closed the discount: what he did not buy goes back. A purchase in doubt is not asked for again, the numbers say what came of it. */
export function closed(): void {
  const on = current();
  if (!on) return;
  const { id } = on.of, doubt = buyLost(id);
  answer(id);
  if (doubt) buySettled(id);
  if (on.now.state !== "done") void skipReels(id).then(() => (doubt ? refresh() : undefined)).catch(() => undefined);
}

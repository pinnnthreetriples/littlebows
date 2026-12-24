// What the player answers to a prize of «Барабаны»: what becomes of a won video, which chests of a discount he buys. The server's answer decides
// what has come of it, not what was asked.
import { ApiError, isUndecided, type Sale } from "../api";
import { buyLost, buyReels, buySettled, choiceGivenUp, chooseReels, recount, refresh, skipReels, untilBack, videoUnit } from "../game";
import { answer, type Wait } from "./queue";
import { codeOf, list, onReels } from "./server";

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
/** «short»: not enough stars (the wallet is read again); «gone»: the offer is over, nothing was bought */
export type Purchase = "bought" | "short" | "gone";
/** the discount on the screen, with what was bought of it since it came */
let sale: { of: Wait; now: Sale } | null = null;
function current(): Sale | null {
  const w = onReels();
  if (sale?.of !== w) sale = w?.play?.sale && w.show.sale ? { of: w, now: w.play.sale } : null;
  return sale?.now ?? null;
}
const COUNT = 3;

/** The price of a video in stars without the discount and with it, and the chests (0..2) bought before: he left the discount and is back. */
export interface SaleTerms { full: number; unit: number; taken: readonly number[] }
export function terms(): SaleTerms {
  const s = current();
  return s ? { full: s.price, unit: s.unit, taken: s.taken ?? [] } : { full: videoUnit(), unit: videoUnit(), taken: [] };
}
/** Buys these chests, all of them or none. `price`: what they cost on the screen. Throws ApiError when the server did not say what came of it, or in
 *  its own words. */
export async function buy(chests: readonly number[], price: number): Promise<Purchase> {
  const id = onReels()?.id;
  let s = current();
  if (!s || id === undefined || s.state === "done") return "gone";
  // the last answer was lost: what came of it is known before anything else is bought
  if (buyLost(id)) {
    const r = await settle(id, s);
    s = sale!.now;
    if (r === "gone" || (r === "bought" && chests.every((c) => s!.taken?.includes(c)))) return r;
    // others than these were bought: `terms` says which, and the player chooses again
    if (r === "bought") throw new ApiError("network", "network");
  }
  const left = (s.count ?? COUNT) - (s.taken?.length ?? 0), whole = chests.length >= left;
  try {
    return came(s, await buyReels(id, !whole ? "some" : s.state === "rest" ? "rest" : "all", chests));
  } catch (e) {
    if (codeOf(e) === "no_stars") {
      await recount(price);
      return "short";
    }
    const r = isUndecided(e) ? await settle(id, s) : "open";
    if (r === "open") throw e;
    return r;
  }
}
/** The answer is the discount as it stands now. */
function came(was: Sale, r: Sale): Purchase {
  if (sale) sale.now = { ...was, ...r };
  if (r.state === "done" && sale) answer(sale.of.id);
  return r.bought > was.bought ? "bought" : "gone";
}
/** A purchase whose answer was lost: was it made? The server's list has the discount as it stands; when it is there no more it is over, and the
 *  same request asked again can buy nothing: it only says how many were bought. «open»: nothing was, and it can be asked for anew. Throws when
 *  the server is still away. */
async function settle(id: number, was: Sale): Promise<Purchase | "open"> {
  const { plays } = await list(), now = plays.find((p) => p.play_id === id)?.sale;
  if (now) buySettled(id);
  const r = now ?? (await buyReels(id, "rest", [])), got = came(was, r);
  if (now && got === "bought") await refresh().catch(() => undefined);
  return got === "gone" && r.state !== "done" ? "open" : got;
}
/** The player has closed the discount: what he did not buy goes back. */
export function closed(): void {
  const s = current(), id = onReels()?.id;
  if (!s || id === undefined) return;
  answer(id);
  if (s.state !== "done") void skipReels(id);
}

// What the discount's page (sale.ts) asks of the game it was won in: the same page stands over the wheel, «Сапёр» and the reels, and only
// this differs. `playShop`: the discount of the last play, for the wheel and «Сапёр»; the reels have their own (scenes/reels.ts).
import { openShop } from "../../screens/sheets";
import { ApiError, isUndecided, type ChestChoice, type Chests, type Sale } from "../../services/api";
import { buySale, chooseChests, chooseSale, recount, triesCome, triesToPay } from "../../services/game";
import type { Key } from "../../services/i18n";
import type { Purchase } from "../../services/reels";
import { sayShort } from "./common";
import { backWords } from "./from";

/** One video won: any chest is free, the first one he takes; the others cost their price, and the video can be sold for a key instead. */
export interface Gift {
  sell: () => Promise<unknown>;
  /** he sold it */
  sold: boolean;
  /** he goes on into the secret room with his key */
  room: boolean;
}

export interface SaleShop {
  percent: number;
  gift?: Gift;
  /** one video in tries, without the discount and with it */
  full: number; unit: number;
  count: number;
  /** the blurred pieces of the videos, in the chests' order */
  peeks?: readonly (string | null)[];
  /** the word of the way out */
  exit: Key;
  /** the chests that are his by the server's word */
  taken: () => readonly number[];
  /** Pays for these chests, all or none. Throws when the server did not say what came of it: the discount stands. */
  buy: (chests: readonly number[]) => Promise<Purchase>;
  /** The shop of tries, `need` for what was chosen; true: they are here, and the purchase goes on by itself. `paid`: he has paid, they are on their way. */
  topup: (need: number, paid: () => void) => Promise<boolean>;
  /** nothing more can be taken, though chests are left (a won video's others went back) */
  over?: () => boolean;
  /** what he did not buy goes back */
  leave: () => void;
}

/** One video won (chests.py): the page of the discount with its first chest free. */
export function giftShop(chests: Chests): SaleShop {
  const unit = chests.price / (chests.count - 1); // the two others are what the server prices
  let taken: readonly number[] = [], over = false;
  const say = (r: ChestChoice): void => {
    const all = Array.from({ length: chests.count }, (_, i) => i);
    taken = r.taken ?? (r.outcome === "all" || r.rest === "taken" ? all : r.chest === null ? [] : [r.chest]);
    over = r.rest !== "held";
  };
  const gift: Gift = {
    sold: false, room: false,
    sell: async () => {
      const r = await chooseChests("sell", null);
      say(r);
      gift.sold = r.outcome === "sell";
    },
  };
  return {
    percent: 0, full: unit, unit, count: chests.count, peeks: chests.peeks, exit: backWords().full, taken: () => taken, topup: buyTries, gift,
    over: () => over,
    buy: async (want) => {
      const cost = unit * (want.length - (taken.length ? 0 : 1));
      try {
        const left = chests.count - taken.length;
        if (want.length === left) say(await chooseChests(taken.length ? "rest" : "all", null, cost));
        else if (!taken.length && want.length === 1) say(await chooseChests("one", want[0]));
        else say(await chooseChests("some", null, cost, want));
      } catch (e) {
        if (e instanceof ApiError && e.code === "no_tries") {
          await recount(cost);
          return "short";
        }
        if (isUndecided(e) || (e instanceof ApiError && e.code === "price_changed")) throw e;
        return "gone";
      }
      return want.every((c) => taken.includes(c)) ? "bought" : over ? "gone" : "changed";
    },
    // nothing taken yet: the chests wait on the server
    leave: () => void (!taken.length || over || chooseChests("skip", null).catch(() => undefined)),
  };
}

/** Tries bought in the shop of tries, for any of the games. */
export async function buyTries(need: number, paid: () => void): Promise<boolean> {
  const had = triesToPay(), way = await openShop({ need, from: "sale" });
  if (way !== "stars" && way !== "wallet") return false;
  paid();
  const come = await triesCome(need);
  // fewer came than are missing, or none yet (the payment's own plate says it): the next tap asks again
  if (!come) sayShort(need, had);
  return come;
}

export function playShop(sale: Sale): SaleShop {
  let now = sale;
  const count = sale.count ?? 3; // not-look: the server's own number of chests
  const taken = (): readonly number[] => now.taken ?? [];
  return {
    percent: sale.percent, full: sale.price, unit: sale.unit, count, peeks: sale.peeks, exit: backWords().full, taken, topup: buyTries,
    buy: async (chests) => {
      try {
        now = { ...now, ...(await buySale({ ...now, unit: sale.unit }, chests)) };
      } catch (e) {
        if (e instanceof ApiError && e.code === "no_tries") {
          await recount(sale.unit * chests.length);
          return "short";
        }
        // a failure of the server, or another price: the discount stands, the next tap asks again; a refusal: the chests are gone
        if (isUndecided(e) || (e instanceof ApiError && e.code === "price_changed")) throw e;
        return "gone";
      }
      return chests.every((c) => taken().includes(c)) ? "bought" : now.state === "done" ? "gone" : "changed";
    },
    leave: () => void (now.state === "done" || chooseSale("skip", null).catch(() => undefined)),
  };
}

// What the discount's page (sale.ts) asks of the game it was won in: the same page stands over the wheel, «Сапёр» and the reels, and only
// this differs. `playShop`: the discount of the last play, for the wheel and «Сапёр»; the reels have their own (games/reels/saleOver.ts).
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
  /** the way into the secret room is offered with the key */
  rooms: boolean;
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
  leave: () => void | Promise<unknown>;
}

/** One video won (services/games/chests.py): the page of the discount with its first chest free. `play`: the one it was won with, if it is not the last. */
export function giftShop(chests: Chests, { exit, rooms, play }: Pick<SaleShop, "exit"> & Pick<Gift, "rooms"> & { play?: number } = { exit: backWords().full, rooms: true }): SaleShop {
  const unit = chests.price / (chests.count - 1); // the two others are what the server prices
  let taken: readonly number[] = [], over = false;
  // a choice whose answer was lost may be known only now: what the server says is what is shown
  const say = (r: ChestChoice): void => {
    taken = r.taken;
    over = r.rest !== "held";
    gift.sold = r.outcome === "sell";
  };
  const gift: Gift = { sold: false, room: false, rooms, sell: async () => say(await chooseChests("sell", { play })) };
  return {
    percent: 0, full: unit, unit, count: chests.count, peeks: chests.peeks, exit, taken: () => taken, topup: buyTries, gift,
    over: () => over,
    buy: async (want) => {
      const cost = unit * (want.length - (taken.length ? 0 : 1));
      try {
        say(await chooseChests("some", { chests: want, price: cost, play }));
      } catch (e) {
        const code = e instanceof ApiError ? e.code : undefined;
        if (code === "no_tries") {
          await recount(cost);
          return "short";
        }
        // his free chest was taken by a tap whose answer was lost, so these cost more than the page shows: asked for one again, the server only says what is his
        if (code !== "price_changed" || taken.length) throw e;
        say(await chooseChests("one", { chests: want, play }));
      }
      return want.every((c) => taken.includes(c)) ? "bought" : over ? "gone" : "changed";
    },
    // nothing taken yet: the chests wait on the server
    leave: () => !taken.length || over ? undefined : chooseChests("skip", { play }).catch(() => undefined),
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

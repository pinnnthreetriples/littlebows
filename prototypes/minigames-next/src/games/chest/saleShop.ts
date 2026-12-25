// What the discount's page (sale.ts) asks of the game it was won in: the same page stands over the wheel, «Сапёр» and the reels, and only
// this differs. `playShop`: the discount of the last play, for the wheel and «Сапёр»; the reels have their own (scenes/reels.ts).
import { openShop } from "../../screens/sheets";
import { ApiError, isUndecided, type Sale } from "../../services/api";
import { chooseSale, recount, triesCome, triesToPay } from "../../services/game";
import type { Key } from "../../services/i18n";
import type { Purchase } from "../../services/reels";
import { sayShort } from "./common";
import { backWords } from "./from";

export interface SaleShop {
  percent: number;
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
  /** what he did not buy goes back */
  leave: () => void;
}

/** Tries bought in the shop of tries, for any of the games. */
export async function buyTries(need: number, paid: () => void): Promise<boolean> {
  const had = triesToPay(), way = await openShop({ need });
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
      const one = chests.length === 1, action = one ? "one" : now.state === "rest" ? "rest" : "all";
      try {
        now = { ...now, ...(await chooseSale(action, one ? chests[0] : null, sale.unit)) };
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

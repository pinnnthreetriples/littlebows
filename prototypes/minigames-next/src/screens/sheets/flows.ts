// What the sheets do with the server (kept from the first sheets): an invoice, the wait for the wallet, the top-up.
import { sfx } from "../../core/sound";
import { openInvoice, openLink, tg } from "../../core/telegram";
import { wording, type Bill } from "../../services/api";
import { billPaid, buyTries, onWallet, payBegun, settled, topup, watchWallet as watch } from "../../services/game";
import { sceneNow } from "../../services/events";
import { t, type Key } from "../../services/i18n";
import { notice } from "../../ui/notice";
import type { Sheet } from "./base";
import type { PayMethod } from "./payChoice";

export const tk = (k: Key, v?: Record<string, string | number>): string => t(k, v);
/** the server's own message, or the "no connection" line */
export const msg = (e: unknown): string => wording(e);
/** a refusal stands inside the sheet, in red, until the next try (old: the red line between the lines and the button) */
export const refuse = (e: unknown, sheet: Sheet): void => sheet.showError(msg(e));

/** What a payment brings: stars, or so many tries. */
export type Bought = "stars" | number;
const isStars = (what: Bought): what is "stars" => what === "stars";
/** The plates of a payment: it is here (the numbers show it), it is paid and on its way, it is still to be paid. */
export const paid = (what: Bought): void => {
  sfx("money");
  notice(isStars(what) ? "stars" : "tries", tk(isStars(what) ? "topup.paid" : "shop.paid"));
};
const coming = (what: Bought): void => notice("wait", isStars(what) ? tk("topup.coming") : tk("shop.coming", { n: what }));
const later = (what: Bought): void => notice("wait", tk(isStars(what) ? "topup.cryptoLater" : "shop.cryptoLater"));

/** A payment whose end the page has not seen: the state is read again now and each time the page is back, and whichever read
 *  says this very invoice is settled (the home's own too) brings the plate. `slow`: said once when the first reads did not. */
function follow(bill: Pick<Bill, "id">, what: Bought, slow?: () => void): void {
  const end = payBegun();
  let running = false, on = true;
  const changed = (): boolean => settled(bill.id);
  const stop = (): void => {
    on = false;
    off();
    document.removeEventListener("visibilitychange", vis);
    end();
  };
  const look = (): void => {
    if (!on || !changed()) return;
    stop();
    paid(what);
  };
  const run = async (): Promise<void> => {
    if (running) return;
    running = true;
    await watch(() => !on || changed());
    running = false;
    look();
    if (on) slow?.();
    slow = undefined;
  };
  const vis = (): void => {
    if (document.visibilityState === "visible") void run();
  };
  const off = onWallet(look);
  document.addEventListener("visibilitychange", vis);
  void run();
}

/** Opens a Telegram invoice; true when the sheet may close. Paid: the plate says it is on its way, and that it came only once
 * the numbers show it (the server hears of the payment a moment after the page). Pending (Telegram has not confirmed it yet): the plate
 * says «after the payment». The invoice of the separate stars bot that this client would not open
 * here ("failed"), or a client without invoices: the link opens in the chat (old startPayment), the plate says the same. Closed: false. */
export async function pay(url: string, bill: Pick<Bill, "id">, what: Bought): Promise<boolean> {
  const status = await openInvoice(url).finally(payBegun());
  if (status === "paid") {
    billPaid(bill.id);
    coming(what);
    follow(bill, what, () => notice("wait", tk("pay.slow")));
    return true;
  }
  if (status !== "pending" && status !== "failed" && status !== "unsupported") return false;
  if (status !== "pending") openLink(url);
  later(what);
  follow(bill, what);
  return true;
}

/** Buys `n` tries for `price` stars (what the sheet says: the server refuses when they cost more now) by `method` on an open sheet, which
 *  closes once the player has paid (CryptoBot: once its invoice is opened). `from`: the place it is asked for from, when the scene on
 *  screen does not say it. `went`: the player went to pay; `no`: a refusal's words, which stand in the sheet. */
export async function runTries(n: number, sheet: Sheet, method: PayMethod, price: number, from?: string): Promise<{ went: boolean; no?: string }> {
  sheet.busy(true);
  try {
    const r = await buyTries(n, method, price, from ?? sceneNow());
    if (r.url && sheet.isClosed) return { went: false }; // closed before the answer: no invoice comes over another screen
    if (!r.url) paid(n);
    else if (method === "cryptobot") payCrypto(r.url, r, n);
    else if (!(await pay(r.url, r, n))) return { went: false };
    sheet.close();
    return { went: true };
  } catch (e) {
    refuse(e, sheet);
    return { went: false, no: msg(e) };
  } finally {
    sheet.busy(false);
  }
}

/** CryptoBot: paid out of sight. Its link opens in Telegram, the plate says what comes after the payment, and
 * the state is read again when the player is back on the page. */
function payCrypto(url: string, bill: Pick<Bill, "id">, what: Bought): void {
  if (/^https:\/\/t\.me\//.test(url) && tg?.openTelegramLink) tg.openTelegramLink(url);
  else window.open(url, "_blank", "noopener");
  later(what);
  follow(bill, what);
}

/** The pay flow of a top-up of `n` stars by `method` on an open sheet; the sheet closes when it is paid (CryptoBot:
 * when its invoice is opened). `from`: see runTries. True: the player went to pay. */
export async function runTopup(n: number, sheet: Sheet, method: PayMethod, from?: string): Promise<boolean> {
  sheet.busy(true);
  try {
    const r = await topup(n, method, from ?? sceneNow());
    if (r.url && sheet.isClosed) return false; // closed before the answer: no invoice comes over another screen
    if (!r.url) paid("stars");
    else if (method === "cryptobot") payCrypto(r.url, r, "stars");
    else if (!(await pay(r.url, r, "stars"))) return false;
    sheet.close();
    return true;
  } catch (e) {
    refuse(e, sheet);
    return false;
  } finally {
    sheet.busy(false);
  }
}

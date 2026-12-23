// What the sheets do with the server (kept from the first sheets): an invoice, the wait for the wallet, the top-up.
import { openInvoice, openLink, tg } from "../../core/telegram";
import { wording } from "../../services/api";
import { getWallet, payBegun, refresh, topup, watchWallet as watch } from "../../services/game";
import { t, type Key } from "../../services/i18n";
import { notice } from "../../ui/notice";
import type { Sheet } from "./base";

export const tk = (k: Key, v?: Record<string, string | number>): string => t(k, v);
/** the server's own message, or the "no connection" line */
export const msg = (e: unknown): string => wording(e);
/** a refusal stands inside the sheet, in red, until the next try (old: the red line between the lines and the button) */
export const refuse = (e: unknown, sheet: Sheet): void => sheet.showError(msg(e));

/** What a payment brings, and what the plate says of it: come (`paid`), or on its way (`later`). */
export type Bought = "stars" | "tries";
export const paid = (what: Bought): void => notice(what, tk(what === "stars" ? "topup.paid" : "shop.paid"));
const later = (what: Bought): void => notice("wait", tk(what === "stars" ? "topup.cryptoLater" : "shop.cryptoLater"));

/** The payment made outside the page (the invoice opened in the chat): watched now and each time the page is back. */
let outside: (() => void) | null = null;
function watchOutside(changed: () => boolean, what: Bought): void {
  outside?.();
  const end = payBegun();
  let running = false;
  const run = async (): Promise<void> => {
    if (running) return;
    running = true;
    try {
      if (await watch(changed)) {
        stop();
        paid(what);
      }
    } finally {
      running = false;
    }
  };
  const vis = (): void => {
    if (document.visibilityState === "visible") void run();
  };
  const stop = (): void => {
    document.removeEventListener("visibilitychange", vis);
    end();
    if (outside === stop) outside = null;
  };
  outside = stop;
  document.addEventListener("visibilitychange", vis);
  void run();
}

/** Opens a Telegram invoice; true when the sheet may close. Paid: the plate says so now, the wallet is re-read in the
 * background until `changed`. Pending (Telegram has not confirmed it yet): the plate says «after the payment», and that it came only once the
 * wallet shows the payment. The invoice of the separate stars bot that this client would not open
 * here ("failed"), or a client without invoices: the link opens in the chat (old startPayment) and the wallet is watched
 * when the player comes back; the plate comes once the payment shows. Closed: false. */
export async function pay(url: string, changed: () => boolean, what: Bought): Promise<boolean> {
  const status = await openInvoice(url).finally(payBegun());
  if (status === "paid") {
    paid(what);
    void watch(changed);
    return true;
  }
  if (status === "pending") {
    later(what);
    watchOutside(changed, what);
    return true;
  }
  if (status === "failed" || status === "unsupported") {
    openLink(url);
    watchOutside(changed, what);
    return true;
  }
  return false;
}

/** CryptoBot: paid out of sight. Its link opens in Telegram, the plate says what comes after the payment, and
 * the numbers are read again when the player is back on the page. */
export function payCrypto(url: string, what: Bought): void {
  payBegun(); // nothing tells the page of its end
  if (/^https:\/\/t\.me\//.test(url) && tg?.openTelegramLink) tg.openTelegramLink(url);
  else window.open(url, "_blank", "noopener");
  later(what);
  const back = (): void => {
    if (document.visibilityState === "visible") {
      document.removeEventListener("visibilitychange", back);
      void refresh().catch(() => undefined);
    }
  };
  document.addEventListener("visibilitychange", back);
}

/** The pay flow of a top-up of `n` stars by `method` on an open sheet; the sheet closes when it is paid (CryptoBot:
 * when its invoice is opened). True: the player went to pay. */
export async function runTopup(n: number, sheet: Sheet, method: "stars" | "cryptobot" = "stars"): Promise<boolean> {
  sheet.busy(true);
  const was = getWallet().stars;
  try {
    const r = await topup(n, method);
    if (r.url && sheet.isClosed) return false; // closed before the answer: no invoice comes over another screen
    if (!r.url) paid("stars");
    else if (method === "cryptobot") payCrypto(r.url, "stars");
    else if (!(await pay(r.url, () => getWallet().stars > was, "stars"))) return false;
    sheet.close();
    return true;
  } catch (e) {
    refuse(e, sheet);
    return false;
  } finally {
    sheet.busy(false);
  }
}

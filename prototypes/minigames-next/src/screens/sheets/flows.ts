// What the sheets do with the server (kept from the first sheets): an invoice, the wait for the wallet, the top-up.
import { openInvoice, openLink } from "../../core/telegram";
import { wording } from "../../services/api";
import { getWallet, topup, watchWallet as watch } from "../../services/game";
import { t, type Key } from "../../services/i18n";
import { toast } from "../../ui/dom/toast";
import type { Sheet } from "./base";

export const tk = (k: Key, v?: Record<string, string | number>): string => t(k, v);
/** the server's own message, or the "no connection" line */
export const msg = (e: unknown): string => wording(e);
/** a refusal stands inside the sheet, in red, until the next try (old: the red line between the lines and the button) */
export const refuse = (e: unknown, sheet: Sheet): void => sheet.showError(msg(e));

/** The payment made outside the page (the invoice opened in the chat): watched now and each time the page is back. */
let outside: (() => void) | null = null;
function watchOutside(changed: () => boolean, done: string): void {
  outside?.();
  let running = false;
  const run = async (): Promise<void> => {
    if (running) return;
    running = true;
    try {
      if (await watch(changed)) {
        stop();
        toast(done);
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
    if (outside === stop) outside = null;
  };
  outside = stop;
  document.addEventListener("visibilitychange", vis);
  void run();
}

/** Opens a Telegram invoice; true when the sheet may close. Paid (or pending): the toast `done` now, the wallet is
 * re-read in the background until `changed`. The invoice of the separate stars bot that this client would not open
 * here ("failed"), or a client without invoices: the link opens in the chat (old startPayment) and the wallet is watched
 * when the player comes back; the toast comes once the payment shows. Closed: false. */
export async function pay(url: string, changed: () => boolean, done: string): Promise<boolean> {
  const status = await openInvoice(url);
  if (status === "paid" || status === "pending") {
    toast(done);
    void watch(changed);
    return true;
  }
  if (status === "failed" || status === "unsupported") {
    openLink(url);
    watchOutside(changed, done);
    return true;
  }
  return false;
}

/** The pay flow of a top-up of `n` stars on an open sheet; the sheet closes when it is paid. */
export async function runTopup(n: number, sheet: Sheet): Promise<void> {
  sheet.busy(true);
  const was = getWallet().stars;
  try {
    const r = await topup(n);
    if (!r.url) {
      toast(tk("topup.paid"));
      sheet.close();
    } else if (await pay(r.url, () => getWallet().stars !== was, tk("topup.paid"))) sheet.close();
  } catch (e) {
    refuse(e, sheet);
  } finally {
    sheet.busy(false);
  }
}

// What the sheets do with the server (kept from the first sheets): an invoice, the wait for the wallet, the top-up.
import { openInvoice } from "../../core/telegram";
import { ApiError } from "../../services/api";
import { getWallet, refresh, topup } from "../../services/game";
import { num, t, type Key } from "../../services/i18n";
import { toast } from "../../ui/dom/toast";
import type { Sheet } from "./base";

export const tk = (k: Key, v?: Record<string, string | number>): string => t(k, v);
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** the server's own message, or the "no connection" line */
export const msg = (e: unknown): string => (e instanceof ApiError && e.status ? e.message : tk("net.error"));
/** a refusal stands inside the sheet, in red, until the next try (old: the red line between the lines and the button) */
export const refuse = (e: unknown, sheet: Sheet): void => sheet.showError(msg(e));

/** Opens a Telegram invoice; true when paid. Then re-reads the wallet until `changed` (the server settles late). */
export async function pay(url: string, changed: () => boolean): Promise<boolean> {
  const status = await openInvoice(url);
  // a closed or failed invoice says nothing (old openPay: it only resolves false)
  if (status !== "paid") return false;
  const waits = 4, step = 1000;
  for (let i = 0; i < waits; i++) {
    await refresh().catch(() => undefined);
    if (changed()) break;
    await sleep(step);
  }
  return true;
}

/** The pay flow of a top-up of `n` stars on an open sheet; the sheet closes when it is paid. */
export async function runTopup(n: number, sheet: Sheet): Promise<void> {
  sheet.busy(true);
  const was = getWallet().stars;
  try {
    const r = await topup(n);
    if (!r.url || (await pay(r.url, () => getWallet().stars !== was))) {
      toast(tk("topup.done", { n: num(n) }));
      sheet.close();
    }
  } catch (e) {
    refuse(e, sheet);
  } finally {
    sheet.busy(false);
  }
}

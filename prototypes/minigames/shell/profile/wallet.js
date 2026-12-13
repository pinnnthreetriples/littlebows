// The wallet's server calls that net/live.js does not make: top-up and the history of moves; plus the demo rows.
import { UP, OURS } from "../../net/frame.js";
import { tries, call } from "../../net/live.js";

/** Telegram's WebApp object: the one on the highest page of ours, or this page's own (null outside Telegram). Telegram's page
 * above us in Telegram Web is closed to us and never touched. */
export const tg = () => UP.Telegram?.WebApp ?? window.Telegram?.WebApp ?? null;
/** Asks the server for an invoice and opens it in Telegram. Resolves true when the player paid, false when they did not
 * (closed it, or the invoice opened outside the app's own window). Rejects with the server's message (`status` set) or no connection. */
export async function topup(stars) {
  const { url } = await call("/api/wallet/topup", { stars });
  const app = tg();
  if (app?.openInvoice) return new Promise((ok) => app.openInvoice(url, (status) => ok(status === "paid")));
  if (app?.openTelegramLink) app.openTelegramLink(url);
  else (OURS ? UP : window).location.href = url;
  return false;
}
/** The numbers after a payment: the server's answer, or what we had when it does not come. */
export async function refresh(was) {
  const s = await call("/api/state").catch(() => null);
  if (!s) return was;
  return { ...was, stars: s.stars ?? was.stars, keys: s.keys ?? was.keys, tries: tries(s.tries?.balance ?? was.tries), won: s.won_total ?? was.won };
}

const AGO = [
  ["topup", 100, 40],
  ["spin", -25, 95],
  ["win", 60, 96],
  ["spin", -25, 400],
  ["spin", -25, 1300],
  ["topup", 250, 2900],
  ["win", 30, 4300],
  ["spin", -25, 8700],
];
const demo = () => AGO.map(([kind, amount, min], id) => ({ id, kind, amount, at: Date.now() - min * 60000 }));

/** One page of the history, newest first: { items, next }. Real mode with a failing server gives an empty page, never an error. */
export async function loadHistory(before, real, forceEmpty) {
  if (forceEmpty) return { items: [], next: null };
  if (!real) return before ? { items: [], next: null } : { items: demo(), next: null };
  try {
    const r = await call(`/api/wallet/history${before ? `?before=${encodeURIComponent(before)}` : ""}`);
    return { items: r.items ?? [], next: r.next ?? null };
  } catch {
    return { items: [], next: null };
  }
}

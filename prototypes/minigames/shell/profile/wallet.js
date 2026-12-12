// The wallet's two server calls that net/live.js does not make: top-up and the history of moves; plus the demo rows.
const Q = new URLSearchParams(location.search);

/** Telegram's WebApp object, from the top page or ours (null outside Telegram). */
export const tg = () => {
  try {
    return top.Telegram?.WebApp ?? window.Telegram?.WebApp ?? null;
  } catch {
    return window.Telegram?.WebApp ?? null;
  }
};
// the signed sign-in string, taken the same way net/live.js takes it
function initData() {
  if (Q.has("demo")) return "";
  try {
    const d = tg()?.initData;
    if (d) return d;
    const hash = new URLSearchParams(top.location.hash.slice(1)).get("tgWebAppData");
    if (hash) sessionStorage.setItem("lbTma", hash);
  } catch {
    /* a foreign frame above us: only our own storage is left */
  }
  return sessionStorage.getItem("lbTma") || "";
}
async function call(path, body) {
  const r = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `tma ${initData()}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.message || `Ошибка ${r.status}`);
  return data;
}

/** Asks the server for an invoice and opens it in Telegram. Resolves true when the player paid. */
export async function topup(stars) {
  const { url } = await call("/api/wallet/topup", { stars });
  const app = tg();
  if (!app?.openInvoice) throw new Error("Оплата доступна только в Telegram");
  return new Promise((ok) => app.openInvoice(url, (status) => ok(status === "paid")));
}
/** The numbers after a payment: the server's answer, or what we had when it does not come. */
export async function refresh(was) {
  const s = await call("/api/state").catch(() => null);
  if (!s) return was;
  return { ...was, stars: s.stars ?? was.stars, keys: s.keys ?? was.keys, tries: s.tries?.balance ?? was.tries, won: s.won_total ?? was.won };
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

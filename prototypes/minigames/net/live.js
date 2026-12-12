// THE REAL SERVER. Opened inside Telegram, the page plays for real: the tries, the prizes on the sectors and the result
// of every spin come from the bot's server (/api/state, /api/play), which alone decides the prize. Opened anywhere else
// (a browser, a filming script) there is no Telegram sign-in, ON is false and the page keeps its demo numbers.
const Q = new URLSearchParams(location.search);

// Telegram's signed sign-in string: from Telegram's own script on the top page, or from the address it opened us with
function initData() {
  if (Q.has("demo")) return "";
  try {
    const tg = top.Telegram?.WebApp?.initData;
    if (tg) return tg;
    const hash = new URLSearchParams(top.location.hash.slice(1)).get("tgWebAppData");
    if (hash) sessionStorage.setItem("lbTma", hash);
  } catch {
    /* a foreign frame above us: only our own storage is left */
  }
  return sessionStorage.getItem("lbTma") || "";
}
const tma = initData();

async function call(path, body) {
  const ctl = new AbortController(),
    timer = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(path, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `tma ${tma}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctl.signal,
    });
    const data = await r.json().catch(() => null);
    if (!r.ok) throw Object.assign(new Error(data?.message || `Ошибка ${r.status}`), { code: data?.error, status: r.status });
    return data;
  } finally {
    clearTimeout(timer);
  }
}

/** What the server said when the page opened (null: no Telegram, or the server did not answer). */
export const STATE = tma ? await call("/api/state").catch(() => null) : null;
const game = STATE?.games.find((g) => g.kind === "wheel"),
  tier = game?.tiers[0];
/** The wheel's prizes in the order of its sectors, as the server draws them. */
export const PRIZES = tier?.prizes ?? [];
/** The page plays for real: signed in, and the wheel has prizes its eight sectors can show. */
export const ON = PRIZES.length > 0 && PRIZES.length <= 8;
let free = !!game?.free_available;
/** Spins the player has now: the tries they hold plus today's free one. */
export const tries = (balance = STATE?.tries.balance ?? 0) => balance + (free ? 1 : 0);

const uid = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
/** One spin: the server draws the prize. Resolves to its answer plus `index`, the sector to stop on. */
export async function play() {
  const body = { game_id: game.id, tier_id: tier.id, request_id: uid() };
  let res;
  // a lost connection is retried with the same id, so a spin is never played or paid twice
  for (let n = 0; ; n++) {
    try {
      res = await call("/api/play", body);
      break;
    } catch (e) {
      if (e.status || n >= 2) throw e;
    }
  }
  if (res.free) free = false;
  const at = PRIZES.findIndex((p) => p.id === res.prize_id);
  return { ...res, index: at >= 0 ? at : res.params.segment };
}
/** The win has been shown: the bot may now send the prize to the chat. */
export const shown = (res) => call("/api/play/shown", { order_id: res.order_id ?? null, play_id: res.play_id ?? null }).catch(() => {});

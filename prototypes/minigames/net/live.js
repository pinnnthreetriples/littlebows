// THE REAL SERVER. Opened inside Telegram, the page plays for real: the tries, the prizes on the sectors and the result
// of every spin come from the bot's server (/api/state, /api/play), which alone decides the prize. Opened anywhere else
// (a browser, a filming script) there is no Telegram sign-in, ON is false and the page keeps its demo numbers.
const Q = new URLSearchParams(location.search);

// Telegram's signed sign-in string: from Telegram's own script or the address Telegram opened us with, looked for on
// this page and every page of ours above it. In Telegram Web the page above ours is Telegram's own and closed to us.
function initData() {
  if (Q.has("demo")) return "";
  for (let w = window; ; w = w.parent) {
    try {
      const tg = w.Telegram?.WebApp?.initData || new URLSearchParams(w.location.hash.slice(1)).get("tgWebAppData");
      if (tg) {
        sessionStorage.setItem("lbTma", tg);
        return tg;
      }
    } catch {
      break; // a foreign page above us
    }
    if (w === w.parent) break;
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
/** The wheel's 8 sectors in the order of their `index` ({ index, videos, tries, discount, name, price_cents, chance, rarity,
 * prize_ids }): prizes with the same content share one. Empty when the server does not send them (older server). */
export const SECTORS = tier?.sectors?.length === 8 ? [...tier.sectors].sort((a, b) => a.index - b.index) : [];
/** What the wheel is drawn from: the sectors when the server sends them, else its prizes (at most 8). */
export const WHEEL = SECTORS.length ? SECTORS : PRIZES;
/** The star wheel of the secret room: its sectors in order, { id, stars } (stars 0 = an empty sector). */
export const ROOM = STATE?.room?.prizes ?? [];
/** The page plays for real: signed in, and the wheel has prizes its eight sectors can show. */
export const ON = WHEEL.length > 0 && WHEEL.length <= 8;
export let free = !!game?.free_available;
/** Spins the player has now: the tries they hold plus today's free one. */
export const tries = (balance = STATE?.tries.balance ?? 0) => balance + (free ? 1 : 0);

const uid = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
// a lost connection is retried with the same id, so a spin is never played or paid twice
async function once(path, body) {
  for (let n = 0; ; n++) {
    try {
      return await call(path, body);
    } catch (e) {
      if (e.status || n >= 2) throw e;
    }
  }
}
let won = null;
/** The answer of the last play: what the player won, as the server counted it (null before the first spin). */
export const lastWon = () => won;
/** One spin: the server draws the prize. Resolves to its answer plus `index`, the sector to stop on. A prize of videos comes
 * held (`held`, `cards`): the videos wait for the player's choice (choose) and the bot sends nothing until then. `pay` "stars": with no
 * try left the play costs `spin_price` game stars (the answer's `stars_balance` is what is left); errors "no_tries" / "no_stars". */
export async function play(pay) {
  const res = await once("/api/play", { game_id: game.id, tier_id: tier.id, request_id: uid(), deck: true, ...(pay ? { pay } : {}) });
  if (res.free) free = false;
  won = res;
  // sectors: the play's own `sector`; a play without one stops on the sector that holds its prize
  const at = SECTORS.length
    ? SECTORS.findIndex((s) => ((res.sector ?? null) === null ? s.prize_ids.includes(res.prize_id) : s.index === res.sector))
    : PRIZES.findIndex((p) => p.id === res.prize_id);
  return { ...res, index: at >= 0 ? at : res.params.segment };
}
/** A link to pay for `count` tries by `method` ("stars", "cryptobot"): resolves to { url, method }; the tries come after the payment. */
export const buyTries = (count, method) => call("/api/tries/buy", { count, method });
/** The numbers after a payment, from the server: { stars, tries } (tries = bought and won ones plus today's free one). */
export async function refreshState() {
  const s = await call("/api/state");
  free = !!s.games?.find((g) => g.kind === "wheel")?.free_available;
  return { stars: s.stars ?? 0, tries: tries(s.tries?.balance ?? 0) };
}
/** The win has been shown: the bot may now send the prize to the chat. */
export const shown = (res) => call("/api/play/shown", { order_id: res.order_id ?? null, play_id: res.play_id ?? null }).catch(() => {});
/** The last play, or null; a play whose videos still wait for the player's choice has `held: true` and `cards: [{ id, name }]`. */
export const lastPlay = () => (tma ? call("/api/plays/last").catch(() => null) : Promise.resolve(null));
/** The player has decided every card of a held play: `sell` = the ids sold (one key each); the rest go to the chat. Resolves to { keys, sold, kept }. */
export const choose = (playId, sell) => call("/api/play/choose", { play_id: playId, sell });
/** One spin of the star wheel, for a key. Resolves to { spin_id, prize_id, index, stars, keys, stars_balance }; no key: rejects with code "no_keys". */
export const roomSpin = () => once("/api/room/spin", { request_id: uid() });
/** A play that was left held (the page was closed in the middle of a deck) opens its deck again at `url`. */
export const reopenDeck = (url) => ON && lastPlay().then((p) => p?.held && (location.href = url));
/** A word on the screen when the server would not answer: its own message, or that there is no connection. */
export function say(e) {
  const n = document.createElement("div");
  n.className = "netmsg";
  n.textContent = e.status ? e.message : "Нет связи. Попробуйте ещё раз";
  document.body.appendChild(n);
  setTimeout(() => n.remove(), 3200);
}

// THE REAL SERVER. The page plays for real: the tries, the prizes on the sectors and the result of every spin come from the
// bot's server (/api/state, /api/play), which alone decides the prize. If the state does not come, the page stops on the "no
// connection" screen until it does (net/down.js). The demo (net/mode.js: ?demo, or localhost without a sign-in) keeps its demo numbers.
import { TMA as tma, DEMO } from "./mode.js";
import { needed } from "./down.js";
import "./fresh.js"; // every page that plays is loaded again when the browser brings it back from its memory
import { OURS } from "./frame.js";
import "./hop.js"; // leaving a page leaves a mark, and the pages the player goes to next are warmed up
export { DEMO };

// HANDED FROM PAGE TO PAGE. The newest /api/state answer and the play that is held for a deck wait in sessionStorage, so the next page of ours
// paints at once instead of waiting for the network; a fresh request always follows (below), and anything that changes the server (every POST)
// wipes both copies before it goes and after it has answered, so a balance from before a spin, a purchase or a deck is never painted.
const KEEP = "lbState",
  HELD = "lbHeld",
  FRESH = 60000;
let epoch = 0; // counts the wipes: an answer that was asked for before a wipe is never stored after it
const put = (k, v, t = Date.now()) => {
    try {
      sessionStorage.setItem(k, JSON.stringify({ t, v }));
    } catch {
      /* storage closed or full: the next page asks the server, as it always did */
    }
  },
  take = (k, age = FRESH) => {
    try {
      const o = JSON.parse(sessionStorage.getItem(k));
      return o && Date.now() - o.t < age ? o.v : null;
    } catch {
      return null;
    }
  },
  takeOnce = (k, age) => {
    const v = take(k, age);
    try {
      sessionStorage.removeItem(k);
    } catch {
      /* nothing was kept */
    }
    return v;
  },
  wipe = (...keys) => {
    epoch++;
    try {
      for (const k of keys) sessionStorage.removeItem(k);
    } catch {
      /* nothing was kept */
    }
  };
// POSTs that only make a payment link (nothing has changed yet) and the "shown" note do not need the state asked again afterwards
const LINKS = ["/api/tries/buy", "/api/wallet/topup", "/api/play/shown"];

/** One call to the server, with the player's sign-in; rejects with `status`/`code` when the server answers an error, without when it does not answer. */
export async function call(path, body) {
  const ctl = new AbortController(),
    timer = setTimeout(() => ctl.abort(), 10000);
  if (body) wipe(KEEP, ...(path === "/api/play/shown" ? [] : [HELD])); // the deck still needs its held play when the win has only been shown
  const asked = !body && path === "/api/state" ? { e: epoch, t: Date.now() } : null;
  try {
    const r = await fetch(path, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `tma ${tma}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctl.signal,
    });
    const data = await r.json().catch(() => null);
    if (!r.ok) throw Object.assign(new Error(data?.message || `Ошибка ${r.status}`), { code: data?.error, status: r.status });
    if (asked && data && asked.e === epoch) put(KEEP, data, asked.t); // kept with the time it was ASKED, not the time it came
    return data;
  } finally {
    clearTimeout(timer);
    if (body) {
      wipe(KEEP, ...(path === "/api/play/shown" ? [] : [HELD]));
      // the server has settled: a fresh copy is kept for the next page (not after a mere payment link: the money has not moved yet)
      if (!LINKS.includes(path)) setTimeout(() => call("/api/state").catch(() => {}), 300);
    }
  }
}

const STAR = new URLSearchParams(location.search).get("set") === "star";
// the wheel draws 4 to 12 sectors (wheel/config.js clamps the same way)
const MAX = 12,
  MIN = 4;
const sectorsOf = (t) => (t?.sectors?.length >= MIN && t.sectors.length <= MAX ? [...t.sectors].sort((a, b) => a.index - b.index) : []);
// a state the page can play from: the wheel has prizes its sectors can show (and the star wheel its own, when the page is the room's)
const playable = (s) => {
  const t = s?.games?.find((g) => g.kind === "wheel")?.tiers?.[0],
    n = sectorsOf(t).length || (t?.prizes ?? []).length,
    r = s?.room?.prizes?.length ?? 0;
  if (!n || n > MAX || (STAR && (!r || r > MAX))) throw new Error("state");
  return s;
};
// THE HOME AND ITS WHEEL ASK ONCE. The home page keeps its latest /api/state answer (a promise and its age) on a handle that is not
// enumerable and not an assignment (nothing but this file reads it). The wheel in the home's frame (?home) takes that answer instead of
// asking again: awaiting the promise works whether the frame starts before or after the answer has come. refreshState below puts the
// newest answer on the handle, so a wheel page rebuilt after the game gets fresh numbers; an answer older than 30 s is never reused.
const HOME = new URLSearchParams(location.search).has("home"),
  publish = (p) => Object.defineProperty(window, "__lbState", { value: { p, t: Date.now() }, configurable: true });
const fromHome = () => {
  if (!HOME || !OURS) return null;
  try {
    const h = window.parent.__lbState; // the page above may be Telegram's (closed to us) or have no handle: then we ask for ourselves
    return h && Date.now() - h.t < 30000 ? h.p.then(playable) : null;
  } catch {
    return null;
  }
};
const ask = () => needed(() => call("/api/state").then(playable));
// a page reached from another page of ours paints from the copy that page kept (up to 60 s old); the frame of the home takes the home's answer instead
const keptCopy = () => {
    try {
      return playable(take(KEEP));
    } catch {
      return null; // none, too old, or not one this page can play from
    }
  },
  kept = DEMO || HOME ? null : keptCopy(),
  first = DEMO ? null : (fromHome()?.catch(ask) ?? (kept ? Promise.resolve(kept) : ask()));
if (first) publish(first);
// ...and asks the server at once. If the numbers it hears differ from the ones painted (the state changed somewhere else), the page that has
// a subscriber (onFresh below) is told and brings its numbers up to date in place, when it is calm; only a page with none loads again, now from
// the fresh copy that this very answer has stored (once only, and never after this page has made a move of its own). A page in a frame of the
// home must never boot again in the middle of a slide, which is why the home, the profile and the wheel all subscribe.
// once the player has touched this page it never loads itself again because of a stale copy
let touched = false;
for (const t of ["pointerdown", "keydown", "touchstart"]) addEventListener(t, () => (touched = true), { capture: true, passive: true, once: true });
const fresh = [];
/** `fn(state)` is called (once, at most) when the answer the page painted from its stored copy turns out stale: the page updates itself in place,
 * at a calm moment of its own choosing (the call may come in the middle of an animation). `state` is the server's /api/state answer. */
export const onFresh = (fn) => fresh.push(fn);
const sig = (s) => JSON.stringify([s.stars, s.keys, s.tries?.balance, s.won_total, s.games?.find((g) => g.kind === "wheel")?.free_available]);
if (kept)
  call("/api/state")
    .then((s) => {
      let again = 0;
      try {
        again = +sessionStorage.getItem("lbReload");
      } catch {
        again = Date.now(); // storage closed: never reload on a guess
      }
      if (sig(s) === sig(kept) || epoch !== 0) return;
      // the wheel's own prizes and sectors are not something a subscriber can redraw: a page whose wheel changed loads again
      const shape = (x) => {
        const t = x.games?.find((g) => g.kind === "wheel")?.tiers?.[0];
        return JSON.stringify([t?.prizes?.map((p) => p.id), t?.sectors?.map((c) => [c.index, c.prize_ids])]);
      };
      if (fresh.length && shape(s) === shape(kept)) {
        free = !!s.games?.find((g) => g.kind === "wheel")?.free_available;
        for (const fn of fresh) fn(s);
        return;
      }
      if (touched || Date.now() - again < 5000) return;
      try {
        sessionStorage.setItem("lbReload", String(Date.now()));
      } catch {
        return;
      }
      location.reload();
    })
    .catch(() => {});
/** What the server said when the page opened; null only in the demo. A page of the real game does not start without it. */
export const STATE = DEMO ? null : await first;
const game = STATE?.games.find((g) => g.kind === "wheel"),
  tier = game?.tiers[0];
/** The wheel's prizes in the order of its sectors, as the server draws them. */
export const PRIZES = tier?.prizes ?? [];
/** The wheel's 4 to 12 sectors in the order of their `index` ({ index, videos, tries, discount, name, price_cents, chance, rarity,
 * prize_ids }): prizes with the same content share one. Empty when the server does not send them (older server). */
export const SECTORS = sectorsOf(tier);
/** What the wheel is drawn from: the sectors when the server sends them, else its prizes (at most 12). */
export const WHEEL = SECTORS.length ? SECTORS : PRIZES;
/** The star wheel of the secret room: its sectors in order, { id, stars } (stars 0 = an empty sector). */
export const ROOM = STATE?.room?.prizes ?? [];
/** The page plays for real (everything but the demo). */
export const ON = !DEMO;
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
const heard = [];
/** `fn(answer)` is called when a spin's answer arrives (the prize is known, the wheel has not begun to turn yet). */
export const onAnswer = (fn) => heard.push(fn);
/** The answer of the last play: what the player won, as the server counted it (null before the first spin). */
export const lastWon = () => won;
/** One spin: the server draws the prize. Resolves to its answer plus `index`, the sector to stop on. A prize of videos comes
 * held (`held`, `cards`): the videos wait for the player's choice (choose) and the bot sends nothing until then. `pay` "stars": with no
 * try left the play costs `spin_price` game stars (the answer's `stars_balance` is what is left); errors "no_tries" / "no_stars". */
export async function play(pay) {
  const res = await once("/api/play", { game_id: game.id, tier_id: tier.id, request_id: uid(), deck: true, ...(pay ? { pay } : {}) });
  if (res.free) free = false;
  won = res;
  if (res.held && res.cards?.length) put(HELD, res); // the deck page opens from it at once (lastPlay below)
  // sectors: the play's own `sector`; a play without one stops on the sector that holds its prize
  const at = SECTORS.length
    ? SECTORS.findIndex((s) => ((res.sector ?? null) === null ? s.prize_ids.includes(res.prize_id) : s.index === res.sector))
    : PRIZES.findIndex((p) => p.id === res.prize_id);
  const out = { ...res, index: at >= 0 ? at : res.params.segment };
  for (const fn of heard) fn(out);
  return out;
}
/** A link to pay for `count` tries by `method` ("stars", "cryptobot"): resolves to { url, method }; the tries come after the payment. */
export const buyTries = (count, method) => call("/api/tries/buy", { count, method });
/** The numbers after a payment, from the server: { stars, tries } (tries = bought and won ones plus today's free one). */
export async function refreshState() {
  const p = call("/api/state");
  publish(p); // the home's wheel page rebuilt after the game asks the handle: it must get this answer, not the first one
  const s = await p;
  free = !!s.games?.find((g) => g.kind === "wheel")?.free_available;
  return { stars: s.stars ?? 0, tries: tries(s.tries?.balance ?? 0) };
}
/** The win has been shown: the bot may now send the prize to the chat. */
export const shown = (res) => call("/api/play/shown", { order_id: res.order_id ?? null, play_id: res.play_id ?? null }).catch(() => {});
/** The last play, or null; a play whose videos still wait for the player's choice has `held: true` and `cards: [{ id, name }]`.
 * `must`: the page cannot go on without the answer (the deck): it stops on the "no connection" screen until the answer comes. */
export const lastPlay = (must = false) => {
  if (DEMO) return Promise.resolve(null);
  // A deck may open without asking only for the play THIS session's own spin has just got from the server (play() stored it), when it is
  // younger than 30 s, and only once: it is taken out of the storage as it is used. Anything else waits for the server's answer, as ever; the
  // page never paints from a guessed play and never loads itself again because the guess was wrong.
  const held = must ? takeOnce(HELD, 30000) : null;
  if (held) return Promise.resolve(held);
  return must ? needed(() => call("/api/plays/last")) : call("/api/plays/last").catch(() => null);
};
/** The player has decided every card of a held play: `sell` = the ids sold (one key each); the rest go to the chat. Resolves to { keys, sold, kept }. */
export const choose = (playId, sell) => call("/api/play/choose", { play_id: playId, sell });
/** One spin of the star wheel, for a key. Resolves to { spin_id, prize_id, index, stars, keys, stars_balance }; no key: rejects with code "no_keys". */
export const roomSpin = () => once("/api/room/spin", { request_id: uid() });
/** A play that was left held (the page was closed in the middle of a deck) opens its deck again at `url`. */
export const reopenDeck = (url) => ON && lastPlay().then((p) => p?.held && location.replace(url));
/** A word on the screen when the server would not answer: its own message, or that there is no connection. */
export function say(e) {
  const n = document.createElement("div");
  n.className = "netmsg";
  n.textContent = e.status ? e.message : "Нет связи. Попробуйте ещё раз";
  document.body.appendChild(n);
  setTimeout(() => n.remove(), 3200);
}

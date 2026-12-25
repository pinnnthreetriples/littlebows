// The server link: the endpoints are in docs/old-api.md, the sign-in header in session.ts. Every call has a 10 s
// timeout; a spin is re-sent with the same request_id on a network error (the server answers a repeat with the
// original). Errors carry `.code` (no_tries, no_stars, no_keys, notice, unauthorized…) and `.status`.
import { initData } from "../core/telegram";
import { t } from "./i18n";
import { retryable, undecided, withRetry } from "./retry";
import { authorization, endSession, session } from "./session";

export class ApiError extends Error {
  /** the message is the server's own words (not a stand-in for a missing one) */
  said: boolean;
  constructor(message: string, public code?: string, public status?: number) {
    super(message);
    this.said = status !== undefined && message !== "network";
  }
}

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.hostname.endsWith(".localhost");
const params = new URLSearchParams(location.search);
if (params.has("demo") && import.meta.env.MODE !== "bot") sessionStorage.setItem("lbDemo", "1");
/** The bot's own build (`npm run build:bot`, mode "bot") has no demo at all: it always talks to the server. */
const NO_DEMO = import.meta.env.MODE === "bot";
/** Demo: no server at all. Asked with ?demo, or a local page without Telegram data. */
export const DEMO = !NO_DEMO && (params.has("demo") || (!initData() && !session() && (LOCAL || sessionStorage.getItem("lbDemo") === "1")));
/** Developer switches, only in demo (?to=3 lands on sector 3, ?show=2 opens its window, ?n=12 sectors…). */
export const dev = (name: string): string | null => (DEMO ? params.get(name) : null);
/** A look to choose from in the demo (`?sapBg=1|2|3`): the number asked for, `fallback` when it is none of
 *  `0 … most` and outside the demo. */
export function variant(name: string, fallback: number, most: number): number {
  const v = dev(name);
  if (v === null) return fallback;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= most ? n : fallback;
}

/** Where the API lives: the same site. */
const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? "/";
/** The address of a path of the server (`/api/…`, `/report`). */
export const apiUrl = (path: string): string => BASE.replace(/\/$/, "") + path;

/** What ends the game for this session: the owner's switch is off (404) or the sign-in is gone (401), or the player himself was
 * blocked (403 `blocked`, in the server's words). The owner's
 * editor (/api/admin/) answers these for its own reasons and is left out. */
export type Fatal = "off" | "auth" | "said";
let onFatal: ((kind: Fatal, e: unknown) => void) | null = null;
export const setFatalHandler = (fn: (kind: Fatal, e: unknown) => void): void => void (onFatal = fn);

/** What the server was asked to change and has not answered yet, a paid action with its repeats. */
const writing = new Set<Promise<unknown>>();
function written<T>(p: Promise<T>): Promise<T> {
  const end = (): void => void writing.delete(p);
  writing.add(p);
  p.then(end, end);
  return p;
}
/** All of it is answered, and the page has taken the answers. */
export async function writesDone(): Promise<void> {
  while (writing.size) {
    await Promise.allSettled(writing);
    await new Promise((r) => setTimeout(r));
  }
}

/** Something of it is not answered yet. */
export const writesOnWay = (): boolean => writing.size > 0;

/** The build of the game the server serves now, as its last answer named it ("": none has; webapp/next_game.py). */
let served = "";
export const servedBuild = (): string => served;

export function call<T>(path: string, body?: unknown, method?: string): Promise<T> {
  const p = ask<T>(path, body, method);
  return (method ?? (body === undefined ? "GET" : "POST")) === "GET" ? p : written(p);
}
async function ask<T>(path: string, body?: unknown, method?: string): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10_000);
  try {
    const r = await fetch(apiUrl(path), {
      method: method ?? (body === undefined ? "GET" : "POST"),
      headers: { Authorization: authorization(), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctl.signal,
    });
    served = r.headers.get("X-Game-Build") ?? served;
    let read = true;
    const data = await r.json().catch(() => {
      read = false;
      return null;
    });
    // 200 with a body that is no JSON (cut on the way): no answer at all, the same request may be sent again
    if (r.ok && !read) throw new ApiError("network", "network");
    if (!r.ok) {
      // no message of the server's own (a proxy's page, a crash): the player is told about the connection, never «Error 502»
      const said = typeof data?.message === "string" && data.message ? data.message : "";
      const e = new ApiError(said || "network", data?.error ?? (said ? undefined : "network"), r.status);
      e.said = !!said;
      if (r.status === 401) endSession();
      const end: Fatal | null = r.status === 404 ? "off" : r.status === 401 ? "auth" : r.status === 403 && e.code === "blocked" ? "said" : null;
      if (end && !path.startsWith("/api/admin/")) onFatal?.(end, e);
      throw e;
    }
    return data as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError("network", "network");
  } finally {
    clearTimeout(timer);
  }
}

/** The player's own Telegram photo, which the server fetches through the bot (webapp/photo.py: the page may show no
 *  pictures from other sites); null when there is none or it did not come. Not through `call`: its 404 would end the game. */
export async function photo(): Promise<ImageBitmap | null> {
  try {
    const r = await fetch(apiUrl("/api/photo"), { headers: { Authorization: authorization() } });
    return r.status === 200 ? await createImageBitmap(await r.blob()) : null;
  } catch {
    return null;
  }
}

/** A failure the same request may be sent again for: no answer, or 502/503/504 from the proxy. */
export const isRetryable = (e: unknown): boolean => e instanceof ApiError && e.code !== "busy" && retryable(e.status);

/** A failure after which the server may have done the action all the same (retry.ts `undecided`). */
export const isUndecided = (e: unknown): boolean => e instanceof ApiError && e.code !== "busy" && undecided(e.status);

/** Why a failure stops the game (ui/dom/down.ts says it): no connection, nothing to win now, the game switched off,
 * the sign-in gone, a refusal in the server's words, or anything else that broke the start. */
export type FailKind = "net" | "empty" | "off" | "auth" | "boot" | "said";
export function failKind(e: unknown): FailKind {
  if (!(e instanceof ApiError)) return "boot";
  if (e.code === "empty") return "empty";
  if (e.status === 401) return "auth";
  if (e.status === 404) return "off";
  if (isRetryable(e) || (e.status !== undefined && e.status >= 500)) return "net";
  return e.said ? "said" : "boot";
}

/** What the player reads about a failure: the server's own words (a refusal), else the "no connection" line. */
export function wording(e: unknown): string {
  return e instanceof ApiError && e.said && !isRetryable(e) ? e.message : t("net.error");
}

/** A paid action: the SAME body is sent again after ~1.5 s and ~3.5 s while there is no answer (or 502/503/504);
 * any other answer of the server is final. */
export function once<T>(path: string, body: unknown): Promise<T> {
  return written(withRetry(() => call<T>(path, body), isRetryable));
}

export const requestId = (): string =>
  crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

// ---- shapes ----
/** `coupon`: a discount that comes as the 24-hour coupon, not as the three chests of the sale (services/games/sale.py) */
export interface ServerPrize { id: number; videos: number; tries: number; discount: number; coupon?: boolean; name: string; price_cents: number; chance?: number; rarity: number }
export interface ServerSector extends Omit<ServerPrize, "id"> { index: number; prize_ids: number[] }
export interface TelegramOnly { url: string; support_url?: string }
/** A pack of tries: `was_stars` is what as many single tries cost (an older bot sends none). */
export interface ServerPack { count: number; cents: number; stars: number; was_stars?: number; /** the price in the game's own stars */ wallet_stars?: number }
export interface ServerState {
  games: { id: number; kind: string; free_available: boolean; free_resets_in?: number; tiers: { id: number; prizes: ServerPrize[]; sectors: ServerSector[] }[] }[];
  /** the day's free try, one for all the games: also here, for «Барабаны» are not in `games` (an older bot does not send it) */
  free_available?: boolean; free_resets_in?: number;
  tries: { balance: number; price_stars?: number; packs: ServerPack[]; methods: string[] };
  keys: number; stars: number; won_total: number;
  telegram_only?: TelegramOnly;
  /** The two accounts (owner 2026-12-19; an older server does not send them): `play` — topped up and free stars (they
   *  play, never staked or taken out); `out` — won in the games, the staking's income and a stake come back (taken out
   *  by the withdrawal's window). `stars` stays their sum. An answer that tells `stars_balance` alone is split by the
   *  same rule the server keeps (services/game/wallet.ts `setTotal`). */
  wallet?: { play: number; out: number };
  room: { prizes: { id: number; stars: number }[] };
  spin_price?: number;
  /** what the top-up of stars sells; null: it is closed (the bot's setting `game_topup_enabled`), the stars are only won and taken out */
  topup: { packs: number[]; min?: number; max?: number } | null;
  /** the editor's switch: the player is the owner */
  admin?: boolean;
  /** the player's language in the bot */
  lang?: string;
  /** the player's first name in the bot (may be missing or empty) */
  name?: string;
  /** the player's own discount while it lasts (null: none) */
  offer: ServerOffer | null;
  /** the latest wins of other players, newest first (the home's ticker); older servers and the game switched off leave it out */
  wins_feed?: ServerWin[];
  /** the withdrawal of stars: its window (older servers leave it out) */
  withdraw?: ServerWithdraw;
  /** the gifts for the stars spent (older servers leave them out: the home shows no such cards) */
  gifts?: ServerGifts;
  /** the player's last invoices that are paid and given, newest first (services/games/view.py) */
  settled?: number[];
  /** the server takes the game's error reports (SENTRY_GAME_DSN set; services/errors.ts) */
  reports?: boolean;
  /** the server takes the game's analytics events (POSTHOG_KEY set; services/events.ts) */
  events?: boolean;
  /** «Барабаны» are open to this player (older servers leave both out) */
  reels?: boolean;
  /** a prize won in «Барабаны» waits for his answer, open or not */
  reels_waits?: boolean;
  /** «Барабаны» are closed to the players and open to this admin alone */
  reels_preview?: boolean;
}
export type GiftKind = "super" | "full";
export type GiftState = "save" | "ready" | "taken";
/** A gift for the stars spent in the games (services/games/gifts.py): its `goal` in stars, `count` videos of «super» (else 0),
 *  `url` of the archive once «full» is taken. */
export interface ServerGift { kind: GiftKind; goal: number; count: number; state: GiftState; url: string | null }
export interface ServerGifts { spent: number; items: ServerGift[] }
export type WithdrawState = "none" | "run" | "ready";
/** The window of the withdrawal: its state, seconds `left` until it opens, the owner's `days` and `min`, the stars that can be
 *  taken out now (`available`, the whole balance when ready), `ask`: the last day's window is still to be shown. */
export interface ServerWithdraw { state: WithdrawState; left: number; days: number; min: number; available: number; ask: boolean; need_deposit?: boolean; wager_left?: number; pending?: number }
/** One line of the winners feed: `who` is masked by the server ("А***", or empty), `n` is the amount of `kind`. */
export interface ServerWin { who: string; kind: "videos" | "tries" | "discount" | "stars" | "keys"; n: number }
/** The player's own discount (services/game_discount_offer.py `offer_json`): the one the next purchase gets — the newbie's
 * or one won in a game, the biggest, of equal ones the one that ends first. `left`: seconds from the answer; `scope`: what
 * it is for ("video": the regular videos; the new game's field). */
export interface ServerOffer {
  percent: number; left: number; scope?: string;
  /** a won discount's counts with their prices as strings: "400⭐" for `was` (the price before the discount) in stars, "$3.99" where
   * Stars do not pay; the only place the server states a video's price in stars to the game */
  options?: { count: number; price: string; was: string; hot?: boolean }[];
  /** the newbie's discount instead (services/newbie_offer.py `offer_json`): its pack of `count` videos and the pack's
   * price before the discount in stars (0: Stars do not pay) and cents; it has no `options` */
  pack?: { count: number; stars: number; cents: number };
  /** opens the bot on its videos («»: the bot's name was not known) */
  videos_url?: string;
}
export interface Play {
  /** `prize_id`: null in «Барабаны», whose prizes are not the wheel's */
  play_id: number; prize_id: number | null; game_id: number; order_id: number | null; videos: number; won_tries: number; discount: number;
  /** the discount came as the 24-hour coupon (the sector's own kind, or the chests could not be offered) */
  coupon?: boolean;
  /** the chests of a «Скидка» sector while they are offered (services/games/sale.py) */
  sale?: Sale;
  product_name: string; price_cents: number; free: boolean;
  /** the videos' shop price in stars (0: none, the dollars are shown); older servers leave it out */
  price_stars?: number; tries: number; rarity: number; params?: { segment?: number; /** «Сапёр»: the sectors the hats show, in order (the last of a bomb is its «Пусто») */ reveal?: number[]; bomb?: boolean };
  sector: number | null; stars_balance: number; held?: boolean;
  /** the stars spent on plays in all, this one too (services/games/gifts.py); older servers leave it out */
  gifts_spent?: number;
  /** `peek`: the address of the video's blurred piece (a frame sheet the bot cut from it), null: none (games/chest/peek.ts) */
  cards?: { id: number; name: string; peek?: string | null }[];
  /** the newbie's three closed chests instead of the cards (the server says nothing of what they hold) */
  chests?: Chests;
  /** the gift of the daily streak that came with the play, and the days in a row it is for (services/games/streak.py) */
  streak_gift?: ServerStreakGift | null; streak_days?: number;
  /** the keys the player has now, a gift's key too */
  keys?: number;
  /** the player's discount after a play that won one (or ended the newbie's scenario); null after any other play */
  offer: ServerOffer | null;
  /** a spin of «Барабаны» (/api/reels/spin and the `waits` of /api/reels) */
  reels?: PlayReels;
  /** as RoomSpin has them: stars won in «Барабаны» start the window too */
  withdraw?: ServerWithdraw; opened_now?: boolean;
}
export type ReelsKind = "empty" | "stars" | "videos" | "tries" | "discount" | "coupon";
/** What a spin of «Барабаны» showed. `grid`: four rows of four symbols by the server's own names (services/reels/map.ts draws them);
 *  `lines`: the row on each reel and how many from the first one are alike (3 or 4); `paid`: for a bought ticket, `ticket`: which one it
 *  was, `cost`: the stars it had cost. `gears`: a round of «Лови шестерёнки» came after it (`offered`), how many caught gears it was made
 *  with (null: none were sent), whether they brought the prize, and `next` as `gears_next` of ServerReels. */
export interface PlayReels {
  grid: string[][]; lines: { path: number[]; n: number }[]; kind: ReelsKind; amount: number;
  paid: boolean; ticket: "free" | "bonus" | "bought"; cost: number;
  gears: { offered: boolean; used: number | null; added: boolean; next?: number | null };
}
/** GET /api/reels. `prizes`: what can be won and how often by a free and by a bought ticket (0..1); `waits`: the spins whose videos or
 *  chests wait for the player's answer, oldest first; `gears`: a round that was offered (`round`: the play it came after) and not used yet,
 *  of `all` gears, each worth `step` per cent; `gears_next`: how many spins at least until a round may be offered (1: the next one may bring it;
 *  null: they are switched off); `last`: the request_id of the player's newest spin (null: none yet). An older server says neither of the two.
 *  Closed (`open: false`): only the `waits` and `last` are told. */
export interface ServerReels {
  open: boolean;
  prizes: { kind: ReelsKind; amount: number; symbol: string; length: number; rows: number; free: number; bought: number }[];
  choice_seconds: number; waits: Play[]; gears: { round: number; all: number; step: number } | null;
  gears_next?: number | null; last?: string | null;
}
/** Why a spin of «Барабаны» was refused, nothing spent (`ApiError.code`): `reels_off` closed to this player, `nothing_to_win` no prize can be
 *  given now, `too_often` within half a second, `gears_gone` the round of the caught gears is not his to use any more. */
export type ReelsRefusal = "no_tries" | "no_stars" | "price_changed" | "reels_off" | "nothing_to_win" | "too_often" | "gears_gone";
/** `peeks`: the addresses of the blurred pieces of the videos the three chests hold, in order, "" for a video without one;
 * none while the owner's switch «Предпоказ видео» is off (games/chest/peek.ts). `price`: the tries the two others of the three
 * cost, the first one is free (services/games/video_price.py) */
export interface Chests { count: number; price: number; left: number; peeks?: string[] }
/** the newbie's choice: «one» (a chest for free), «all» (the three: one free, two for tries), «sell» (a key), «late» (time ran out) */
/** `rest`: «ЗАБРАТЬ ВСЕ» after the free chest (services/games/chest_rest.py): "held" while offered, "taken" once bought,
 * "gone" once declined or over; null: not offered */
export interface ChestAnswer { outcome: "one" | "all" | "sell" | "late"; chest: number | null; keys: number; tries: number; offer?: ServerOffer | null; rest?: "held" | "taken" | "gone" | null }
/** The three chests of a «Скидка» sector (services/games/sale.py `answer`): `percent` off the `price` of a video in
 * tries makes `unit`. `state`: "held" while all three are offered, "rest" after one was bought (the other two are), "done"
 * once over; `chest` the one bought, `bought` how many. `peeks` (only with the play): the pieces in the chests' order. */
export interface Sale {
  percent: number; price: number; unit: number; state: "held" | "rest" | "done"; chest: number | null; bought: number;
  /** the chests bought so far (any one, in any order); `peeks[n]` is chest n's piece ("" once bought) */
  taken?: number[]; count?: number; peeks?: string[];
  /** what is left after a purchase that was paid with tries (without the day's free one) */
  tries?: number;
}
/** «some»: several chests at once (`chests`), all of them or none; only «Барабаны» ask for it */
export type SaleAction = "one" | "all" | "rest" | "skip" | "some";
/** `withdraw`, `opened_now`: as /api/room/enter answers them (the spin starts the window when the entry's own request was lost) */
export interface RoomSpin { spin_id: number; prize_id: number; index: number; stars: number; keys: number; stars_balance: number; withdraw?: ServerWithdraw; opened_now?: boolean }
/** `amount`: tries, stars, keys or percent; `left`: the seconds a coupon has */
/** The link of an invoice and its number. No `url`: what was bought is here (the demo; a promo code that takes the whole price off). */
export interface Bill { url?: string; id?: number }
export interface ServerStreakGift { kind: "try" | "key" | "coupon" | "stars"; amount: number; left?: number }
/** `gift`: not won, a gift of the days in a row (older servers leave it out) */
export interface HistoryItem { id: string | number; kind: string; amount: number; at: string; gift?: boolean }

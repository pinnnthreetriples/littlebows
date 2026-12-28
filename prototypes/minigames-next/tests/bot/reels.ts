// What the server answers about «Барабаны» (/api/reels, /api/reels/spin, /api/play/sale), made up once for the unit tests and for the page's
// checks in the browser (tg.ts). reels-terms.json beside it is the list both sides keep: the names of the symbols, the seconds to choose, how long a prize waits, the gears.
import { readFileSync } from "node:fs";

type Body = Record<string, unknown>;
export const TERMS = JSON.parse(readFileSync(new URL("./reels-terms.json", import.meta.url), "utf8")) as { symbols: string[]; choice_seconds: number; wait_minutes: { videos: number; discount: number }; coupon_hours: number; gears: { all: number; step: number } };

/** no three alike side by side from the first reel */
const PLAIN = [["s1", "s2", "s3", "s4"], ["s5", "s6", "s7", "s8"], ["s2", "s1", "s4", "s3"], ["s6", "s5", "s8", "s7"]];
/** `id` stands on the first three reels of the second row */
const three = (id: string): string[][] => PLAIN.map((r, i) => (i === 1 ? [id, id, id, id === "s8" ? "s1" : "s8"] : r.map((s) => (s === id ? (id === "s8" ? "s1" : "s8") : s))));
const LINE = [{ path: [1, 1, 1, 1], n: 3 }];
/** the gears come after every so many spins at the soonest */
const EVERY = 4;
/** The gears of a spin: made without any, and none after it. `used`: it was made with so many; `offered`: they come after it, and again after the fourth. */
export const reelsGears = ({ offered = false, used = null, added = false, next = offered ? EVERY : EVERY - 1 }: { offered?: boolean; used?: number | null; added?: boolean; next?: number | null } = {}): Body =>
  ({ offered, used, added, next });

/** A spin of «Барабаны»: nothing won, for a won ticket; the player had 5 tickets and 100 stars. */
export function reelsSpin(reels: Body = {}, over: Body = {}): Body {
  return {
    play_id: 500, prize_id: null, order_id: null, game_id: 9, tier_id: null, videos: 0, won_tries: 0, discount: 0, coupon: false, product_name: "", price_cents: 0, price_stars: 0,
    free: false, tries: 4, rarity: 0, params: {}, sector: null, streak_bonus: 0, streak_days: 0, streak_gift: null, stars_balance: 100, keys: 1, gifts_spent: 975, offer: null,
    reels: { grid: PLAIN, lines: [], kind: "empty", amount: 0, paid: false, ticket: "bonus", cost: 0, gears: reelsGears(), ...reels },
    ...over,
  };
}
export const reelsStars = (n: number, over: Body = {}): Body =>
  reelsSpin({ grid: three("s1"), lines: LINE, kind: "stars", amount: n }, { stars_balance: 100 + n, withdraw: { state: "run", left: 1_814_400, days: 21, min: 50, available: 0, ask: false, need_deposit: false, wager_left: 0, pending: 0 }, opened_now: true, ...over });
export const reelsTries = (n: number, over: Body = {}): Body => reelsSpin({ grid: three("s5"), lines: LINE, kind: "tries", amount: n }, { won_tries: n, tries: 4 + n, ...over });
/** one video comes as three chests, several as the cards of one choice */
export const reelsVideos = (n: number, over: Body = {}): Body =>
  reelsSpin({ grid: three("s8"), lines: LINE, kind: "videos", amount: n }, { videos: n, order_id: 70, held: true, ...(n === 1 ? { chests: { count: 3, price: 6, left: 900, peeks: ["/api/peek/a.jpg", "", "/api/peek/c.jpg"] } } : { cards: reelsCards(n) }), ...over });
export const reelsCards = (n: number): Body[] => Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `Видео №${i + 1}`, peek: null }));
export const saleBody = (over: Body = {}): Body => ({ percent: 25, price: 3, unit: 2, state: "held", chest: null, bought: 0, taken: [], ...over });
export const reelsSale = (sale: Body = {}, over: Body = {}): Body =>
  reelsSpin({ grid: three("s6"), lines: LINE, kind: "discount", amount: 25 }, { discount: 25, order_id: 71, sale: { ...saleBody(sale), count: 3, peeks: ["/api/peek/a.jpg", "", "/api/peek/c.jpg"] }, ...over });

/** GET /api/reels of an open game where nothing waits, to a player who has not spun yet. */
export function reelsList(over: Body = {}): Body {
  return {
    open: true, prizes: [{ kind: "stars", amount: 5, symbol: "s1", length: 3, rows: 1, free: 0.3, bought: 0.3 }, { kind: "videos", amount: 1, symbol: "s8", length: 3, rows: 1, free: 0.05, bought: 0.05 }],
    choice_seconds: TERMS.choice_seconds, waits: [], gears: null, gears_next: EVERY, last: null, ...over,
  };
}
/** What stays of it when the game is closed to this player. */
export const reelsClosed = (waits: Body[] = []): Body => reelsList({ open: false, prizes: [], waits, gears_next: null });
/** A refusal of a spin, with its status. */
export const REFUSED = { no_tries: 400, no_stars: 400, price_changed: 409, reels_off: 409, nothing_to_win: 409, too_often: 429, gears_gone: 409 } as const;
export const refusal = (error: string): Body => ({ error, message: `отказ: ${error}` });

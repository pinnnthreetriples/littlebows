// The made-up server of the tests of services/game.ts (game-money, game-made-up): what the page sent, and what it is answered.
import { vi } from "vitest";

export type Game = typeof import("../../src/services/game");
type Body = Record<string, unknown>;
interface Answer { status?: number; body?: unknown; wait?: Promise<void> }

export const server = {
  sent: [] as { method: string; path: string; url: string; body: Body | null }[],
  /** the next answers of a path, in turn; a path without one gets its usual answer. A play asked by its id (`?play=`) has
   *  its own, under the whole address */
  answers: {} as Record<string, Answer[]>,
  /** what `/api/state` says over the usual body */
  state: {} as Body,
  /** the usual answers of the paths a test needs besides the state and the history */
  usual: {} as Record<string, unknown>,
};
export const store = new Map<string, string>();
/** the requests that ask the server to change something */
export const changing = (): string[] => server.sent.filter((x) => x.method !== "GET").map((x) => x.path);
export const bodies = (path: string): Body[] => server.sent.filter((x) => x.path === path).map((x) => x.body!);

const sector = (index: number, prize: Body): Body => ({ index, prize_ids: [index + 1], videos: 0, tries: 0, discount: 0, name: "", price_cents: 0, rarity: 0, ...prize });
export const WITHDRAW = { state: "none", left: 0, days: 21, min: 50, available: 0, ask: false, need_deposit: false, wager_left: 0 };
export const GIFTS = { spent: 975, items: [{ kind: "super", goal: 1000, count: 50, state: "save", url: null }, { kind: "full", goal: 3000, count: 0, state: "save", url: null }] };
/** the wheel; `free`: the day's free try is here */
export const wheel = (free = false): Body => ({ id: 1, kind: "wheel", free_available: free, tiers: [{ id: 1, prizes: [], sectors: [
  sector(0, { tries: 1 }), sector(1, { videos: 2 }), sector(2, { videos: 1 }), sector(3, { discount: 20 }),
] }] });
/** a player with 30 stars topped up and 70 won, one key and no try */
export const stateBody = (): Body => ({
  games: [wheel()],
  tries: { balance: 0, price_stars: 25, packs: [{ count: 1, cents: 50, stars: 25 }], methods: ["stars"] },
  keys: 1, stars: 100, wallet: { play: 30, out: 70 }, won_total: 70, room: { prizes: [{ id: 1, stars: 100 }, { id: 2, stars: 5 }] },
  topup: { packs: [50, 100] }, offer: null, withdraw: WITHDRAW, gifts: GIFTS, ...server.state,
});
/** the answer of a play for stars that won nothing; `over`: what is different */
export const playBody = (over: Body = {}): Body => ({
  play_id: 7, prize_id: 1, game_id: 1, order_id: null, videos: 0, won_tries: 0, discount: 0, product_name: "", price_cents: 0, free: false, tries: 0, rarity: 0,
  sector: 0, stars_balance: 75, offer: null, ...over,
});

async function fakeFetch(url: string, init?: { method?: string; body?: string }): Promise<unknown> {
  const path = url.replace(/\?.*$/, "");
  server.sent.push({ method: init?.method ?? "GET", path, url, body: init?.body ? (JSON.parse(init.body) as Body) : null });
  const usual = path === "/api/state" ? stateBody() : path === "/api/wallet/history" ? { items: [], next: null } : (server.usual[path] ?? null);
  const a: Answer = server.answers[url.includes("?play=") ? url : path]?.shift() ?? { body: usual };
  if (a.wait) await a.wait;
  const status = a.status ?? 200;
  return { ok: status < 400, status, headers: new Headers(), json: async () => a.body ?? null };
}

const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
/** A new page at `search` (the storage of the device stays: a reload); the game's data are loaded. */
export async function open(search = ""): Promise<Game> {
  vi.resetModules();
  vi.stubGlobal("location", { hostname: "game.example", search, hash: "", href: `https://game.example/next/${search}` });
  vi.stubGlobal("window", {});
  vi.stubGlobal("document", { addEventListener: () => undefined, visibilityState: "visible" });
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("sessionStorage", storage);
  vi.stubGlobal("fetch", fakeFetch);
  const game = await import("../../src/services/game");
  await game.load();
  return game;
}
/** Nothing asked, answered or stored yet. */
export function fresh(): void {
  vi.useRealTimers();
  server.sent.length = 0;
  server.answers = {};
  server.state = {};
  server.usual = {};
  store.clear();
}

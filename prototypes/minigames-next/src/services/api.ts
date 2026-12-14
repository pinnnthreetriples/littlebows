// The server link: same endpoints, header and rules as the old game (docs/old-api.md). Every call has a 10 s
// timeout; a spin is re-sent with the same request_id on a network error (the server answers a repeat with the
// original). Errors carry `.code` (no_tries, no_stars, no_keys, notice, unauthorized…) and `.status`.
import { initData } from "../core/telegram";

export class ApiError extends Error {
  constructor(message: string, public code?: string, public status?: number) {
    super(message);
  }
}

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.hostname.endsWith(".localhost");
const params = new URLSearchParams(location.search);
if (params.has("demo") && import.meta.env.MODE !== "bot") sessionStorage.setItem("lbDemo", "1");
/** The bot's own build (`npm run build:bot`, mode "bot") has no demo at all: it always talks to the server. */
const NO_DEMO = import.meta.env.MODE === "bot";
/** Demo: no server at all. Asked with ?demo, or a local page without Telegram data. */
export const DEMO = !NO_DEMO && (params.has("demo") || (!initData() && (LOCAL || sessionStorage.getItem("lbDemo") === "1")));
/** Developer switches, only in demo (?to=3 lands on sector 3, ?show=2 opens its window, ?n=12 sectors…). */
export const dev = (name: string): string | null => (DEMO ? params.get(name) : null);

/** Where the API lives: the old game's address on the same site. */
const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? "/";

export async function call<T>(path: string, body?: unknown, method?: string): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10_000);
  try {
    const r = await fetch(BASE.replace(/\/$/, "") + path, {
      method: method ?? (body === undefined ? "GET" : "POST"),
      headers: { Authorization: `tma ${initData()}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctl.signal,
    });
    const data = await r.json().catch(() => null);
    if (!r.ok) throw new ApiError(data?.message || `Error ${r.status}`, data?.error, r.status);
    return data as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError("network", "network");
  } finally {
    clearTimeout(timer);
  }
}

/** A paid action: up to 3 tries with the SAME body on a network error; a server answer is final. */
export async function once<T>(path: string, body: unknown): Promise<T> {
  for (let n = 0; ; n++) {
    try {
      return await call<T>(path, body);
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== undefined || n >= 2) throw e;
    }
  }
}

export const requestId = (): string =>
  crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

// ---- shapes ----
export interface ServerPrize { id: number; videos: number; tries: number; discount: number; name: string; price_cents: number; chance?: number; rarity: number }
export interface ServerSector extends Omit<ServerPrize, "id"> { index: number; prize_ids: number[] }
export interface ServerState {
  games: { id: number; kind: string; free_available: boolean; tiers: { id: number; prizes: ServerPrize[]; sectors: ServerSector[] }[] }[];
  tries: { balance: number; price_stars?: number; packs: { count: number; cents: number; stars: number }[]; methods: string[] };
  keys: number; stars: number; won_total: number;
  room: { prizes: { id: number; stars: number }[] };
  spin_price?: number;
  topup: { packs: number[] };
}
export interface Play {
  play_id: number; prize_id: number; order_id: number | null; videos: number; won_tries: number; discount: number;
  product_name: string; price_cents: number; free: boolean; tries: number; rarity: number; params?: { segment?: number };
  sector: number | null; stars_balance: number; held?: boolean; cards?: { id: number; name: string }[];
}
export interface RoomSpin { spin_id: number; prize_id: number; index: number; stars: number; keys: number; stars_balance: number }
export interface HistoryItem { id: number; kind: string; amount: number; at: string }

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

export function call<T>(path: string, body?: unknown, method?: string, timeoutMs?: number): Promise<T> {
  const p = ask<T>(path, body, method, timeoutMs);
  return (method ?? (body === undefined ? "GET" : "POST")) === "GET" ? p : written(p);
}
async function ask<T>(path: string, body?: unknown, method?: string, timeoutMs = 10_000): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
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
/** What the server answers: described in Python (src/shop_bot/services/games/shapes), the types are made from there. */
export type * from "./server.gen";
/** What the page reads of the server's answer: the stars in it are for the pages opened before the prices in tries. */
export type ChestChoice = Omit<import("./server.gen").ChestAnswer, "stars_balance">;
/** What the player may ask of a sale's chests (POST /api/play/sale). «some»: several chests at once (`chests`), all of them or none. */
export type SaleAction = "one" | "all" | "rest" | "skip" | "some";
/** Why a spin of «Барабаны» was refused, nothing spent (`ApiError.code`): `reels_off` closed to this player, `nothing_to_win` no prize can be
 *  given now, `too_often` within half a second, `gears_gone` the round of the caught gears is not his to use any more, `gears_paused` the
 *  round is still his and preserved, but gears are temporarily paused by closures. */
export type ReelsRefusal = "no_tries" | "no_stars" | "price_changed" | "reels_off" | "nothing_to_win" | "too_often" | "gears_gone" | "gears_paused";

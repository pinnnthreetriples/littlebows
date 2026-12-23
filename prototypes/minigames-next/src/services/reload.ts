// Starting the page over. The bot serves the game's page at /next/ (asked every time, its files named by their content),
// so a reload through /next/ also picks up a deploy that took the old build's files away. Search and hash are kept: the
// hash carries Telegram's sign-in data.

const BOT = import.meta.env.MODE === "bot";
const KEY = "lbReloadAt";
/** at most one automatic reload in this many ms (a page that keeps failing shows the "down" screen instead) */
export const RELOAD_GAP_MS = 30_000;

/** Where a reload goes: /next/ in the bot, this very page elsewhere (the demo and the stand have no /next/ route). */
export const reloadUrl = (): string => (BOT ? "/next/" + location.search + location.hash : location.href);

export function reloadNow(): void {
  const url = new URL(reloadUrl(), location.href).href;
  // the page is /next/ itself: going to its own address with a #… would only move to the mark, not load the page again
  if (url === location.href) location.reload();
  else location.replace(url);
}

/** True when an automatic reload is allowed now (none in the last RELOAD_GAP_MS), by the time stored in this tab. */
export function mayReload(last: number | null, now: number): boolean {
  return last === null || !(now - last < RELOAD_GAP_MS && now >= last);
}

/** Reloads once; false (and nothing happens) when the page was already reloaded this way within RELOAD_GAP_MS. */
export function reloadOnce(): boolean {
  let last: number | null = null;
  try {
    const v = sessionStorage.getItem(KEY);
    last = v === null ? null : Number(v) || 0;
  } catch {
    /* storage off: allowed, the guard just does not hold */
  }
  const now = Date.now();
  if (!mayReload(last, now)) return false;
  try {
    sessionStorage.setItem(KEY, String(now));
  } catch {
    /* fine */
  }
  reloadNow();
  return true;
}

/** The address's query without `names`. */
function queryWithout(...names: string[]): string {
  const q = new URLSearchParams(location.search);
  for (const n of names) q.delete(n);
  const search = q.toString();
  return search ? `?${search}` : "";
}

/** From a page of its own (`?p=…`: services/samples.ts) into the game: the same address without the page's own query. */
export function toGame(): void {
  location.replace((BOT ? "/next/" : location.pathname) + queryWithout("p", "edit") + location.hash);
}

// ---- a new build of the game (scenes/homeUpdate.ts) ----
/** the build this tab has started over for */
const BUILD = "lbBuild";
/** the start under way is that one */
const RENEWED = "lbRenewed";

/** This page's own build: its main script, renamed by every change of the game ("": the demo, the lab and development do not know theirs). */
export const ownBuild = (): string =>
  BOT ? /[^/]*$/.exec(document.querySelector<HTMLScriptElement>("script[type=module][src]")?.src ?? "")![0] : "";

/** The page started over by itself for a new build, the player has been here all along. Told to one start only: the next reload may be his. */
export const renewed = ((): boolean => {
  try {
    const on = sessionStorage.getItem(RENEWED) !== null;
    sessionStorage.removeItem(RENEWED);
    return on;
  } catch {
    return false;
  }
})();

/** Starts the page over for the server's `build`, once: a page that comes up old all the same (a cache on the way) stays as it is, and
 *  so does one whose storage is off, which could not know. Not `reloadOnce`: that one reload in 30 s is kept for a lost piece. */
export function reloadFor(build: string): void {
  try {
    if (sessionStorage.getItem(BUILD) === build) return;
    sessionStorage.setItem(BUILD, build);
    sessionStorage.setItem(RENEWED, "1");
  } catch {
    return;
  }
  // the window the link asked for (services/game.ts: `open`, the old `p`) was shown: it does not open again by itself
  history.replaceState(history.state, "", location.pathname + queryWithout("open", "p") + location.hash);
  reloadNow();
}

// Starting the page over. The bot serves the game at /next/, which moves on to the current build (/next/v/<hash>/), so a
// reload through /next/ also picks up a deploy that took the old build's files away. Search and hash are kept: the
// hash carries Telegram's sign-in data.

const BOT = import.meta.env.MODE === "bot";
const KEY = "lbReloadAt";
/** at most one automatic reload in this many ms (a page that keeps failing shows the "down" screen instead) */
export const RELOAD_GAP_MS = 30_000;
/** how long "game unavailable" stays on the screen before the old Mini App opens */
export const OFF_REDIRECT_MS = 1800;

/** Where a reload goes: /next/ in the bot, this very page elsewhere (the demo and the stand have no /next/ route). */
export const reloadUrl = (): string => (BOT ? "/next/" + location.search + location.hash : location.href);

export function reloadNow(): void {
  location.replace(reloadUrl());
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

/** The old Mini App (the bot's main page): the dice and minesweeper live there, and it is where a switched-off game goes. */
export function toOldApp(replace = false): void {
  const url = "/" + location.search + location.hash;
  if (replace) location.replace(url);
  else location.href = url;
}

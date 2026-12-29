// The Telegram adapter: the only file that talks to window.Telegram.WebApp. Everything works without Telegram too
// (a browser on the laptop): then every call is a no-op and the sign-in string is empty.
import { haptics, type HapticEvent } from "../design/tokens";

interface Insets { top: number; bottom: number; left: number; right: number }
interface WebApp {
  initData: string;
  initDataUnsafe?: { user?: { id: number; language_code?: string; first_name?: string; photo_url?: string; username?: string }; start_param?: string };
  version: string;
  platform: string;
  colorScheme?: string;
  viewportHeight?: number;
  isExpanded?: boolean;
  safeAreaInset?: Insets;
  contentSafeAreaInset?: Insets;
  ready(): void;
  expand(): void;
  isVersionAtLeast?(v: string): boolean;
  setHeaderColor?(c: string): void;
  setBackgroundColor?(c: string): void;
  setBottomBarColor?(c: string): void;
  disableVerticalSwipes?(): void;
  enableClosingConfirmation?(): void;
  onEvent(e: string, f: (...a: unknown[]) => void): void;
  offEvent(e: string, f: (...a: unknown[]) => void): void;
  BackButton?: { show(): void; hide(): void; onClick(f: () => void): void; offClick(f: () => void): void };
  HapticFeedback?: { impactOccurred(s: string): void; notificationOccurred(s: string): void; selectionChanged(): void };
  openInvoice?(url: string, cb?: (status: string) => void): void;
  openTelegramLink?(url: string): void;
  openLink?(url: string): void;
  close?(): void;
  CloudStorage?: {
    getItem(key: string, cb: (error: unknown, value?: string) => void): void;
    setItem(key: string, value: string, cb?: (error: unknown, ok?: boolean) => void): void;
  };
}

const w = window as unknown as { Telegram?: { WebApp?: WebApp }; __lbTelegram?: Promise<unknown>; /** the game did not wait any longer (index.html) */ __lbAlone?: boolean };
// the script defines WebApp in any browser; it is Telegram only when a client is there (platform is "unknown" outside)
const client = (): WebApp | null => (w.Telegram?.WebApp && (w.Telegram.WebApp as { platform?: string }).platform !== "unknown" ? w.Telegram.WebApp : null);
/** Known for sure only once `arrived()` is over: nothing may keep an answer of this file from the time the modules load */
export let tg: WebApp | null = client();
/** the longest the start waits for Telegram's script once the game itself is here, ms */
const WAIT_MS = 4000; // not-look: a wait for the net
/** Telegram's own script is here, or did not come: refused, or telegram.org is silent. Without it the game opens all the same (the sign-in is
 *  in the page's address), only without Telegram's buttons, vibration and invoices; one that comes later is left for the next opening. */
export async function arrived(): Promise<void> {
  await Promise.race([w.__lbTelegram, new Promise((r) => setTimeout(r, WAIT_MS))]);
  tg = client();
  w.__lbAlone = !tg;
}
/** Every call into Telegram goes through here: an old or odd client that throws never stops the game. */
function safe<T>(f: () => T): T | undefined {
  try {
    return f();
  } catch (e) {
    console.warn("Telegram:", e);
    return undefined;
  }
}
const at = (v: string) => !!safe(() => tg?.isVersionAtLeast?.(v));

/** Telegram's signed sign-in string ("" outside Telegram). Kept for the tab. */
export function initData(): string {
  const fromTg = tg?.initData || new URLSearchParams(location.hash.slice(1)).get("tgWebAppData") || "";
  try {
    if (fromTg) sessionStorage.setItem("lbTma", fromTg);
    return fromTg || sessionStorage.getItem("lbTma") || "";
  } catch {
    return fromTg;
  }
}

/** A login link opened the page in a tab that remembers Telegram's sign-in: the link wins (services/session.ts). */
export function forgetInitData(): void {
  try {
    sessionStorage.removeItem("lbTma");
  } catch {
    /* storage off */
  }
}

/** A Telegram client is around the page (false: a browser). */
export const inClient = (): boolean => !!tg?.initData;
/** Closes the Mini App: the player is back in the chat. Nothing happens in a browser. */
export const closeApp = (): void => void safe(() => tg?.close?.());
export const userLanguage = (): string | undefined => tg?.initDataUnsafe?.user?.language_code;
type TgUser = NonNullable<NonNullable<WebApp["initDataUnsafe"]>["user"]>;
/** The player as Telegram signed him in: its parsed copy, else the `user` of the sign-in string itself (a page that
 *  got it only in the address). */
export const user = (): TgUser | undefined => tg?.initDataUnsafe?.user ?? signedUser();
function signedUser(): TgUser | undefined {
  try {
    const u = new URLSearchParams(initData()).get("user");
    return u ? (JSON.parse(u) as TgUser) : undefined;
  } catch {
    return undefined;
  }
}

export function boot(bg: string): void {
  if (!tg) return;
  safe(() => tg?.expand());
  if (at("7.7")) safe(() => tg?.disableVerticalSwipes?.());
  colors(bg);
}

/** Tells Telegram the page is ready: its own loader gives way to the game. Called once the first scene is up (or the
 * "down" screen is), not at the start, so the player never sees an empty page in between. */
export function ready(): void {
  safe(() => tg?.ready());
}

/** Only the bars follow the game; the theme of Telegram never recolours the game itself (SPEC §5). A colour as
 * #rrggbb is taken by the header only from 6.9 (older clients throw on it). */
export function colors(bg: string): void {
  if (!tg || !at("6.1")) return;
  if (at("6.9")) safe(() => tg?.setHeaderColor?.(bg));
  safe(() => tg?.setBackgroundColor?.(bg));
  if (at("7.10")) safe(() => tg?.setBottomBarColor?.(bg));
}

let still = false;
export const rehearsing = (): boolean => still;
/** What `fn` does is not felt in the hand (a scene that is played ahead of time where nobody sees it). */
export function silently(fn: () => void): void {
  still = true;
  try {
    fn();
  } finally {
    still = false;
  }
}
export function haptic(ev: HapticEvent): void {
  const h = tg?.HapticFeedback;
  if (still || !h || !at("6.1")) return;
  const d = haptics[ev] as { kind: string; style?: string };
  safe(() => {
    if (d.kind === "impact") h.impactOccurred(d.style ?? "light");
    else if (d.kind === "notification") h.notificationOccurred(d.style ?? "success");
    else h.selectionChanged();
  });
}

let backFn: (() => void) | null = null;
/** Telegram draws its own way back (from 6.1). False in a browser (the web version of the bot) and in an older client: there the game's
 *  screens have the arrow and the cross (ui/pixi/back.ts). Known, as all here, once `arrived()` is over. */
export const hasBack = (): boolean => !!tg?.BackButton && at("6.1");
export function backButton(show: boolean, fn?: () => void): void {
  if (!hasBack()) return;
  const b = tg!.BackButton!;
  safe(() => {
    if (backFn) b.offClick(backFn);
    backFn = null;
    if (show && fn) {
      backFn = fn;
      b.onClick(fn);
      b.show();
    } else b.hide();
  });
}

export function on(event: string, fn: (...a: unknown[]) => void): () => void {
  if (!tg) return () => {};
  safe(() => tg?.onEvent(event, fn));
  return () => void safe(() => tg?.offEvent(event, fn));
}

/** What the phone (a notch, the home bar) and over it Telegram's own buttons cover at each side of the page. */
export function insets(): Insets {
  const a = tg?.safeAreaInset, b = tg?.contentSafeAreaInset, sum = (k: keyof Insets): number => (a?.[k] ?? 0) + (b?.[k] ?? 0);
  return { top: sum("top"), bottom: sum("bottom"), left: sum("left"), right: sum("right") };
}

const BACK_X = 48; // not-look: about the middle of its capsule on a phone
/** The middle of Telegram's own Back over a page on the whole screen, CSS px (without such buttons over the page: at its top edge).
 *  Telegram tells only how low its row of buttons reaches: the button is the row's first, at the left. */
export function backSpot(): { x: number; y: number } {
  const a = tg?.safeAreaInset, b = tg?.contentSafeAreaInset;
  return { x: (a?.left ?? 0) + (b?.left ?? 0) + BACK_X, y: (a?.top ?? 0) + (b?.top ?? 0) / 2 };
}

/** A Telegram invoice: "paid", "pending", "cancelled", "failed", or "unsupported" (no openInvoice, or it threw). */
export function openInvoice(url: string): Promise<string> {
  return new Promise((res) => {
    if (!tg?.openInvoice) return res("unsupported");
    try {
      tg.openInvoice(url, (s) => res(s));
    } catch {
      res("unsupported");
    }
  });
}

/** Opens a link in Telegram (an invoice of the stars bot, a CryptoBot check: t.me links); a browser tab when Telegram
 * cannot. */
export function openLink(url: string): void {
  try {
    if (tg?.openTelegramLink) return tg.openTelegramLink(url);
  } catch {
    /* the tab below */
  }
  window.open(url, "_blank", "noopener");
}

/** Opens a web page (not a t.me link) in Telegram's own browser; a browser tab when Telegram cannot. */
export function openPage(url: string): void {
  try {
    if (tg?.openLink) return tg.openLink(url);
  } catch {
    /* the tab below */
  }
  window.open(url, "_blank", "noopener");
}

/** Telegram's own rules on the 21 days before earned Stars can be withdrawn (section 4.1 of its terms for creators) */
export const STARS_RULES_URL = "https://telegram.org/tos/content-creator-rewards#4-1-balance";
/** opens those rules (the links «правилам Telegram» in the tutorial and in the withdrawal's terms) */
export const openStarsRules = (): void => openPage(STARS_RULES_URL);

/** Telegram's CloudStorage (the player's own storage that follows him between devices, from 6.9): null when the client has
 * none, or does not answer. Never throws. */
export function cloudGet(key: string): Promise<string | null> {
  return new Promise((res) => {
    const c = tg?.CloudStorage;
    if (!c || !at("6.9")) return res(null);
    try {
      c.getItem(key, (err, v) => res(err || typeof v !== "string" || v === "" ? null : v));
    } catch (e) {
      console.warn("Telegram:", e);
      res(null);
    }
  });
}
export function cloudSet(key: string, value: string): void {
  const c = tg?.CloudStorage;
  if (!c || !at("6.9")) return;
  safe(() => c.setItem(key, value));
}

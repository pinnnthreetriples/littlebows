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
  viewportStableHeight?: number;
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
  close?(): void;
}

const w = window as unknown as { Telegram?: { WebApp?: WebApp } };
// the script defines WebApp in any browser; it is Telegram only when a client is there (platform is "unknown" outside)
export const tg: WebApp | null = w.Telegram?.WebApp && (w.Telegram.WebApp as { platform?: string }).platform !== "unknown" ? w.Telegram.WebApp : null;
const at = (v: string) => !!tg?.isVersionAtLeast?.(v);

/** Telegram's signed sign-in string ("" outside Telegram). Kept for the tab, like the old game did. */
export function initData(): string {
  const fromTg = tg?.initData || new URLSearchParams(location.hash.slice(1)).get("tgWebAppData") || "";
  try {
    if (fromTg) sessionStorage.setItem("lbTma", fromTg);
    return fromTg || sessionStorage.getItem("lbTma") || "";
  } catch {
    return fromTg;
  }
}

export const inTelegram = (): boolean => !!initData();
export const userLanguage = (): string | undefined => tg?.initDataUnsafe?.user?.language_code;
export const user = () => tg?.initDataUnsafe?.user;

export function boot(bg: string): void {
  if (!tg) return;
  tg.ready();
  tg.expand();
  if (at("7.7")) tg.disableVerticalSwipes?.();
  colors(bg);
}

/** Only the bars follow the game; the theme of Telegram never recolours the game itself (SPEC §5). */
export function colors(bg: string): void {
  if (!tg || !at("6.1")) return;
  tg.setHeaderColor?.(bg);
  tg.setBackgroundColor?.(bg);
  if (at("7.10")) tg.setBottomBarColor?.(bg);
}

export function haptic(ev: HapticEvent): void {
  const h = tg?.HapticFeedback;
  if (!h || !at("6.1")) return;
  const d = haptics[ev] as { kind: string; style?: string };
  if (d.kind === "impact") h.impactOccurred(d.style ?? "light");
  else if (d.kind === "notification") h.notificationOccurred(d.style ?? "success");
  else h.selectionChanged();
}

let backFn: (() => void) | null = null;
export function backButton(show: boolean, fn?: () => void): void {
  const b = tg?.BackButton;
  if (!b || !at("6.1")) return;
  if (backFn) b.offClick(backFn);
  backFn = null;
  if (show && fn) {
    backFn = fn;
    b.onClick(fn);
    b.show();
  } else b.hide();
}

export function on(event: string, fn: (...a: unknown[]) => void): () => void {
  if (!tg) return () => {};
  tg.onEvent(event, fn);
  return () => tg.offEvent(event, fn);
}

export function insets(): { safe: Insets; content: Insets } {
  const z = { top: 0, bottom: 0, left: 0, right: 0 };
  return { safe: { ...z, ...(tg?.safeAreaInset ?? {}) }, content: { ...z, ...(tg?.contentSafeAreaInset ?? {}) } };
}

export function openInvoice(url: string): Promise<string> {
  return new Promise((res) => {
    if (!tg?.openInvoice) return res("unsupported");
    tg.openInvoice(url, (s) => res(s));
  });
}

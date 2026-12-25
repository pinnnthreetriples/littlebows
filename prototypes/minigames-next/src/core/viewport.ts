// ViewportService: the size of the game, its safe areas, Telegram's stable height and the keyboard. Keeps the last
// valid geometry (a 0×0 or a keyboard-squashed size never reaches the layout) and tells listeners after the change.
import { computeLayout, type Insets, type Layout } from "./layout";
import { shellLook } from "../design/parts/shell";
import { insets as tgInsets, on as tgOn, tg } from "./telegram";

type Listener = (l: Layout) => void;
const listeners = new Set<Listener>();
let current: Layout;
let rtl = false;
let keyboard = false;
let probe: HTMLDivElement;

function cssSafe(): Insets {
  const s = getComputedStyle(probe);
  const n = (v: string) => parseFloat(v) || 0;
  return { top: n(s.paddingTop), right: n(s.paddingRight), bottom: n(s.paddingBottom), left: n(s.paddingLeft) };
}

/** Telegram shows the game in a sheet that slides up (Android, iOS), not in a window of its own (desktop, web). */
const sheet = (): boolean => !!tg && shellLook.viewport.sheets.includes(tg.platform);

/** The device lies on its side and the screen that asks to turn it covers the game (src/boot/turn.js). */
const lying = (): boolean => document.getElementById("lb-turn")?.hidden === false;

function measure(): Layout | null {
  const vv = window.visualViewport;
  let width = Math.round(vv?.width ?? innerWidth);
  // Telegram's stable height ignores the moment of an expanding sheet; the keyboard shrinks only the visual viewport
  const stable = tg?.viewportStableHeight;
  let height = Math.round(innerHeight);
  // only where Telegram opens the game as a sheet (the phones). In a desktop window the stable height lags behind a drag of
  // the window's edge: the layout then jumped between the old height and the new one (owner's recording 2026-12-20)
  if (sheet() && stable && stable > 100 && Math.abs(stable - height) < shellLook.viewport.stableDrift) height = Math.round(stable);
  keyboard = !!vv && vv.height < height * shellLook.viewport.keyboardRatio;
  // opened lying: laid out as it will stand
  if (lying()) [width, height] = [height, width];
  if (width < shellLook.viewport.minSize || height < shellLook.viewport.minSize) return null;
  const css = cssSafe(), t = tgInsets();
  const safe: Insets = { top: Math.max(css.top, t.top), right: Math.max(css.right, t.right), bottom: Math.max(css.bottom, t.bottom), left: Math.max(css.left, t.left) };
  return computeLayout({ width, height, safe, rtl });
}

function update(): void {
  const m = measure();
  // the keyboard is up: the game keeps its geometry, only DOM inputs move (they sit in the visual viewport); it keeps the upright one
  // while the device lies, so what is open in it waits as it was
  if (m && !keyboard && !lying()) apply(m);
}
const SIDES = ["top", "right", "bottom", "left"] as const;
/** A change of any side of the safe zone counts: a phone turned from its one side to the other keeps its size, and only the notch goes
 *  over; Telegram names its own insets a moment after the new size. */
function apply(l: Layout): void {
  const was = current;
  if (was.width === l.width && was.height === l.height && was.rtl === l.rtl && SIDES.every((k) => was.safe[k] === l.safe[k])) return;
  tell(l);
}
function tell(l: Layout): void {
  current = l;
  const root = document.documentElement.style;
  for (const k of SIDES) root.setProperty(`--safe-${k}`, `${l.safe[k]}px`);
  for (const f of listeners) f(l);
}

export function initViewport(): Layout {
  probe = document.createElement("div");
  probe.style.cssText = "position:fixed;inset:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)";
  document.body.appendChild(probe);
  tell(measure() ?? computeLayout({ ...shellLook.viewport.fallback, safe: { top: 0, right: 0, bottom: 0, left: 0 } }));
  let raf = 0;
  const later = () => {
    cancelAnimationFrame(raf);
    // one measurement after the browser settled; not a render loop
    raf = requestAnimationFrame(update);
  };
  addEventListener("resize", later);
  window.visualViewport?.addEventListener("resize", later);
  tgOn("viewportChanged", (e) => {
    if ((e as { isStateStable?: boolean } | undefined)?.isStateStable !== false) later();
  });
  tgOn("safeAreaChanged", later);
  tgOn("contentSafeAreaChanged", later);
  return current;
}

export const layout = (): Layout => current;
export function onLayout(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function setRtl(v: boolean): void {
  rtl = v;
  const m = measure();
  if (m) apply(m);
}

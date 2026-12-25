// ViewportService: the size of the game, its safe areas and the keyboard. The size is the page's own box, the one the browser draws
// into, never what the phone says of it: on an iPhone innerHeight and Telegram's stable height can still name the sheet after it has
// grown to the whole screen, and the game ended over an empty strip. Keeps the last valid geometry (a
// 0×0 or a keyboard-squashed size never reaches the layout) and tells listeners after the change.
import { computeLayout, type Insets, type Layout } from "./layout";
import { shellLook } from "../design/parts/shell";
import { insets as tgInsets, on as tgOn } from "./telegram";

type Listener = (l: Layout) => void;
const listeners = new Set<Listener>();
let current: Layout;
let rtl = false;
let keyboard = false;
/** lies over the whole page (position: fixed; inset: 0), as #app does */
let probe: HTMLDivElement;

function cssSafe(): Insets {
  const s = getComputedStyle(probe);
  const n = (v: string) => parseFloat(v) || 0;
  return { top: n(s.paddingTop), right: n(s.paddingRight), bottom: n(s.paddingBottom), left: n(s.paddingLeft) };
}

/** The keyboard comes only for a field: with none in use a small visual viewport is one that has not heard of the new window yet. */
const typing = (): boolean => !!document.activeElement?.matches("input, textarea");

/** The device lies on its side and the screen that asks to turn it covers the game (src/boot/turn.js). */
const lying = (): boolean => document.getElementById("lb-turn")?.hidden === false;

function measure(): Layout | null {
  const vv = window.visualViewport;
  let width = probe.clientWidth, height = probe.clientHeight;
  // the keyboard shrinks only the visual viewport
  keyboard = !!vv && typing() && vv.height < height * shellLook.viewport.keyboardRatio;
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
  // the box itself says when it changes, whether the phone tells of it or not
  new ResizeObserver(later).observe(probe, { box: "border-box" }); // its padding is the safe insets
  // (a phone turned from its one side to the other: the same size, the notch across)
  addEventListener("resize", later);
  window.visualViewport?.addEventListener("resize", later);
  // (some phones name the new way only after the window has its new size: the screen that asks to turn goes then, src/boot/turn.js)
  globalThis.screen?.orientation?.addEventListener?.("change", later);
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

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

function measure(): Layout | null {
  const vv = window.visualViewport;
  const width = Math.round(vv?.width ?? innerWidth);
  // Telegram's stable height ignores the moment of an expanding sheet; the keyboard shrinks only the visual viewport
  const stable = tg?.viewportStableHeight;
  let height = Math.round(innerHeight);
  // only where Telegram opens the game as a sheet (the phones). In a desktop window the stable height lags behind a drag of
  // the window's edge: the layout then jumped between the old height and the new one (owner's recording 2026-12-20)
  if (sheet() && stable && stable > 100 && Math.abs(stable - height) < shellLook.viewport.stableDrift) height = Math.round(stable);
  keyboard = !!vv && vv.height < height * shellLook.viewport.keyboardRatio;
  if (width < shellLook.viewport.minSize || height < shellLook.viewport.minSize) return null;
  const css = cssSafe();
  const t = tgInsets();
  const safe: Insets = {
    top: Math.max(css.top, t.safe.top + t.content.top),
    right: Math.max(css.right, t.safe.right),
    bottom: Math.max(css.bottom, t.safe.bottom),
    left: Math.max(css.left, t.safe.left),
  };
  return computeLayout({ width, height, safe, rtl });
}

function update(): void {
  const m = measure();
  // the keyboard is up: the game keeps its geometry, only DOM inputs move (they sit in the visual viewport)
  if (m && !keyboard) apply(m);
}
function apply(l: Layout): void {
  const prev = current;
  current = l;
  if (prev && prev.width === l.width && prev.height === l.height && prev.rtl === l.rtl &&
    prev.safe.top === l.safe.top && prev.safe.bottom === l.safe.bottom) return;
  const root = document.documentElement.style;
  root.setProperty("--vw", `${l.width}px`);
  root.setProperty("--vh", `${l.height}px`);
  root.setProperty("--safe-top", `${l.safe.top}px`);
  root.setProperty("--safe-bottom", `${l.safe.bottom}px`);
  root.setProperty("--col-x", `${l.column.x}px`);
  root.setProperty("--col-w", `${l.column.w}px`);
  document.documentElement.dataset.mode = l.mode;
  for (const f of listeners) f(l);
}

export function initViewport(): Layout {
  probe = document.createElement("div");
  probe.style.cssText = "position:fixed;inset:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)";
  document.body.appendChild(probe);
  current = measure() ?? computeLayout({ ...shellLook.viewport.fallback, safe: { top: 0, right: 0, bottom: 0, left: 0 } });
  apply({ ...current, width: shellLook.viewport.forceWidth } as Layout);
  apply(measure() ?? current);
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

// LayoutEngine: one geometry for DOM and Pixi, in CSS pixels, computed from the viewport and design/tokens grid.
// Pure functions (tests/unit/layout.test.ts). The scene is never scaled as a whole: each zone has its own rule
// (background cover, wheel contain in the play zone, balances to the top safe edge, main button to the bottom).
import { grid } from "../design/tokens";
import { shellLook } from "../design/parts/shell";

export type Mode = "compact" | "regular" | "tall" | "tablet" | "landscape";
export interface Insets { top: number; right: number; bottom: number; left: number }
export interface Rect { x: number; y: number; w: number; h: number }
export interface ViewportInput { width: number; height: number; safe: Insets; rtl?: boolean }

export interface Layout {
  width: number;
  height: number;
  mode: Mode;
  rtl: boolean;
  safe: Insets;
  margin: number;
  gutter: number;
  columns: number;
  /** the content column (centred, at most tabletColumn wide on tablets) */
  column: Rect;
  colWidth: number;
  /** below the top bar, above the bottom area */
  topBar: Rect;
  bottom: Rect;
  play: Rect;
  /** a second zone in landscape (the side panel); empty otherwise */
  side: Rect;
}

const snap = (v: number) => Math.round(v / grid.step) * grid.step;

export function classify(w: number, h: number): Mode {
  if (w > h && h < shellLook.layout.landscapeMaxH) return "landscape";
  if (w >= grid.tabletFrom && h >= grid.tabletFrom) return "tablet";
  if (h < grid.compactBelow) return "compact";
  if (h >= grid.tallFrom) return "tall";
  return "regular";
}

export function computeLayout(v: ViewportInput): Layout {
  const width = Math.max(1, v.width);
  const height = Math.max(1, v.height);
  const mode = classify(width, height);
  const safe = v.safe;
  const margin = width < grid.narrowBelow ? grid.marginNarrow : grid.margin;
  const gutter = grid.gutter;
  const usable = width - safe.left - safe.right;
  let colW = Math.min(usable, mode === "tablet" ? grid.tabletColumn : usable);
  let colX = safe.left + (usable - colW) / 2;
  let side: Rect = { x: 0, y: 0, w: 0, h: 0 };
  if (mode === "landscape") {
    // two zones: the game on the left half, the column of controls on the right
    colW = Math.min(grid.tabletColumn, Math.floor(usable * shellLook.layout.landscapeColShare));
    colX = width - safe.right - colW;
    side = { x: safe.left, y: safe.top, w: usable - colW, h: height - safe.top - safe.bottom };
  }
  const column: Rect = { x: colX + margin, y: safe.top, w: colW - margin * 2, h: height - safe.top - safe.bottom };
  const colWidth = (column.w - gutter * (grid.columns - 1)) / grid.columns;
  const barH = mode === "compact" || mode === "landscape" ? shellLook.layout.barH.small : shellLook.layout.barH.regular;
  const topBar: Rect = { x: column.x, y: safe.top + grid.rhythm, w: column.w, h: barH };
  const bottomH = mode === "compact" || mode === "landscape" ? shellLook.layout.bottomH.small : shellLook.layout.bottomH.regular;
  const bottom: Rect = { x: column.x, y: height - safe.bottom - bottomH, w: column.w, h: bottomH };
  const playTop = topBar.y + topBar.h + grid.rhythm;
  const play: Rect = mode === "landscape"
    ? { x: side.x + margin, y: side.y + margin, w: side.w - margin * 2, h: side.h - margin * 2 }
    : { x: column.x, y: playTop, w: column.w, h: Math.max(0, bottom.y - playTop - grid.rhythm) };
  return {
    width, height, mode, rtl: !!v.rtl, safe, margin, gutter, columns: grid.columns, column, colWidth,
    topBar, bottom, play, side,
  };
}

/** Width of `n` grid columns (with the gutters between them). */
export const span = (l: Layout, n: number): number => l.colWidth * n + l.gutter * (n - 1);
/** x of the start of column i (0-based), mirrored in RTL. */
export function colX(l: Layout, i: number, n = 1): number {
  const x = l.column.x + i * (l.colWidth + l.gutter);
  return l.rtl ? l.column.x + l.column.w - (x - l.column.x) - span(l, n) : x;
}
/** Largest square that fits a rect (contain), centred; `fill` < 1 leaves air around it. */
export function contain(r: Rect, aspect = 1, fill = 1): Rect {
  let w = r.w * fill, h = w / aspect;
  if (h > r.h * fill) {
    h = r.h * fill;
    w = h * aspect;
  }
  return { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h };
}
/** Scale so a picture of (pw, ph) covers (w, h). */
export const coverScale = (pw: number, ph: number, w: number, h: number): number => Math.max(w / pw, h / ph);
export { snap };

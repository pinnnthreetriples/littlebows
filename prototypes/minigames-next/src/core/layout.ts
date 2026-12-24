// LayoutEngine: one geometry for DOM and Pixi, in CSS pixels, computed from the viewport and the numbers of design/ (tokens `grid`,
// parts/shell `layout`). Pure functions (tests/unit/layout.test.ts). The scene is never scaled as a whole: a screen asks here for its
// areas and each part fits itself into its own. Nobody else asks whether the window is wide or tall.
import { grid } from "../design/tokens";
import { shellLook } from "../design/parts/shell";

const L = shellLook.layout;

export interface Insets { top: number; right: number; bottom: number; left: number }
export interface Rect { x: number; y: number; w: number; h: number }
export interface ViewportInput { width: number; height: number; safe: Insets; rtl?: boolean }
/** The parts of a screen one under another, or the game with a panel beside it. */
export type Arrange = "stack" | "split";

export interface Layout {
  width: number;
  height: number;
  arrange: Arrange;
  /** narrow: the margins give way; low: what is only pretty gives way (the home's line of winners) */
  widthClass: "narrow" | "regular";
  heightClass: "low" | "regular";
  rtl: boolean;
  safe: Insets;
  /** the window less the safe insets: what is read or tapped stands in it, `margin` away from its sides */
  zone: Rect;
  margin: number;
  gutter: number;
  /** a page's column (the profile, the editor): in the middle of the zone, at most tabletColumn wide in any window */
  column: Rect;
}

/** Beside a panel in a wide window, unless the narrowest panel leaves the game less than it needs there: a window that small is `stack`.
 *  (Counted without the notch, as the loading screen has to: src/boot/place.js.) */
export const arrangeOf = (w: number, h: number): Arrange => (w > h * L.splitFrom && w - 2 * grid.margin - grid.gutter - L.panel.min >= L.gameMin ? "split" : "stack");

export function computeLayout(v: ViewportInput): Layout {
  const width = Math.max(1, v.width), height = Math.max(1, v.height), safe = v.safe;
  const widthClass = width < grid.narrowBelow ? "narrow" : "regular", margin = widthClass === "narrow" ? grid.marginNarrow : grid.margin;
  const zone: Rect = { x: safe.left, y: safe.top, w: width - safe.left - safe.right, h: height - safe.top - safe.bottom };
  // never wider than the tablet's column: the page's cards and rows keep a readable width in a wide window
  const colW = Math.min(zone.w, grid.tabletColumn);
  const column: Rect = { x: zone.x + (zone.w - colW) / 2 + margin, y: zone.y, w: colW - margin * 2, h: zone.h };
  return {
    width, height, arrange: arrangeOf(width, height), widthClass, heightClass: height < grid.lowBelow ? "low" : "regular",
    rtl: !!v.rtl, safe, zone, margin, gutter: grid.gutter, column,
  };
}

/** A stage drawn `w` × `h`, whole in the middle of `r`: its corner and its scale. */
export function stageIn(r: Rect, w: number, h: number): { x: number; y: number; s: number } {
  const s = Math.min(r.w / w, r.h / h);
  return { x: r.x + (r.w - w * s) / 2, y: r.y + (r.h - h * s) / 2, s };
}

/** The zone less the margins at its sides and `y` over and under it: where a card over the screen may stand. */
export const freeRoom = (l: Layout, y: number): Rect => ({ x: l.zone.x + l.margin, y: l.zone.y + y, w: l.zone.w - l.margin * 2, h: l.zone.h - y * 2 });

/** How high a screen's parts are, px (none: 0). The game asks for nothing: it gets what they leave. */
export interface Need { head?: number; actions?: number; extra?: number }
export interface Areas {
  /** the rows on top of the screen from side to side. The back arrow (the avatar) stands at its start, the wallet at its end; in split
   *  its start lies over the game's corner and its end is the head */
  bar: Rect;
  /** the part of those rows the game leaves free: all of them, or the panel's top */
  head: Rect;
  game: Rect;
  /** what is tapped: `need.actions` high at the bottom, or all of the panel between the head and the extra */
  actions: Rect;
  /** what may wait: below the fold (the page scrolls), in split at the panel's bottom while it fits there */
  extra: Rect;
}

/** Where a screen's parts stand in the safe zone. A part takes its rectangle and fits itself into it; the light and the pictures behind
 *  the game may go past it, nothing that is read or tapped does. Right-to-left: the panel on the left. */
export function areas(l: Layout, need: Need): Areas {
  const { head = 0, actions = 0, extra = 0 } = need, { zone } = l;
  const x = zone.x + l.margin, w = zone.w - l.margin * 2, top = zone.y + L.inset, bottom = zone.y + zone.h - L.inset;
  /** a part's height with the gap that parts it from the next one */
  const taken = (h: number): number => (h > 0 ? h + L.gap : 0);
  const from = top + taken(head), bar: Rect = { x, y: top, w, h: head };
  const below: Rect = { x, y: zone.y + zone.h, w, h: extra };
  if (l.arrange === "stack")
    return { bar, head: bar, game: { x, y: from, w, h: Math.max(0, bottom - taken(actions) - from) }, actions: { x, y: bottom - actions, w, h: actions }, extra: below };
  const P = L.panel, pw = Math.min(P.max, Math.max(P.min, zone.w * P.share)), gw = Math.max(0, w - pw - l.gutter);
  const panel = (y: number, h: number): Rect => ({ x: l.rtl ? x : x + w - pw, y, w: pw, h });
  const fits = from + taken(actions) + extra <= bottom, end = fits ? bottom - taken(extra) : bottom;
  return {
    bar, head: panel(top, head), game: { x: l.rtl ? x + w - gw : x, y: zone.y + L.air, w: gw, h: zone.h - L.air * 2 },
    actions: panel(from, Math.max(0, end - from)), extra: fits ? panel(bottom - extra, extra) : below,
  };
}

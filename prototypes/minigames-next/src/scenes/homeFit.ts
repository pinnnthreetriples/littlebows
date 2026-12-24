// The home's numbers: where every part of it stands in a window and how big it is, counted from the window's layout alone. Nothing here
// knows the stage: scenes/home.ts (`layoutAll`) puts the parts by these numbers.
import type { Layout } from "../core/layout";
import { homeLook as H } from "../design/parts/home";
import { playLook } from "../design/parts/play";
import { uiLook } from "../design/parts/ui";
import { grid } from "../design/tokens";
import { D2R, lerp } from "../fx/curves";
import { RO } from "../games/wheel/geometry";
import { legibleScale } from "../ui/pixi/kit";
import { hopAt } from "./homeHop";

export const HOME_K = H.comp.homeK;

/** The ticket as its words make it: the letters' size of «КРУТИТЬ» and of the tag, and the tag's width. */
export interface TicketWords { word: number; tagWord: number; tagW: number }

/** The numbers of a window `l`. `ticker`: there is what to show in it; `plate`: the player has a discount. */
export function homeFit(l: Layout, has: { ticker: boolean; plate: boolean }, words: TicketWords) {
  const W = l.width, Hh = l.height;
  // landscape (a wide, low window): the wheel on the left, the discount and the game cards in a column on the right
  const land = W > Hh * H.comp.landRatio;
  const colW = land ? Math.min(W - 2 * l.margin, H.comp.colMaxLand) : Math.min(W - 2 * l.margin, H.comp.colMax);
  const x0 = (W - colW) / 2;
  const sideW = land ? Math.min(H.comp.sideMax, colW * H.comp.sideShare) : colW;
  const sideX = land ? x0 + colW - sideW : x0;
  const top = l.safe.top + H.comp.topInset;
  const bottom = Hh - l.safe.bottom - H.comp.bottomInset - H.comp.bottomExtra;
  const compact = l.mode === "compact" || l.mode === "landscape";
  const avS = W < H.comp.narrowW ? H.comp.avNarrow / H.layout.avW : 1;
  // ticker
  const tickY = top + H.starsChip.h + H.comp.gap;
  const ticker = has.ticker && !compact && !land;
  const y = ticker ? tickY + H.tickerBar.h + H.comp.gap : tickY;
  // bottom: games and offer (landscape: the right column, offer on top, cards filling the rest); no discount, no plate:
  // the cards take its place
  const plate = has.plate;
  const plateRoom = plate ? H.offerBar.h + H.comp.gap : 0;
  const gw = (sideW - H.comp.cardGap) / 2;
  const gh = land ? Math.max(H.comp.landCardMin, Math.min(H.comp.landCardMax, bottom - (y + plateRoom))) : Math.max(Hh < H.comp.shortH ? H.comp.cardMinShort : H.comp.cardMin, Math.min(H.comp.cardMax, Hh * H.comp.cardShare));
  const heroTop = y;
  const hw = land ? colW - sideW - H.comp.landGap : colW;
  const cx = land ? x0 + hw / 2 : W / 2;
  let k: number, compTop: number, oy: number, gy: number;
  if (land) {
    gy = Math.min(bottom - gh, y + plateRoom);
    oy = gy - H.comp.cardGap - H.offerBar.h;
    const hh = Math.max(H.comp.heroMinLand, bottom + H.comp.bottomExtra - heroTop);
    k = Math.min(hw / H.comp.refW, hh / H.comp.refH);
    compTop = heroTop + (hh - H.comp.refH * k) * H.comp.topShare;
  } else ({ k, compTop, oy, gy } = stack(heroTop, bottom, gh, hw / H.comp.refW, plate, words));
  const heroBot = land ? bottom + H.comp.bottomExtra : (plate ? oy : gy) - H.comp.gap;
  // below the fold: the two scale cards start under the game cards (as drawn, where the first screen ends: the window
  // less 34 px)
  const appBottom = land ? bottom + H.comp.bottomInset : gy + gh;
  const moreW = Math.min(W - 2 * l.margin, H.more.layout.maxW);
  const comp = (px: number, py: number) => ({ x: cx + (px - H.comp.refMidX) * k, y: compTop + py * k });
  const wc = comp(H.comp.wheelX, H.comp.wheelY);
  // the rim spans the hero box's whole width (386 px at k = 1: 0.4327 of the wheel units)
  const homePlace = { x: wc.x, y: wc.y, s: HOME_K * k };
  const hc = comp(H.comp.haloX, H.comp.refH * H.comp.haloY);
  const bp = comp(H.comp.badgeX + H.comp.badgeDx, H.comp.badgeY + H.comp.badgeDy);
  // game stage 390 × 700 fitted in the safe area
  const availH = Hh - l.safe.top - l.safe.bottom;
  const s = Math.min(W / H.comp.stageW, availH / H.comp.stageH);
  const stageFit = { x: (W - H.comp.stageW * s) / 2, y: l.safe.top + (availH - H.comp.stageH * s) / 2, s };
  const hudAt = { x: W - l.margin - H.starsChip.w, y: l.safe.top + H.comp.topInset };
  const BK = playLook.back;
  const backAt = { x: l.rtl ? W - l.margin - BK.edge : l.margin + BK.edge, y: l.safe.top + H.comp.topInset + H.starsChip.h / 2 };
  return { W, Hh, land, colW, x0, sideW, sideX, top, avS, ticker, tickY, gw, gh, heroTop, heroBot, hw, cx, k, compTop, oy, gy, appBottom, moreW, wc, hc, bp, homePlace, stageFit, hudAt, backAt };
}

/** The edge between lo and hi where `ok` changes, by halving: the least value that is ok (`least`; ok at hi), else the
 * most (ok at lo). */
function search(lo: number, hi: number, ok: (v: number) => boolean, least: boolean): number {
  for (let i = 0; i < 16; i++) {
    const m = (lo + hi) / 2;
    if (ok(m) === least) hi = m;
    else lo = m;
  }
  return least ? hi : lo;
}

/** The ticket's scale at hero scale k: its share of the hero (`badge.k`), and not so small that the word «КРУТИТЬ» shows under
 * `badge.wordMin` px. */
export function badgeK(k: number, t: TicketWords): number {
  return Math.max(k * H.badge.k, H.badge.wordMin / (t.word * H.hop.stX));
}

/** The tag's own scale on the ticket (1 or more): its words stay legible at their narrowest in the hop. */
export function tagK(k: number, t: TicketWords): number {
  const s = badgeK(k, t);
  return legibleScale(s, t.tagWord * H.hop.stX) / s;
}

/** The first screen under the ticker (portrait): the hero (wheel, the ticket at its foot), the
 * discount plate, the game cards. As drawn for 390 × 844 while that leaves at least `comp.gap` under the hero's foot
 * (and no plate: the cards come up to its place). Else the gaps give way first (the room over the wheel, the gap
 * between the plate and the cards, the peek of the section below the cards), then the wheel gets smaller, down to
 * comp.minK of the size the window's width gives it and on down to comp.floorK of it; at the floor the plate and the
 * cards stay under the hero with the usual gaps, partly or wholly below the fold (the page scrolls). The floor gives way
 * only as far as the hero itself would leave the window. Nothing overlaps: the plate (the cards, with no plate) always
 * starts `comp.gap` under the hero's foot. */
function stack(top: number, bottom: number, gh: number, kw: number, plate: boolean, words: TicketWords): { k: number; compTop: number; oy: number; gy: number } {
  const C = H.comp, T = C.tight;
  // the cards bob up this much
  const bob = 2 * H.games.bob;
  // as drawn for 390 × 844: the cards at the bottom, the plate over them, the hero in the rest
  const gy0 = bottom - gh, oy0 = gy0 - C.cardGap - H.offerBar.h;
  const hh = Math.max(C.heroMin, oy0 - C.gap - top);
  const k0 = Math.min(kw, hh / C.refH);
  // the crown stands `heroGap` under the ticker (owner 2026-12-15: an empty strip was left there); the height that frees
  // goes to the gaps under the hero, which come out equal
  const ct0 = top + Math.min(C.heroGap, hh - C.refH * k0);
  // the stack under a hero of scale k at compTop, with the gaps t of the way to their least (0: as drawn)
  const place = (k: number, ct: number, t: number) => {
    // pushed down, the plate stands on whole pixels (it is drawn rounded anyway); as drawn, everything stays put
    const foot = ct + heroFoot(k, words), free = foot + C.gap;
    // as drawn with a plate and room to spare: the gaps hero → plate and plate → cards are the same
    const even = Math.round(foot + (gy0 - foot - H.offerBar.h) / 2);
    if (plate && t === 0 && even >= free && gy0 - even - H.offerBar.h >= C.cardGap) {
      return { k, compTop: ct, oy: even, gy: gy0, fits: true };
    }
    const oy = free > oy0 ? Math.ceil(free) : oy0;
    const gy = plate ? gy0 + (oy - oy0) + lerp(C.cardGap, Math.max(T.cardGap, grid.step), t) - C.cardGap : Math.max(oy0, free + bob);
    return { k, compTop: ct, oy, gy, fits: gy + gh <= bottom + t * C.bottomExtra };
  };
  // the hero in the window: the wheel's width size, smaller only while its foot would stand under the window's bottom
  const hero = (k: number) => top + heroFoot(k, words) <= bottom + C.bottomExtra;
  const kHero = hero(kw) ? kw : search(0, kw, hero, false);
  // the floor: not under floorK of the width's size, unless the hero itself would not fit
  const kFloor = Math.min(C.floorK * kw, kHero);
  // the window's room made the wheel smaller than the floor: the hero is whole, the rest follows under it
  if (k0 < kFloor) return place(kFloor, top, 0);
  const first = place(k0, ct0, 0);
  if (first.fits) return first;
  // the gaps give way, as little as needed
  const gaps = (t: number) => place(k0, lerp(ct0, top, t), t);
  if (gaps(1).fits) return gaps(search(0, 1, (t) => gaps(t).fits, true));
  // then the wheel: down to minK of its width's size, then on down to the floor
  const wheel = (k: number) => place(k, top, 1);
  const kMin = Math.max(kFloor, Math.min(k0, C.minK * kw));
  if (wheel(kMin).fits) return wheel(search(kMin, k0, (k) => wheel(k).fits, false));
  if (wheel(kFloor).fits) return wheel(search(kFloor, kMin, (k) => wheel(k).fits, false));
  // at the floor: the rest stays below the fold
  return place(kFloor, ct0, 0);
}

/** How far under the hero's top its lowest part reaches at hero scale k: the ticket (its notched corners and its tag, at
 * the hop's most tilted rest), the wheel's rim. */
function heroFoot(k: number, t: TicketWords): number {
  const C = H.comp;
  const ticket = (C.badgeY + C.badgeDy) * k + badgeK(k, t) * badgeLow(tagK(k, t), t.tagW);
  const rim = C.wheelY * k + RO * HOME_K * k;
  return Math.max(ticket, rim);
}

/** The ticket's body in its own units (the hop turns it): a rectangle with its corners cut off (the art's notches leave
 * them empty). */
export function bodyOutline(): { x: number; y: number }[] {
  const B = H.badge, I = B.ink, kx = B.bodyW / I.w, ky = B.bodyH / I.h;
  const [l, t, r, b] = I.box.map((v, i) => (i % 2 ? (v - I.h / 2) * ky : (v - I.w / 2) * kx));
  const cx = I.cut[0] * kx, cy = I.cut[1] * ky;
  return [[l + cx, t], [r - cx, t], [r, t + cy], [r, b - cy], [r - cx, b], [l + cx, b], [l, b - cy], [l, t + cy]].map(([x, y]) => ({ x, y }));
}

/** The ticket's lowest point in the badge's units over its whole hop (the hop turns, squashes and lifts it about its
 * pivot; the tag's capsule ends are half circles). */
function badgeLow(tk: number, tagW: number): number {
  const B = H.badge;
  const { ends, r } = tagEnds(tk, tagW);
  const px = B.bodyW * (B.pivotX - 0.5), py = B.bodyH * (B.pivotY - 0.5);
  let low = -Infinity;
  for (let i = 0; i < 60; i++) {
    const h = hopAt(i / 60), sn = Math.sin(h.rot * D2R), cs = Math.cos(h.rot * D2R);
    // as the hop sets it: the inner turned and squashed about the pivot, standing at x = px and y = its jump; a round
    // end becomes an ellipse as tall as r·|(sx·sin, sy·cos)|
    const y = (p: { x: number; y: number }) => h.ty + (p.x - px) * h.sx * sn + (p.y - py) * h.sy * cs;
    low = Math.max(low, ...bodyOutline().map(y), ...ends.map((p) => y(p) + r * Math.hypot(h.sx * sn, h.sy * cs)));
  }
  return low;
}

/** The tag's capsule in the ticket's units: the middles of its round ends and their radius (drawn `inset` inside its
 * frame). */
export function tagEnds(tk: number, tagW: number, x: number = H.badge.tag.x): { ends: { x: number; y: number }[]; r: number } {
  const TG = H.badge.tag;
  const r = (uiLook.tag.h / 2 - TG.inset) * tk, e = Math.max(0, tagW / 2 - uiLook.tag.h / 2) * tk, tc = Math.cos(TG.turn * D2R), ts = Math.sin(TG.turn * D2R);
  return { ends: [-1, 1].map((sx) => ({ x: x + sx * e * tc, y: TG.y + sx * e * ts })), r };
}

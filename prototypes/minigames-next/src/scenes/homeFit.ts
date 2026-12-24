// The home's numbers: where every part of it stands in a window and how big it is, counted from the window's layout alone. Nothing here
// knows the stage: scenes/home.ts (`layoutAll`) puts the parts by these numbers. On an upright phone the hero, the discount and the cards
// share one column (`stack`); in a window wider than tall the wheel has the game's part of it and the rest its panel (`beside`).
import { areas, stageIn, type Areas, type Layout, type Rect } from "../core/layout";
import { homeLook as H } from "../design/parts/home";
import { pedestalLook } from "../design/parts/pedestal";
import { playLook } from "../design/parts/play";
import { slideLook } from "../design/parts/slide";
import { uiLook } from "../design/parts/ui";
import { grid, legible, legibleScale } from "../design/tokens";
import { D2R, lerp } from "../fx/curves";
import { showFit, wheelFit, type Show, type Stand, type WheelFit } from "../games/wheel/fit";
import { K0, RO } from "../games/wheel/geometry";
import { hopAt } from "./homeHop";

export const HOME_K = H.comp.homeK;

/** The ticket as its words make it: the letters' size of «КРУТИТЬ» and of the tag, and the tag's width. */
export interface TicketWords { word: number; tagWord: number; tagW: number }
/** What the home has to show now: lines for the ticker, a discount, how many gifts to save for. */
export interface HomeHas { ticker: boolean; plate: boolean; gifts: number }

type At = { x: number; y: number };
export interface HomeFit {
  /** the top row: its corner and width, the avatar's size; `mirror`: right-to-left with the panel on the left, the wallet over it */
  top: { x: number; y: number; w: number; av: number; mirror: boolean };
  /** the ticker's top (null: no ticker) */
  ticker: number | null;
  /** the day wheel, the light behind it, and the part of the window the hero has: a tap in it enters the game, a swipe goes to the night.
   *  `k`: the hero's scale (1: the rim 386 px wide) */
  hero: Rect & { k: number; wheel: Stand; halo: At };
  /** the ticket's middle and size and the x its tag ends before. `stays`: it stands in the panel, a button of its own there, and waits
   *  in the game for the next spin; else it leaves with the home */
  ticket: At & { s: number; end: number; stays: boolean };
  plate: At & { w: number };
  /** each card is `w` × `h` */
  cards: Rect & { mirror: boolean };
  /** the gifts' section, one card under another or side by side; `fold`: it starts under the first screen, the page scrolls to it */
  gifts: At & { w: number; cols: 1 | 2; fold: boolean };
  /** the way to the door: the tab at the edge `x`, with `past` px of the screen after it; the night's turntable: how far the wheel leaves (`travel`) and how far the door waits
   *  (`wait`), between which shares of the way the door comes in, the lowest its foot may stand, the width its light is counted from; `key`: where the key tag stands (null: on
   *  the door, under its lock) */
  night: { tab: At & { past: number }; travel: number; wait: number; fade: readonly [number, number]; foot: number; light: number; key: (At & { s: number }) | null };
  /** the wheel's game: the wheel itself, where a finger takes it, where the turbo's salute shows */
  wheel: WheelFit;
  pad: Rect;
  show: Show;
  /** «ЖМИ!», the hint over it (`word`: its plate's place from the finger, else as drawn), the next play's price under the wheel (null: the ticket says it) */
  meter: Stand;
  hint: Stand & { word?: At };
  price: Stand | null;
  /** the 390 × 700 stage of the win window */
  stage: { x: number; y: number; s: number };
}

/** the wheel on its stand, and the stage of its game on an upright phone (its camera's two places: `homeLook.camera`) */
const SHAPE = { rim: RO, crown: H.comp.pointerUp / HOME_K, foot: pedestalLook.layout.footBelowRim };
const STAGE = { w: H.comp.stageW, h: H.comp.stageH, x: H.comp.stageMidX, y0: H.camera.y0, y1: H.camera.y1, k0: K0, k1: 1 };

/** The numbers of a window `l`. */
export function homeFit(l: Layout, has: HomeHas, words: TicketWords): HomeFit {
  const a = areas(l, { head: H.starsChip.h }), wheel = wheelFit(l, a.game, SHAPE, STAGE);
  return {
    ...(l.arrange === "split" ? beside(l, a, has, words, wheel) : column(l, a, has, words)),
    wheel, show: showFit(l, a.game, wheel), stage: stageIn(l.zone, H.comp.stageW, H.comp.stageH),
  };
}
type Placed = Omit<HomeFit, "wheel" | "show" | "stage">;

/** The hero as drawn for a 386 × 496 box: the light behind the wheel at `k`, from the wheel's middle. */
const HALO = { x: H.comp.haloX - H.comp.wheelX, y: H.comp.refH * H.comp.haloY - H.comp.wheelY };
const avatarK = (l: Layout): number => (l.zone.w < H.comp.narrowW ? H.comp.avNarrow / H.layout.avW : 1);
const tabAt = (l: Layout, y: number) => (l.rtl ? { x: l.zone.x, y, past: l.zone.x } : { x: l.zone.x + l.zone.w, y, past: l.width - l.zone.x - l.zone.w });

/** One column in the middle of the window: the ticker, the hero with the ticket on its rim, the plate, the cards, the gifts under the fold. */
function column(l: Layout, { bar }: Areas, has: HomeHas, words: TicketWords): Placed {
  const C = H.comp, W = l.width, Hh = l.height, cx = l.zone.x + l.zone.w / 2;
  const w = Math.min(bar.w, C.colMax), x = cx - w / 2, bottom = Hh - l.safe.bottom - C.bottomInset - C.bottomExtra;
  const tickY = bar.y + H.starsChip.h + C.gap, ticker = has.ticker && l.heightClass === "regular";
  const top = ticker ? tickY + H.tickerBar.h + C.gap : tickY;
  const gh = Math.max(Hh < C.shortH ? C.cardMinShort : C.cardMin, Math.min(C.cardMax, Hh * C.cardShare));
  const { k, compTop, oy, gy } = stack(top, bottom, gh, w / C.refW, has.plate, words);
  // out of the screen
  const travel = Math.max(w / 2, W - cx) + RO * HOME_K * k * slideLook.turn.rest;
  const comp = (px: number, py: number): At => ({ x: cx + (px - C.refMidX) * k, y: compTop + py * k });
  // the rim spans the hero box's whole width (386 px at k = 1: 0.4327 of the wheel units)
  const at = comp(C.wheelX, C.wheelY), foot = (has.plate ? oy : gy) - C.gap;
  const s = stageIn(l.zone, C.stageW, C.stageH), on = (p: At): Stand => ({ x: s.x + p.x * s.s, y: s.y + p.y * s.s, k: s.s });
  return {
    top: { x, y: bar.y, w, av: avatarK(l), mirror: false },
    ticker: ticker ? tickY : null,
    hero: { x, y: top, w, h: foot - top, k, wheel: { ...at, k: HOME_K * k }, halo: { x: at.x + HALO.x * k, y: at.y + HALO.y * k } },
    ticket: { ...comp(C.badgeX + C.badgeDx, C.badgeY + C.badgeDy), s: badgeK(k, words), end: l.zone.x + l.zone.w, stays: false },
    plate: { x, y: oy, w },
    cards: { x, y: gy, w: (w - C.cardGap) / 2, h: gh, mirror: false },
    // below the fold: the two scale cards start under the game cards (as drawn, where the first screen ends: the window less 34 px)
    gifts: { x, y: gy + gh, w, cols: 1, fold: true },
    night: { tab: tabAt(l, at.y), foot, light: w, key: null, fade: slideLook.turn.fade, travel, wait: travel },
    pad: { x: 0, y: 0, w: W, h: Hh },
    meter: on({ x: C.stageMidX, y: C.meterY }),
    hint: on(playLook.tap),
    price: on(playLook.price),
  };
}

/** The wheel in the game's part of the window, where it stays in its game, and the panel: the wallet, the plate, the cards, the gifts
 *  where they fit, the ticket at the bottom. */
function beside(l: Layout, a: Areas, has: HomeHas, words: TicketWords, { idle, near }: WheelFit): Placed {
  const P = H.panel, G = H.more.layout, { bar, game, actions: room } = a, k = idle.k / HOME_K, side = l.rtl ? -1 : 1;
  const p = panelFit(l, room, has, words), show = showFit(l, game, { idle, near: idle, u: 1 });
  // what waits under the fold starts under the hero
  const foot = Math.min(game.y + game.h, p.gifts === null ? p.fold : Infinity);
  const travel = game.w / 2 + idle.k * RO * slideLook.turn.rest, D = slideLook.turn.beside;
  // the bar and its hint in the panel's middle, at the bottom: the ticket's place
  const M = P.meter, mk = Math.min(M.max, room.w / M.w), mx = room.x + room.w / 2, my = p.bottom - (M.h * mk) / 2;
  const tip = { x: near.x + side * P.finger.x * near.k * RO, y: Math.min(near.y, l.zone.y + l.zone.h - P.finger.h) };
  return {
    top: { x: bar.x, y: bar.y, w: bar.w, av: avatarK(l), mirror: l.rtl },
    ticker: null,
    hero: { ...game, h: foot - game.y, k, wheel: idle, halo: { x: idle.x + HALO.x * k, y: idle.y + HALO.y * k } },
    ticket: { ...p.ticket, end: room.x + room.w, stays: true },
    plate: { x: room.x, y: p.plate, w: room.w },
    cards: { x: room.x, y: p.cards, w: p.cardW, h: p.cardH, mirror: l.rtl },
    // under the fold side by side over the whole safe width
    gifts: p.gifts === null ? { x: bar.x, y: p.fold - G.top, w: bar.w, cols: 2, fold: true } : { x: room.x, y: p.gifts - G.top, w: room.w, cols: 1, fold: false },
    night: {
      tab: tabAt(l, p.ticket.y), foot, light: H.comp.refW * k, fade: D.fade, travel, wait: travel * D.near,
      key: { x: p.ticket.x, y: p.ticket.y, s: p.ticket.s * P.key },
    },
    pad: { x: show.x, y: 0, w: show.w, h: l.height },
    meter: { x: mx, y: my, k: mk },
    hint: { ...tip, k: 1, word: { x: mx - tip.x, y: my - (M.h * mk) / 2 - M.hint - uiLook.hint.h / 2 - tip.y } },
    price: null,
  };
}

/** the ticket's size and its tag's follow from each other: so many turns bring them together */
const SETTLE = 6; // not-look: a count of steps
/** The panel's parts from the wallet down in its rectangle `r`: tops, the cards' size, the ticket's middle. The ticket and the cards divide
 *  the height the rest leaves; what none of them can use goes evenly into the gaps. In a window too low the gaps give way first, then the
 *  ticket, down to letters just legible. */
function panelFit(l: Layout, r: Rect, has: HomeHas, words: TicketWords) {
  const P = H.panel, C = H.comp, G = H.more.layout, T = P.ticket;
  const cardW = (r.w - C.cardGap) / 2, cardMax = cardW * P.cardTall, cardMin = l.height < C.shortH ? C.cardMinShort : C.cardMin;
  const giftsH = has.gifts * G.cardH + Math.max(0, has.gifts - 1) * G.gap;
  // the ticket over its whole hop at size `s` (its tag is larger to it the smaller it is)
  const letters = words.word * H.hop.stX, least = legible.px / letters, usual = H.badge.wordMin / letters;
  const reachAt = (s: number) => ticketReach(tagK(s, words), words.tagW);
  // the tab stands past the ticket at the panel's outer side
  const tab = slideLook.tab.visible - l.margin + T.tab, { l: left, r: right } = reachAt(least), most = Math.min(T.max, (r.w - tab) / (right - left));
  const fold = l.height - Math.max(P.peek, l.safe.bottom);
  const place = (gap: number, inside: boolean) => {
    const y0 = r.y + (gap - P.gap), y1 = inside ? r.y + r.h : Math.min(r.y + r.h, fold - P.over);
    const gaps = [has.plate, inside && giftsH > 0, true].filter(Boolean).length;
    const free = y1 - y0 - (has.plate ? H.offerBar.h : 0) - (inside ? giftsH : 0) - gaps * gap;
    let s: number = usual, cardH = 0, reach = reachAt(s);
    // (its size and its tag's settle on each other)
    for (let i = 0; i < SETTLE; i++) {
      const tall = reach.b - reach.t;
      s = Math.min(most, Math.max(usual, (free * T.share) / tall));
      cardH = free - s * tall;
      if (cardH > cardMax) s = Math.min(most, (free - cardMax) / tall);
      else if (cardH < cardMin) s = Math.min(most, Math.max(least, (free - cardMin) / tall));
      cardH = Math.min(cardMax, free - s * tall);
      reach = reachAt(s);
    }
    const step = gap + Math.max(0, free - cardH - s * (reach.b - reach.t)) / (gaps + 1);
    return { y0: y0 + step - gap, y1, step, s, cardH, reach, roomy: cardH >= cardMin && s >= usual };
  };
  const own = place(P.gap, giftsH > 0), inside = giftsH > 0 && own.roomy && own.cardH >= C.cardMin;
  const usualGaps = inside ? own : place(P.gap, false), f = usualGaps.roomy ? usualGaps : place(P.tight, false);
  const plate = f.y0, cards = plate + (has.plate ? H.offerBar.h + f.step : 0), gifts = cards + f.cardH + f.step;
  // in the panel's middle, unless its size takes it to the tab (its star sticks out on the left)
  const half = l.rtl ? H.badge.starSize / 2 - H.hero.badgeStar.x : f.reach.r, off = Math.min(r.w / 2, r.w - tab - half * f.s);
  return {
    plate, cards, cardW, cardH: f.cardH, gifts: inside ? gifts : null, fold, bottom: f.y1,
    ticket: { x: l.rtl ? r.x + r.w - off : r.x + off, y: f.y1 - f.reach.b * f.s, s: f.s },
  };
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

/** The tag's own scale on a ticket of size `s` (1 or more): its words stay legible at their narrowest in the hop. */
export const tagK = (s: number, t: TicketWords): number => legibleScale(s, t.tagWord * H.hop.stX) / s;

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
  const s = badgeK(k, t), ticket = (C.badgeY + C.badgeDy) * k + s * ticketReach(tagK(s, t), t.tagW).b;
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

/** How far the ticket reaches from its place, in the badge's units, over its whole hop (the hop turns, squashes and lifts it about its
 * pivot; the tag's capsule ends are half circles). */
export function ticketReach(tk: number, tagW: number): { l: number; t: number; r: number; b: number } {
  const B = H.badge, body = bodyOutline();
  const { ends, r } = tagEnds(tk, tagW);
  const px = B.bodyW * (B.pivotX - 0.5), py = B.bodyH * (B.pivotY - 0.5);
  const out = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
  for (let i = 0; i < 60; i++) {
    const h = hopAt(i / 60), sn = Math.sin(h.rot * D2R), cs = Math.cos(h.rot * D2R);
    // as the hop sets it: the inner turned and squashed about the pivot, standing at x = px and y = its jump; a round
    // end becomes an ellipse with the half sizes r·|(sx·cos, sy·sin)| and r·|(sx·sin, sy·cos)|
    const add = (p: At, rx: number, ry: number) => {
      const x = px + (p.x - px) * h.sx * cs - (p.y - py) * h.sy * sn, y = h.ty + (p.x - px) * h.sx * sn + (p.y - py) * h.sy * cs;
      out.l = Math.min(out.l, x - rx);
      out.r = Math.max(out.r, x + rx);
      out.t = Math.min(out.t, y - ry);
      out.b = Math.max(out.b, y + ry);
    };
    for (const p of body) add(p, 0, 0);
    for (const p of ends) add(p, r * Math.hypot(h.sx * cs, h.sy * sn), r * Math.hypot(h.sx * sn, h.sy * cs));
  }
  return out;
}

/** The tag's capsule in the ticket's units: the middles of its round ends and their radius (drawn `inset` inside its
 * frame). */
export function tagEnds(tk: number, tagW: number, x: number = H.badge.tag.x): { ends: { x: number; y: number }[]; r: number } {
  const TG = H.badge.tag;
  const r = (uiLook.tag.h / 2 - TG.inset) * tk, e = Math.max(0, tagW / 2 - uiLook.tag.h / 2) * tk, tc = Math.cos(TG.turn * D2R), ts = Math.sin(TG.turn * D2R);
  return { ends: [-1, 1].map((sx) => ({ x: x + sx * e * tc, y: TG.y + sx * e * ts })), r };
}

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

/** The ticket as its words make it: the letters' size of the word («КРУТИТЬ») and of the tag, and the tag's width. */
export interface TicketWords { word: number; tagWord: number; tagW: number }
/** What the home has to show now: lines for the ticker, a discount, how many gifts to save for. */
export interface HomeHas { ticker: boolean; plate: boolean; lesson?: boolean; gifts: number }

type At = { x: number; y: number };
export interface HomeFit {
  /** the top row: its corner and width, the avatar's size; `mirror`: right-to-left with the panel on the left, the wallet over it */
  top: { x: number; y: number; w: number; av: number; mirror: boolean };
  /** the ticker's top (null: no ticker) */
  ticker: number | null;
  /** the day wheel, the light behind it, and the part of the window the hero has: a tap in it enters the game.
   *  `k`: the hero's scale (1: the rim 386 px wide) */
  hero: Rect & { k: number; wheel: Stand; halo: At };
  /** the ticket's middle and size and the x its tag ends before. `stays`: it stands in the panel, a button of its own there, and waits
   *  in the game for the next spin; else it leaves with the home */
  ticket: At & { s: number; end: number; stays: boolean };
  plate: At & { w: number };
  /** each card is `w` × `h` */
  cards: Rect & { mirror: boolean };
  /** the gifts' section, one card under another or side by side; `fold`: it starts under the first screen, the page scrolls to it;
   *  `alike`: the words of both are one size (on an upright phone each has its own, the look the owner has accepted) */
  gifts: At & { w: number; cols: 1 | 2; fold: boolean; alike: boolean };
  /** the way to the door: the tab at the edge `x`, with `past` px of the screen after it; the part of the page a swipe starts in; the night's turntable: how far the wheel leaves
   *  (`travel`) and how far the door waits (`wait`), between which shares of the way the door comes in, the height its heart stands at (`wy`:
   *  the wheel's, whose size it has), the lowest its foot may stand, the width its light is counted from, the size of the key tag on it */
  night: { tab: At & { past: number }; swipe: Rect; travel: number; wait: number; fade: readonly [number, number]; wy: number; foot: number; light: number; tagK: number };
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
const STAGE = { w: H.comp.stageW, h: H.comp.stageH, x: H.comp.stageMidX, y0: H.camera.y0, y1: H.camera.y1, k0: K0, k1: 1, grow: H.camera.tense };

/** The numbers of a window `l`. `words`: the ticket as it is now; `ever`: its smallest letters and its widest tag of all it may ever say. */
export function homeFit(l: Layout, has: HomeHas, words: TicketWords, ever: TicketWords = words): HomeFit {
  const a = areas(l, { head: H.starsChip.h }), wheel = wheelFit(l, a.game, SHAPE, STAGE), show = showFit(l, a.game);
  return {
    ...(l.arrange === "split" ? beside(l, a, has, ever, wheel, show) : column(l, a, has, words)),
    wheel, show, stage: stageIn(l.zone, H.comp.stageW, H.comp.stageH),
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
  let fit = stack(top, bottom, gh, w / C.refW, has.plate, words);
  // While the lesson is open, leave the discount's space for its card only if the wheel would otherwise grow into it.
  if (has.lesson && !has.plate) {
    const compact = stack(top, bottom, gh, w / C.refW, true, words);
    if (compact.k < fit.k) fit = compact;
  }
  const { k, compTop, oy, gy } = fit;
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
    gifts: { x, y: gy + gh, w, cols: 1, fold: true, alike: false },
    night: { tab: tabAt(l, at.y), swipe: { x, y: top, w, h: foot - top }, wy: at.y, foot, light: w, tagK: badgeK(k, words), fade: slideLook.turn.fade, travel, wait: travel },
    pad: { x: 0, y: 0, w: W, h: Hh },
    meter: on({ x: C.stageMidX, y: C.meterY }),
    hint: on(playLook.tap),
    price: on(playLook.price),
  };
}

/** The wheel in the game's part of the window, where it stays in its game, and the panel: the wallet, the plate, the cards, the gifts
 *  where they fit, the ticket at the bottom. */
function beside(l: Layout, a: Areas, has: HomeHas, ever: TicketWords, { idle, near }: WheelFit, show: Show): Placed {
  const P = H.panel, G = H.more.layout, C = H.comp, { bar, game, actions: room } = a, k = idle.k / HOME_K, side = l.rtl ? -1 : 1;
  const p = panelFit(l, room, has, ever);
  // what waits under the fold starts under the hero
  const foot = p.inside ? game.y + game.h : Math.min(game.y + game.h, p.fold);
  // the home's wheel has no stand yet: with its crown it hangs in the middle of the height it has, and in the game goes up over the stand
  const wheel: Stand = { ...idle, y: (game.y + foot + SHAPE.crown * idle.k) / 2 };
  const travel = game.w / 2 + idle.k * RO * slideLook.turn.rest, D = slideLook.turn.beside;
  // the bar and its hint in the panel's middle, at the bottom: the ticket's place
  const M = P.meter, mk = Math.min(M.max, room.w / M.w), mx = room.x + room.w / 2, my = p.bottom - (M.h * mk) / 2;
  const tip = { x: near.x + side * P.finger.x * near.k * RO, y: Math.min(near.y, l.zone.y + l.zone.h - P.finger.h) };
  return {
    top: { x: bar.x, y: bar.y, w: bar.w, av: avatarK(l), mirror: l.rtl },
    ticker: null,
    hero: { ...game, h: foot - game.y, k, wheel, halo: { x: wheel.x + HALO.x * k, y: wheel.y + HALO.y * k } },
    ticket: { ...p.ticket, end: room.x + room.w, stays: true },
    plate: { x: room.x, y: p.plate, w: room.w },
    // under the fold everything stands side by side over the whole safe width: the cards the panel has no room for, then the gifts
    cards: p.cardH ? { x: room.x, y: p.cards, w: p.cardW, h: p.cardH, mirror: l.rtl } : { x: bar.x, y: p.fold, w: (bar.w - C.cardGap) / 2, h: C.cardMax, mirror: l.rtl },
    gifts: { alike: true, ...(p.inside ? { x: room.x, y: p.gifts - G.top, w: room.w, cols: 1, fold: false } : { x: bar.x, y: p.fold + (p.cardH ? 0 : C.cardMax + C.cardGap) - G.top, w: bar.w, cols: 2, fold: true }) },
    // (the hero and the panel have the whole window, and so has a swipe, wherever the page is scrolled to)
    night: { tab: tabAt(l, p.ticket.y), swipe: { x: 0, y: 0, w: l.width, h: Infinity }, wy: idle.y, foot, light: C.refW * k, tagK: badgeK(k, ever), fade: D.fade, travel, wait: travel * D.near },
    pad: { x: show.x, y: 0, w: show.w, h: l.height },
    meter: { x: mx, y: my, k: mk },
    hint: { ...tip, k: 1, word: { x: mx - tip.x, y: my - (M.h * mk) / 2 - M.hint - uiLook.hint.h / 2 - tip.y } },
    price: null,
  };
}

/** the ticket's size and its tag's follow from each other: so many turns bring them together, to this part of a pixel */
const SETTLE = 6, EPS = 0.01; // not-look: a count of steps, their error
/** The panel's parts from the wallet down in its rectangle `r`: tops, the cards' size, the ticket's middle. The ticket goes first: its size and
 *  place are those it has with no discount, and with every word it may ever say. Then the plate, and the cards get the rest; where that is
 *  under their least height even at the tight gaps, they go under the fold to the gifts (`cardH` 0). The gifts stand in the panel only where
 *  they would with a discount too. What nobody can use goes evenly into the gaps. */
function panelFit(l: Layout, r: Rect, has: HomeHas, ever: TicketWords) {
  const P = H.panel, C = H.comp, G = H.more.layout, T = P.ticket, plateH = H.offerBar.h;
  const cardW = (r.w - C.cardGap) / 2, cardMax = cardW * P.cardTall, cardMin = l.height < C.shortH ? C.cardMinShort : C.cardMin;
  const giftsH = has.gifts * G.cardH + Math.max(0, has.gifts - 1) * G.gap;
  const fold = l.height - Math.max(P.peek, l.safe.bottom), clear = Math.min(r.y + r.h, fold - P.over);
  /** a part with the gap under it */
  const part = (h: number, gap: number): number => (h ? h + gap : 0);
  // with tight gaps the first one, under the wallet, gives way too
  const room = (bottom: number, gap: number): number => bottom - r.y - (gap - P.gap);
  /** the cards over a ticket `tall` px high that ends at `bottom` */
  const cardsIn = (bottom: number, tall: number, plate: number, gifts: number, gap: number): number =>
    room(bottom, gap) - tall - part(plate, gap) - part(gifts, gap) - gap;

  // the ticket over its whole hop at size `s` (its tag is larger to it the smaller it is), at least so big that its letters can be read
  const letters = ever.word * H.hop.stX, least = legible.px / letters, usual = H.badge.wordMin / letters;
  const reachAt = (s: number) => ticketReach(tagK(s, ever), ever.tagW);
  // the tab stands past the ticket at the panel's outer side
  const tab = slideLook.tab.visible - l.margin + T.tab;
  /** the ticket's share of the `free` px it divides with the cards; what the cards cannot use is its own too */
  const divide = (free: number) => {
    let s: number = usual, reach = reachAt(s);
    // (its size and its tag's settle on each other)
    for (let i = 0; i < SETTLE; i++) {
      const tall = reach.b - reach.t, most = Math.min(T.max, (r.w - tab) / (reach.r - reach.l)), fair = Math.min(most, Math.max(usual, (free * T.share) / tall)), cards = free - fair * tall;
      s = cards > cardMax ? Math.min(most, (free - cardMax) / tall) : cards < cardMin ? Math.min(most, Math.max(least, (free - cardMin) / tall)) : fair;
      reach = reachAt(s);
    }
    const tall = s * (reach.b - reach.t);
    return { s, reach, tall, roomy: s >= usual && free - tall >= cardMin - EPS };
  };
  const ticketIn = (bottom: number, gifts: number) => {
    const own = divide(cardsIn(bottom, 0, 0, gifts, P.gap));
    return own.roomy ? own : divide(cardsIn(bottom, 0, 0, gifts, P.tight));
  };
  const beside = ticketIn(r.y + r.h, giftsH), inside = giftsH > 0 && beside.roomy && cardsIn(r.y + r.h, beside.tall, plateH, giftsH, P.tight) >= cardMin - EPS;
  const bottom = inside ? r.y + r.h : clear, t = inside ? beside : ticketIn(bottom, 0), plate = has.plate ? plateH : 0, gifts = inside ? giftsH : 0;

  const cardsAt = (gap: number): number => cardsIn(bottom, t.tall, plate, gifts, gap);
  const gap = cardsAt(P.gap) >= cardMin - EPS ? P.gap : P.tight, own = cardsAt(gap), cardH = own >= cardMin - EPS ? Math.min(cardMax, own) : 0;
  // (with no cards the gap that was theirs is free too)
  const parts = [plate, cardH, gifts].filter(Boolean).length, spare = own + (cardH ? -cardH : gap), step = gap + spare / (parts + 1);
  const y0 = r.y + step - P.gap, cards = y0 + part(plate, step);
  // in the panel's middle, unless its size takes it to the tab (its star sticks out on the left)
  const half = l.rtl ? H.badge.starSize / 2 - H.hero.badgeStar.x : t.reach.r, off = Math.min(r.w / 2, r.w - tab - half * t.s);
  return {
    plate: y0, cards, cardW, cardH, gifts: cards + part(cardH, step), inside, fold, bottom,
    ticket: { x: l.rtl ? r.x + r.w - off : r.x + off, y: bottom - t.reach.b * t.s, s: t.s },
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
 * (with no plate the hero has its room too; once the wheel is as wide as the window lets it, the cards come up). Else
 * the gaps give way first (the room over the wheel, the gap between the plate and the cards, the peek of the section
 * below the cards), then the wheel gets smaller, down to comp.minK of the size the window's width gives it and on down
 * to comp.floorK of it; at the floor the plate and the cards stay under the hero with the usual gaps, partly or wholly
 * below the fold (the page scrolls). The floor gives way only as far as the hero itself would leave the window. Nothing
 * overlaps: the plate (the cards, with no plate) always starts `comp.gap` under the hero's foot. */
function stack(top: number, bottom: number, gh: number, kw: number, plate: boolean, words: TicketWords): { k: number; compTop: number; oy: number; gy: number } {
  const C = H.comp, T = C.tight;
  // the cards bob up this much
  const bob = 2 * H.games.bob;
  // as drawn for 390 × 844: the cards at the bottom, the plate over them, the hero in the rest
  const gy0 = bottom - gh, oy0 = gy0 - C.cardGap - H.offerBar.h;
  // (no plate: its room is the hero's, down to the cards at the bottom, less their bob)
  const hh = Math.max(C.heroMin, (plate ? oy0 : gy0 - bob) - C.gap - top);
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

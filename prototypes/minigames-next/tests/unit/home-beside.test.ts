// The home and the wheel's game in a window wider than tall (a phone on its side, a tablet, a computer): the wheel in the game's part of
// it, the rest in the panel at its side. Checked as rectangles in every such window, with a notch on either side, in both directions.
import { describe, expect, it } from "vitest";
import { areas, computeLayout, type Insets, type Layout, type Rect } from "../../src/core/layout";
import { homeLook as H } from "../../src/design/parts/home";
import { pedestalLook } from "../../src/design/parts/pedestal";
import { slideLook } from "../../src/design/parts/slide";
import { uiLook } from "../../src/design/parts/ui";
import { legible, touch } from "../../src/design/tokens";
import { RO } from "../../src/games/wheel/geometry";
import { HOME_K, homeFit, tagK, ticketReach, type HomeFit } from "../../src/scenes/homeFit";
import { SIDE, WIDE } from "../windows";

const E = 0.01;
const WORDS = { word: 20, tagWord: 14, tagW: 138 }, GIFTS = 2, CROWN = H.comp.pointerUp / HOME_K;
const none: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
const NOTCHES: [string, Insets][] = [["", none], [" notch left", { ...none, left: 47, bottom: 21 }], [" notch right", { ...none, right: 47, bottom: 21 }], [" top bar", { ...none, top: 32 }]];

interface Case { name: string; l: Layout; f: HomeFit; plate: boolean; panel: Rect; game: Rect }
const CASES: Case[] = [...SIDE, ...WIDE].flatMap(([width, height]) => NOTCHES.flatMap(([at, safe]) => [false, true].flatMap((rtl) => [false, true].map((plate) => {
  const l = computeLayout({ width, height, safe, rtl }), a = areas(l, { head: H.starsChip.h });
  const f = homeFit(l, { ticker: true, plate, gifts: GIFTS }, WORDS);
  return { name: `${width}x${height}${at}${rtl ? " rtl" : ""}${plate ? " discount" : ""}`, l, f, plate, panel: a.actions, game: a.game };
})))).filter((c) => c.l.arrange === "split");

/** where the window ends for what stands in the panel: what does not fit starts there */
const foldOf = (l: Layout): number => l.height - Math.max(l.safe.bottom, H.panel.peek);
/** the panel had no room for the cards: they wait under the fold with the gifts */
const cardsFold = ({ l, f }: Case): boolean => f.cards.y >= foldOf(l) - E;

/** the panel's parts from the wallet down, as they are seen */
function parts(c: Case): Record<string, Rect> {
  const { l, f, plate } = c;
  const G = H.more.layout, t = ticketReach(tagK(f.ticket.s, WORDS), WORDS.tagW), k = f.ticket.s, a = areas(l, { head: H.starsChip.h });
  const rows = GIFTS / f.gifts.cols;
  return {
    wallet: a.head,
    ...(plate ? { plate: { ...f.plate, h: H.offerBar.h } } : {}),
    ...(cardsFold(c) ? {} : { cards: { ...f.cards, w: f.cards.w * 2 + H.comp.cardGap } }),
    ...(f.gifts.fold ? {} : { gifts: { x: f.gifts.x, y: f.gifts.y + G.top, w: f.gifts.w, h: rows * G.cardH + (rows - 1) * G.gap } }),
    ticket: { x: f.ticket.x + t.l * k, y: f.ticket.y + t.t * k, w: (t.r - t.l) * k, h: (t.b - t.t) * k },
  };
}
const tab = ({ l, f }: Case): Rect => {
  const v = slideLook.tab.visible, zone = Math.max(touch.min, slideLook.tab.zone);
  return { x: l.rtl ? f.night.tab.x : f.night.tab.x - v, y: f.night.tab.y - zone / 2, w: v, h: zone };
};
const inside = (r: Rect, z: Rect, name: string) => {
  expect(r.x, `${name}: left`).toBeGreaterThanOrEqual(z.x - E);
  expect(r.y, `${name}: top`).toBeGreaterThanOrEqual(z.y - E);
  expect(r.x + r.w, `${name}: right`).toBeLessThanOrEqual(z.x + z.w + E);
  expect(r.y + r.h, `${name}: bottom`).toBeLessThanOrEqual(z.y + z.h + E);
};
const apart = (a: Rect, b: Rect, name: string) =>
  expect(Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) <= E || Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) <= E, `${name} lie on each other`).toBe(true);
/** the wheel with its pointer's crown */
const wheel = (s: { x: number; y: number; k: number }): Rect => ({ x: s.x - RO * s.k, y: s.y - (RO + CROWN) * s.k, w: 2 * RO * s.k, h: (2 * RO + CROWN) * s.k });

describe("the home beside its panel", () => {
  it("there are such windows", () => expect(CASES.length).toBe((SIDE.length + 4) * NOTCHES.length * 4));

  it("the wheel is whole in the safe zone, large, and the game's wheel is the same one", () => {
    for (const { name, l, f, game } of CASES) {
      const w = wheel(f.hero.wheel);
      inside(w, l.zone, name);
      inside(w, { ...game, y: l.zone.y, h: l.zone.h }, `${name} in the game's part`);
      // at least this much of the height, unless the width is what holds it
      if (w.w < game.w - 1) expect((2 * RO * f.hero.wheel.k) / l.zone.h, name).toBeGreaterThan(0.73);
      expect(f.hero.wheel, name).toMatchObject({ x: f.wheel.idle.x, k: f.wheel.idle.k });
      expect(f.hero.wheel.x, name).toBeCloseTo(game.x + game.w / 2, 5);
      // the game's: under the top line, its stand whole, but for a low window, where the foot is under the edge
      expect(wheel(f.wheel.idle).y, name).toBeCloseTo(game.y, 5);
      const foot = f.wheel.idle.y + (RO + pedestalLook.layout.footBelowRim) * f.wheel.idle.k;
      if (l.heightClass === "regular") expect(foot, name).toBeLessThanOrEqual(l.zone.y + l.zone.h + E);
      // what lies at the foot goes with it
      expect(f.wheel.cut, name).toBe(foot > l.height);
    }
  });

  it("there are windows of both kinds: the stand whole, its foot under the edge", () => expect(new Set(CASES.map((c) => c.f.wheel.cut)).size).toBe(2));

  it("the home's wheel, which has no stand, hangs with its crown in the middle of its height", () => {
    for (const { name, f } of CASES) {
      const w = wheel(f.hero.wheel), over = w.y - f.hero.y, under = f.hero.y + f.hero.h - w.y - w.h;
      expect(over, name).toBeCloseTo(under, 5);
      expect(over, name).toBeGreaterThanOrEqual(0);
      // (the door fills the height as the wheel's game does)
      expect(f.night.wy, name).toBe(f.wheel.idle.y);
    }
  });

  it("the camera comes nearer on the same axis, under the same top line, and the whole rim stays between the safe side and the panel", () => {
    for (const { name, l, f, panel } of CASES) {
      const { idle, near } = f.wheel, w = wheel(near);
      expect(near.x, name).toBe(idle.x);
      expect(w.y, name).toBeCloseTo(wheel(idle).y, 5);
      // even as large as it grows just before it stops
      const r = RO * near.k * (1 + H.camera.tense), [from, to] = l.rtl ? [panel.x + panel.w, l.zone.x + l.zone.w] : [l.zone.x, panel.x];
      expect(near.x - r, `${name}: the rim's left side`).toBeGreaterThanOrEqual(from - E);
      expect(near.x + r, `${name}: the rim's right side`).toBeLessThanOrEqual(to + E);
      // clearly nearer, or as near as the sides let it (1.1 times on a small phone on its side, less with a notch)
      const free = Math.min(near.x - r - from, to - near.x - r);
      if (free > E) expect(near.k / idle.k, name).toBeGreaterThan(1.4);
      else expect(near.k, name).toBeGreaterThan(idle.k);
      // the salute has the window but for the panel, its plaque hangs over the wheel
      expect(f.show.mid, name).toBe(near.x);
      apart({ x: f.show.x, y: 0, w: f.show.w, h: f.show.h }, panel, `${name}: the show and the panel`);
    }
  });

  it("the panel's parts stand in the safe zone, one under another, with even gaps", () => {
    for (const c of CASES) {
      const p = Object.entries(parts(c)), gaps = p.slice(1).map(([, r], i) => r.y - (p[i][1].y + p[i][1].h));
      for (const [id, r] of p) inside(r, c.l.zone, `${c.name}: ${id}`);
      for (const g of gaps) expect(g, `${c.name}: ${JSON.stringify(gaps)}`).toBeGreaterThanOrEqual(H.panel.tight - E);
      expect(Math.max(...gaps) - Math.min(...gaps), `${c.name}: ${JSON.stringify(gaps)}`).toBeLessThan(1);
      for (const [id, r] of p) if (id !== "wallet") apart(r, wheel(c.f.hero.wheel), `${c.name}: ${id} and the wheel`);
    }
  });

  it("the ticket is no smaller than on an upright phone, the same with a discount and without one, whatever it says", () => {
    const up = homeFit(computeLayout({ width: 390, height: 844, safe: none }), { ticker: true, plate: false, gifts: GIFTS }, WORDS).ticket.s;
    for (const { name, l, f, plate } of CASES) {
      if (l.zone.h >= 330) expect(f.ticket.s, name).toBeGreaterThanOrEqual(up);
      expect(f.ticket.s * WORDS.word * H.hop.stX, name).toBeGreaterThanOrEqual(legible.px - E);
      expect(f.ticket.stays, name).toBe(true);
      const has = { ticker: true, gifts: GIFTS };
      expect(homeFit(l, { ...has, plate: !plate }, WORDS).ticket, `${name}: with the discount and without it`).toEqual(f.ticket);
      // («25 ★» after «БЕСПЛАТНО»: a narrower tag, the word «КУПИТЬ»)
      expect(homeFit(l, { ...has, plate }, { ...WORDS, tagW: 60 }, WORDS).ticket, `${name}: other words`).toEqual(f.ticket);
    }
  });

  it("cards the plate leaves no room for wait under the fold over the gifts, of their usual height", () => {
    const folded = CASES.filter(cardsFold);
    expect(folded.length, "there are such windows").toBeGreaterThan(0);
    for (const c of CASES) {
      const { f, l, name, plate } = c;
      if (!cardsFold(c)) {
        expect(f.cards.h, name).toBeGreaterThanOrEqual((l.height < H.comp.shortH ? H.comp.cardMinShort : H.comp.cardMin) - E);
        continue;
      }
      expect(plate, `${name}: only a discount takes their place`).toBe(true);
      expect(f.cards, name).toMatchObject({ x: l.zone.x + l.margin, y: foldOf(l), h: H.comp.cardMax });
      expect(f.cards.w * 2 + H.comp.cardGap, name).toBeCloseTo(l.zone.w - 2 * l.margin, 5);
      expect(f.gifts.y + H.more.layout.top, name).toBeCloseTo(f.cards.y + f.cards.h + H.comp.cardGap, 5);
    }
  });

  it("the tab to the door is whole at the safe edge, clear of every other part", () => {
    for (const c of CASES) {
      const t = tab(c);
      inside(t, c.l.zone, `${c.name}: the tab`);
      for (const [id, r] of Object.entries(parts(c))) apart(t, r, `${c.name}: the tab and ${id}`);
      if (c.f.gifts.fold) expect(t.y + t.h, c.name).toBeLessThanOrEqual(foldOf(c.l) + H.panel.over + E);
    }
  });

  it("the gifts stand in the panel of a tall window; under the fold their edge peeks out, clear of the ticket and the wheel", () => {
    for (const c of CASES) {
      const { f, l, name } = c, top = foldOf(l);
      if (l.heightClass === "regular") expect(f.gifts.fold, name).toBe(false);
      if (!f.gifts.fold) continue;
      expect(f.gifts, name).toMatchObject({ cols: 2, x: l.zone.x + l.margin, w: l.zone.w - 2 * l.margin });
      if (!cardsFold(c)) expect(f.gifts.y + H.more.layout.top, name).toBeCloseTo(top, 5);
      const { ticket } = parts(c), rim = wheel(f.hero.wheel);
      expect(ticket.y + ticket.h, name).toBeLessThanOrEqual(top);
      expect(rim.y + rim.h, name).toBeLessThanOrEqual(top);
      expect(f.hero.y + f.hero.h, name).toBeLessThanOrEqual(top + E);
      expect(f.night.foot, name).toBeLessThanOrEqual(top + E);
    }
  });

  it("«ЖМИ!» stands in the ticket's place with the hint over it, clear of the wheel come near", () => {
    const M = H.panel.meter;
    for (const c of CASES) {
      const { f, name, panel, l } = c, bar: Rect = { x: f.meter.x - (M.w * f.meter.k) / 2, y: f.meter.y - (M.h * f.meter.k) / 2, w: M.w * f.meter.k, h: M.h * f.meter.k };
      inside(bar, panel, `${name}: the bar`);
      inside(bar, l.zone, `${name}: the bar in the zone`);
      const plate: Rect = { x: panel.x, w: panel.w, y: f.hint.y + f.hint.word!.y * f.hint.k - (uiLook.hint.h * f.hint.k) / 2, h: uiLook.hint.h * f.hint.k };
      apart(plate, bar, `${name}: the hint and the bar`);
      expect(plate.y, name).toBeGreaterThanOrEqual(panel.y);
      apart(bar, wheel(f.wheel.near), `${name}: the bar and the wheel`);
      const { ticket } = parts(c);
      expect(Math.abs(bar.y + bar.h - ticket.y - ticket.h), name).toBeLessThan(1);
      expect(f.price, name).toBe(null);
    }
  });

  it("right-to-left is the same picture turned over", () => {
    for (const c of CASES.filter((x) => !x.l.rtl)) {
      const { width, height, safe } = c.l, r = homeFit(computeLayout({ width, height, safe: { ...safe, left: safe.right, right: safe.left }, rtl: true }), { ticker: true, plate: c.plate, gifts: GIFTS }, WORDS);
      expect(r.hero.wheel.x, c.name).toBeCloseTo(width - c.f.hero.wheel.x, 5);
      expect(r.hero.wheel.k, c.name).toBeCloseTo(c.f.hero.wheel.k, 5);
      expect(r.wheel.near.x, c.name).toBeCloseTo(width - c.f.wheel.near.x, 5);
      expect(r.night.tab.x, c.name).toBeCloseTo(width - c.f.night.tab.x, 5);
      expect(r.cards.x + r.cards.w * 2 + H.comp.cardGap, c.name).toBeCloseTo(width - c.f.cards.x, 5);
      expect(r.cards.mirror && r.top.mirror, c.name).toBe(true);
    }
  });
});

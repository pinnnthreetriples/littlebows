// One geometry for every window (core/layout.ts): which way a window stands, its safe zone, a page's column and the areas of a screen.
import { describe, expect, it } from "vitest";
import { areas, arrangeOf, computeLayout, freeRoom, stageIn, type Insets, type Layout, type Rect } from "../../src/core/layout";
import { grid } from "../../src/design/tokens";
import { SIDE, UP, WIDE, WINDOWS } from "../windows";

const NONE: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
const SAFES: Record<string, Insets> = {
  plain: NONE, "notch on the left": { ...NONE, left: 47, bottom: 21 }, "notch on the right": { ...NONE, right: 47, bottom: 21 },
  "Telegram's buttons": { ...NONE, top: 93, bottom: 34 },
};
const at = (width: number, height: number, safe = NONE, rtl = false): Layout => computeLayout({ width, height, safe, rtl });
const right = (r: Rect) => r.x + r.w, foot = (r: Rect) => r.y + r.h;
const inside = (r: Rect, z: Rect) => r.x >= z.x - 1e-6 && r.y >= z.y - 1e-6 && right(r) <= right(z) + 1e-6 && foot(r) <= foot(z) + 1e-6;
const apart = (a: Rect, b: Rect) => right(a) <= b.x + 1e-6 || right(b) <= a.x + 1e-6 || foot(a) <= b.y + 1e-6 || foot(b) <= a.y + 1e-6;

describe("the window", () => {
  it("stands one under another upright, side by side when clearly wider than tall", () => {
    for (const [w, h] of UP) expect(arrangeOf(w, h), `${w}x${h}`).toBe("stack");
    for (const [w, h] of SIDE) expect(arrangeOf(w, h), `${w}x${h}`).toBe("split");
    expect(WIDE.map(([w, h]) => arrangeOf(w, h))).toEqual(["stack", "stack", "stack", "split", "split", "split", "split"]);
    // a nearly square one is not turned over by a pixel of the window's edge
    expect([arrangeOf(500, 480), arrangeOf(480, 480), arrangeOf(480, 500)]).toEqual(["stack", "stack", "stack"]);
    // so small that a panel would leave the game no room beside it: one under another, though it is wide
    for (const [w, h] of [[480, 320], [500, 430], [400, 340], [563, 300]]) expect(arrangeOf(w, h), `${w}x${h}`).toBe("stack");
    for (const [w, h] of [[564, 300], [568, 320]]) {
      const l = at(w, h);
      expect(l.arrange, `${w}x${h}`).toBe("split");
      expect(areas(l, {}).game.w, `${w}x${h}`).toBeGreaterThanOrEqual(240);
    }
  });
  it("is narrow under 360 px and low under 640", () => {
    for (const [w, h] of WINDOWS) {
      const l = at(w, h);
      expect([l.widthClass, l.margin]).toEqual(w < 360 ? ["narrow", 12] : ["regular", 16]);
      expect(l.heightClass).toBe(h < 640 ? "low" : "regular");
    }
  });
  it("has its page's column in the middle of the safe zone, never wider than the tablet's", () => {
    for (const [w, h] of WINDOWS)
      for (const safe of Object.values(SAFES)) {
        const l = at(w, h, safe);
        expect(l.column.w).toBeCloseTo(Math.min(w - safe.left - safe.right, grid.tabletColumn) - 2 * l.margin);
        expect(l.column.x + l.column.w / 2).toBeCloseTo(safe.left + (w - safe.left - safe.right) / 2);
        expect(inside(l.column, l.zone)).toBe(true);
      }
  });
  it("holds a stage whole in the middle, and a card between the margins", () => {
    for (const [w, h] of WINDOWS)
      for (const safe of Object.values(SAFES)) {
        const l = at(w, h, safe), { x, y, s } = stageIn(l.zone, 390, 700), stage = { x, y, w: 390 * s, h: 700 * s };
        expect(inside(stage, l.zone)).toBe(true);
        expect(Math.min(l.zone.w - stage.w, l.zone.h - stage.h)).toBeCloseTo(0);
        expect(x - l.zone.x).toBeCloseTo(right(l.zone) - right(stage));
        expect(inside(freeRoom(l, 12), l.zone)).toBe(true);
      }
  });
});

describe("the areas of a screen", () => {
  /** what screens ask for: a game with its wallet and one button, a win window without a head, the home with its cards and what is under
   *  them, a deck with two rows of buttons */
  const NEEDS = { game: { head: 48, actions: 64 }, window: { actions: 72 }, home: { head: 48, actions: 132, extra: 200 }, deck: { head: 48, actions: 120, extra: 40 }, bare: {} };
  for (const [w, h] of WINDOWS)
    it(`${w}x${h}: in the safe zone, clear of each other, the game the largest`, () => {
      for (const [safeName, safe] of Object.entries(SAFES))
        for (const rtl of [false, true])
          for (const [name, need] of Object.entries(NEEDS)) {
            const l = at(w, h, safe, rtl), a = areas(l, need), why = `${safeName}, ${name}${rtl ? ", rtl" : ""}`, n = { head: 0, actions: 0, extra: 0, ...need };
            for (const k of ["head", "game", "actions"] as const) expect(inside(a[k], l.zone), `${why}: ${k} ${JSON.stringify(a[k])}`).toBe(true);
            const parts = [a.game, ...(n.head ? [a.head] : []), ...(n.actions ? [a.actions] : []), ...(n.extra ? [a.extra] : [])];
            parts.forEach((p, i) => parts.slice(i + 1).forEach((q) => expect(apart(p, q), `${why}: ${JSON.stringify([p, q])}`).toBe(true)));
            // what waits stands in sight or wholly below the fold
            if (n.extra) expect(inside(a.extra, l.zone) || a.extra.y >= foot(l.zone), why).toBe(true);
            for (const k of ["bar", "head", "game", "actions", "extra"] as const) expect(Math.min(a[k].w, a[k].h), `${why}: ${k}`).toBeGreaterThanOrEqual(0);
            // the row goes from margin to margin; the back arrow stands at its start, the wallet at its end, over the head
            expect([a.bar.x, right(a.bar)]).toEqual([l.zone.x + l.margin, right(l.zone) - l.margin]);
            expect(rtl ? a.head.x : right(a.head), `${why}: the head ends where the row does`).toBeCloseTo(rtl ? a.bar.x : right(a.bar));
            if (l.arrange === "stack") {
              expect(a.game.w).toBe(a.bar.w);
              expect([a.head.h, a.actions.h, a.extra.h]).toEqual([n.head, n.actions, n.extra]);
              continue;
            }
            // about two thirds for the game; the panel under a thumb: on the right, on the left in Arabic, wide enough for the wallet's row (a small
            // phone on its side pays for it with the game's empty sides: the wheel there is as large as the height lets it be)
            expect(a.game.w / l.zone.w, why).toBeGreaterThan(l.zone.w < 780 ? 0.45 : 0.58);
            expect(a.game.h).toBeGreaterThan(l.zone.h * 0.9);
            expect(a.actions.w).toBeGreaterThanOrEqual(280);
            expect(a.actions.w).toBeLessThanOrEqual(440);
            expect(rtl ? right(a.actions) < a.game.x : a.actions.x > right(a.game), why).toBe(true);
          }
    });
  it("splits a phone on its side and a computer as agreed", () => {
    expect(areas(at(640, 360), {}).actions.w).toBe(280);
    expect(areas(at(932, 430), {}).actions.w).toBeCloseTo(932 / 3);
    expect(areas(at(1920, 1080), {}).actions.w).toBe(440);
    // the actions have all the panel between the head and what waits; what does not fit there goes below the fold
    const l = at(844, 390), small = areas(l, { head: 48, actions: 120, extra: 40 }), big = areas(l, { head: 48, actions: 120, extra: 300 });
    expect(foot(small.extra)).toBe(390 - 12);
    expect(small.actions).toEqual({ x: small.head.x, y: 12 + 48 + 12, w: small.head.w, h: 390 - 12 - 40 - 12 - 72 });
    expect(big.extra.y).toBe(390);
    expect(foot(big.actions)).toBe(390 - 12);
  });
});

// The home and the games' top row on an upright phone, the look the owner has accepted: the numbers of 2026-12-24, taken before the layout
// was made one for all windows (core/layout.ts). A change here is a change of that look: not without the owner.
import { describe, expect, it } from "vitest";
import { computeLayout, type Insets } from "../../src/core/layout";
import { gameBar } from "../../src/scenes/gameBar";
import { homeFit } from "../../src/scenes/homeFit";
import { SIDE, UP, WINDOWS } from "../windows";

const WORDS = { word: 20, tagWord: 14, tagW: 138 };
const insets = (o: Partial<Insets>): Insets => ({ top: 0, right: 0, bottom: 0, left: 0, ...o });
/** [the window, what covers its top (with it the home bar at the bottom), a discount] and [the hero's scale, the wheel, the ticket, the
 *  discount plate's top, the cards' top and height, where the section below them starts, the game's stage: x, y, scale] */
const PHONES: [[number, number, number, boolean], number[]][] = [
  [[278, 743, 0, false], [0.658, 139, 279.9, 216, 416.1, 515.3, 515.3, 107.7, 623, 0, 122, 0.713]],
  [[278, 743, 0, true], [0.658, 139, 279.9, 216, 416.1, 490, 587.3, 107.7, 695, 0, 122, 0.713]],
  [[320, 480, 0, false], [0.529, 160, 200.6, 221.9, 310.1, 359, 361.2, 76, 437.2, 26.3, 0, 0.686]],
  [[320, 480, 0, true], [0.529, 160, 200.6, 221.9, 310.1, 359, 431, 76, 507, 26.3, 0, 0.686]],
  [[360, 640, 0, false], [0.589, 180, 263.1, 248.9, 384.9, 433, 436, 96, 532, 1.7, 0, 0.914]],
  [[360, 640, 0, true], [0.589, 180, 263.1, 248.9, 384.9, 433, 504.1, 96, 600.1, 1.7, 0, 0.914]],
  [[390, 780, 0, false], [0.836, 195, 323.3, 292.9, 496.4, 546.9, 547.5, 113.1, 660.6, 0, 40, 1]],
  [[390, 780, 0, true], [0.836, 195, 323.3, 292.9, 496.4, 546, 618.9, 113.1, 732, 0, 40, 1]],
  [[390, 844, 0, false], [0.927, 195, 345.4, 303.5, 537.4, 601.6, 601.6, 122.4, 724, 0, 72, 1]],
  [[390, 844, 0, true], [0.927, 195, 345.4, 303.5, 537.4, 594, 673.6, 122.4, 796, 0, 72, 1]],
  [[390, 844, 93, false], [0.691, 195, 380.9, 275.8, 523.8, 572, 574.9, 122.4, 697.3, 0, 101.5, 1]],
  [[390, 844, 93, true], [0.691, 195, 380.9, 275.8, 523.8, 572, 643.5, 122.4, 765.9, 0, 101.5, 1]],
  [[430, 932, 0, false], [1.031, 215, 370.6, 335.6, 584, 680, 680, 132, 812, 0, 80.1, 1.103]],
  [[430, 932, 0, true], [1.031, 215, 370.6, 335.6, 584, 657, 752, 132, 884, 0, 80.1, 1.103]],
];

describe("the home on an upright phone", () => {
  for (const [[w, h, top, plate], want] of PHONES)
    it(`${w}x${h}${top ? `, ${top} px of it covered` : ""}${plate ? ", a discount" : ""}`, () => {
      const f = homeFit(computeLayout({ width: w, height: h, safe: insets({ top, bottom: top ? 34 : 0 }) }), { ticker: true, plate }, WORDS), s = f.stageFit;
      expect(f.split).toBe(false);
      const got = [f.k, f.wc.x, f.wc.y, f.bp.x, f.bp.y, f.oy, f.gy, f.gh, f.appBottom, s.x, s.y, s.s];
      got.forEach((v, i) => expect(Math.abs(v - want[i]), `number ${i}: ${v}, was ${want[i]}`).toBeLessThan(i === 0 || i === 11 ? 0.001 : 0.1));
    });
});

describe("the home on its side", () => {
  it("everything of it stands clear of a notch, on either side", () => {
    for (const [w, h] of SIDE)
      for (const safe of [insets({ left: 47, bottom: 21 }), insets({ right: 47, bottom: 21 })]) {
        const l = computeLayout({ width: w, height: h, safe }), f = homeFit(l, { ticker: true, plate: true }, WORDS), end = l.zone.x + l.zone.w - l.margin;
        expect(f.split).toBe(true);
        for (const [x, right] of [[f.x0, f.x0 + f.colW], [f.sideX, f.sideX + f.sideW], [f.moreX, f.moreX + f.moreW], [f.cx - f.hw / 2, f.cx + f.hw / 2]]) {
          expect(x).toBeGreaterThanOrEqual(l.zone.x + l.margin - 1e-6);
          expect(right).toBeLessThanOrEqual(end + 1e-6);
        }
      }
  });
});

describe("the games' top row", () => {
  const HELP = 48, W = 96;
  it("on an upright phone: the arrow and the wallet at the margins, 12 px from the top", () => {
    for (const [w, h] of UP) {
      const m = w < 360 ? 12 : 16, l = computeLayout({ width: w, height: h, safe: insets({}) }), b = gameBar(l, -118);
      expect(b.back).toEqual({ x: m + 20, y: 36 });
      expect(b.wallet).toEqual({ x: w - m - W, y: 12, room: w - 2 * m - 20 - 20 - 8 });
      // Arabic: the other way round
      const a = gameBar({ ...l, rtl: true }, -118);
      expect(a.back.x).toBe(w - m - 20);
      expect(a.wallet.x).toBe(m + 118);
    }
  });
  it("«?» stands in the row from 360 px on, on a narrower phone under the wallet's end", () => {
    for (const [w, inRow] of [[320, false], [360, true], [390, true]] as const) {
      const b = gameBar(computeLayout({ width: w, height: 800, safe: insets({}) }), -118, HELP);
      expect(b.help.y).toBe(inRow ? 36 : 12 + W / 2 + 8 + HELP / 2);
      expect(b.help.x).toBe(w - (w < 360 ? 12 : 16) - HELP / 2);
      expect(b.wallet.x + W).toBe(w - (w < 360 ? 12 : 16) - (inRow ? HELP + 8 : 0));
    }
  });
  it("in any window, with a notch on either side: in the safe zone, the three clear of each other", () => {
    for (const [w, h] of WINDOWS)
      for (const safe of [insets({}), insets({ left: 47, bottom: 21 }), insets({ right: 47, bottom: 21 })])
        for (const rtl of [false, true]) {
          const l = computeLayout({ width: w, height: h, safe, rtl }), start = -118, b = gameBar(l, start, HELP);
          const k = Math.min(1, b.wallet.room / (W - start)), row = rtl ? [b.wallet.x + start, b.wallet.x + start + (W - start) * k] : [b.wallet.x + W - (W - start) * k, b.wallet.x + W];
          for (const [x, r] of [[b.back.x - 20, b.back.x + 20], row, [b.help.x - HELP / 2, b.help.x + HELP / 2]]) {
            expect(x, `${w}x${h}`).toBeGreaterThanOrEqual(l.zone.x + l.margin - 1e-6);
            expect(r, `${w}x${h}`).toBeLessThanOrEqual(l.zone.x + l.zone.w - l.margin + 1e-6);
          }
          expect(rtl ? b.back.x - 20 - row[1] : row[0] - b.back.x - 20).toBeGreaterThanOrEqual(4 - 1e-6);
        }
  });
});

// The loading screen hangs its scene where the home will hang it (src/boot/place.js): the script in the page counts the home's place by
// itself, before the game has come. Its sums are held here against the game's own (core/layout.ts, scenes/homeFit.ts and the clamp of
// ui/pixi/backdrop.ts) in every window, so the home's layout cannot change without it.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { arrangeOf, computeLayout } from "../../src/core/layout";
import { backdropLook } from "../../src/design/parts/backdrop";
import { bootLook } from "../../src/design/parts/boot";
import { homeLook } from "../../src/design/parts/home";
import { homeFit } from "../../src/scenes/homeFit";
import { placeData } from "../../tools/boot-page";
import { WINDOWS } from "../windows";

type Place = { x: number; y: number; w: number };
const src = readFileSync(new URL("../../src/boot/place.js", import.meta.url), "utf8");
const { standsSplit, scenePlace } = new Function(`${src}; return { standsSplit, scenePlace };`)() as {
  standsSplit(d: object, w: number, h: number): boolean;
  scenePlace(d: object, w: number, h: number, top: number, rtl?: boolean): Place;
};
const D = placeData(), WORDS = { word: 20, tagWord: 14, tagW: 138 };

/** where the home hangs it: `Backdrop.place` with the wheel's middle of homeFit */
function home(w: number, h: number, plate: boolean, top = 0, bottom = 0, rtl = false): Place {
  const l = computeLayout({ width: w, height: h, safe: { top, right: 0, bottom, left: 0 }, rtl }), wheel = homeFit(l, { ticker: true, plate, gifts: 2 }, WORDS).hero.wheel;
  const S = backdropLook.stage, { w: pw, h: ph } = bootLook.pic, s = Math.max(w / pw, h / ph) * S.overscan;
  const x = Math.min(0, Math.max(w - pw * s, wheel.x - (pw * s) / 2));
  const y = Math.max(h - ph * s * S.below, Math.min(ph * s * (S.anchorY - (l.arrange === "split" ? S.arch : 0)), wheel.y - homeLook.comp.bdLift));
  return { x, y: y - ph * s * S.anchorY, w: pw * s };
}

/** A discount makes the wheel smaller in a window with no height to spare, and the page cannot know of one before the server's answer: the
 *  first opening in such a window slides this much at most, px (after it the scene hangs where the home had it) */
const WITH_PLATE = 41;

describe("the loading screen's scene", () => {
  for (const [w, h] of WINDOWS)
    it(`stands where the home's will ${w}x${h}`, () => {
      expect(standsSplit(D, w, h)).toBe(arrangeOf(w, h) === "split");
      for (const [plate, rtl] of [[false, false], [true, false], [true, true]]) {
        const a = scenePlace(D, w, h, 0, rtl), b = home(w, h, plate, 0, 0, rtl);
        expect(a.w).toBeCloseTo(b.w, 6);
        expect(a.x).toBeCloseTo(b.x, 6);
        expect(Math.abs(a.y - b.y), `${a.y} and ${b.y}`).toBeLessThanOrEqual(plate ? WITH_PLATE : 2);
      }
    });

  it("tells the smallest windows, where a panel has no room beside the game, as the home does", () => {
    for (const [w, h] of [[400, 340], [480, 320], [500, 430], [563, 300], [564, 300], [568, 320]]) expect(standsSplit(D, w, h), `${w}x${h}`).toBe(arrangeOf(w, h) === "split");
  });

  it("slides only a little on a phone whose whole screen Telegram gives to the game", () => {
    for (const [w, h] of [[360, 640], [360, 800], [375, 667], [390, 780], [390, 844], [402, 874], [412, 915], [430, 932], [476, 812]])
      // what is covered on Android, on an iPhone with a button and without one: the top, the bottom
      for (const [top, bottom] of [[70, 0], [86, 24], [66, 0], [93, 34], [105, 34]])
        for (const plate of [false, true])
          expect(Math.abs(scenePlace(D, w, h, bootLook.wholeTop).y - home(w, h, plate, top, bottom).y), `${w}x${h}, ${top}, ${plate}`).toBeLessThanOrEqual(plate ? WITH_PLATE : 18);
  });
});

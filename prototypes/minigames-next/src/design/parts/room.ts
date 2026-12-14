// The room scene's door on the home screen (and its flight into the room): layout, idle motion and the flight
// timeline (design system; every value of its look lives here).
import { ease, time } from "../tokens";

export const roomLook = {
  /** the room itself (old index.html?set=star&night=1: the game's wheel page in its night set, wheel/night.css) */
  scene: {
    /** the 390 × 700 stage the old page was drawn in */
    stage: { w: 390, h: 700 },
    /** the wheel's camera, the same as the game's: idle centre, the centre when the camera is in, the tension pull */
    camera: { y0: 318, y1: 560, k: 1.06, tense: 0.055 },
    /** the title, the violet key button under the wheel and the cost line (the look the owner kept, 2026-12-14) */
    bottom: {
      titleTone: { size: 20, sw: 3.5, depth: 3 }, titleFit: 260, titleY: 76, titleK: 1.05,
      btnW: 250, btnY: 612, costK: 0.5, costGap: 16, noKeys: 0.6,
      knock: 6, knockTween: { duration: 0.5, ease: ease.spring },
    },
    /** a candidate hub (demo ?hub=) fades out as the camera comes in */
    dome: { fade: 0.3 },
    /** the turbo lamp's place (old #spin at stage 195, 620), the TURBO word, the sparks of a passing second / a new stage */
    meterY: 620, turboY: 588,
    fx: { secondLift: 480, secondCount: 8, stageInset: 20, stageCount: 8, stageSpeed: 1.2 },
    sky: { anchorY: 0.3, y: 0.3, cover: 1.05 },
    rays: { k: 0.42, on: 6, period: 18, alpha: 0.5, size: 1000, turn: 40 },
    glow: { size: 900, y: 290, base: 0.85, amp: 0.15, speed: 1.4 },
    /** a thin bright bar for shooting stars (white head fading to cyan) */
    streak: { w: 130, h: 4, midAt: 0.3, midAlpha: 0.7 },
    /** stars that twinkle: spread by two irrational steps over the upper 62 % of the screen; four periods */
    twinkles: {
      count: 26, xStep: 61.8, xOff: 7, yStep: 38.2, yOff: 3, yMod: 62, yShare: 0.62,
      periods: [1.2, 3.2, 2.6, 1.8], lag: 0.37, size: 7, sizeStep: 5, sizeMod: 11, alphaBase: 0.25, scaleBase: 0.55, grow: 1.6, turn: 0.7,
    },
    moon: { size: 62, halo: 150, x: 150, minX: 40, y: 140, period: 6, rockFrom: -7, rockSpan: 12, bob: 5, haloPeriod: 4, haloAmp: 0.06 },
    /** two constellations in a 100 × 80 box (old night.css cs1 / cs2): points and the links drawn between them */
    constellations: [
      { x: 64, y: 54, w: 62, h: 50, pts: [[8, 60], [26, 22], [48, 34], [66, 12], [84, 40], [94, 70]], links: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]] },
      { x: -60, y: 34, w: 70, h: 44, pts: [[6, 50], [34, 18], [64, 40], [92, 14]], links: [[0, 1], [1, 2], [2, 3]] },
    ],
    /** they draw themselves, hold and fade (one loop) */
    lines: {
      y: 40, box: { w: 100, h: 80 }, period: 6, step: 0.35, lag: 1.7, drawFrom: 0.08, drawTo: 0.45, fadeIn: 0.08, fadeOut: 0.82,
      width: 1.4, alpha: 0.85, dotBig: 3.2, dotSmall: 2.2, dotAlpha: 0.6, dotAmp: 0.4, speedA: 3.4, speedB: 2.6,
    },
    /** a shooting star every 2.5–7.5 s */
    shoot: {
      first: 2, min: 2.5, span: 5, len: 150, lenSpan: 110, xFrom: 0.25, xSpan: 0.7, y: 20, ySpan: 150, angle: 148, startK: 0.2,
      grow: { duration: time.short4 }, fly: { duration: time.xlong1, ease: ease.in }, dx: 0.85, dy: 0.53, fade: { duration: time.medium1 }, fadeAt: 0.42,
    },
    clouds: { widths: [260, 300, 340], alpha: 0.9, at: [[0.5, 60], [0.15, 20], [0.88, 10]], swing: 12, period: 6 },
    /** the wallet (keys, stars) at the top right */
    hud: { w: 92, h: 36, keyIcon: 38, starIcon: 28, iconX: 24, numX: 62, cy: 18, num: { size: 15, sw: 3, depth: 2 }, gap: 100, right: 92, top: 4 },
    top: 10,
    /** the passage of light the player arrives in, and the room coming in under it */
    portal: {
      // the passage itself: design/parts/passage.ts
      uiIn: { duration: time.long1, delay: 0.9 },
      wheelIn: { from: 0.2, duration: time.xlong3, delay: 0.15, ease: ease.pop },
      sparks: { y: 0.45, n: 24, k: 1.6 },
    },
    /** the spin: haptic ticks above this speed, the win's glow and dim, the hold before the window */
    spin: {
      tickMin: 0.15, glow: { glow: 0.55, duration: time.long3, ease: ease.out }, dim: { dim: 0.45, duration: time.xlong1, ease: ease.wave }, hold: 0.75,
      wheelDim: { alpha: 0.3, duration: time.long3, delay: time.medium1 }, wheelBack: { alpha: 1, duration: time.long1 }, ui: { duration: time.medium3 },
    },
  },
  door: {
    layout: {
      /** the night through the doorway: baked size, arched top radius, position in the 300×374 door */
      inner: { w: 207, h: 296, arc: 103, x: 46, y: 47.5, skyShiftY: 0.3 },
      seam: { x: 150, y: 200, w: 16, h: 260 },
      frame: { w: 300, h: 374 },
      hole: { x: 150, y: 198, halo: 134, pic: 74 },
      pivot: { x: 150, y: 187 },
      /** the door's resting scale on the home screen */
      restScale: 0.29,
      glowSize: 150,
      plate: { w: 70, h: 26, keyPic: 34, keyX: 20, keyY: 13, countX: 50, countY: 13, x: -8, y: 36 },
      countTone: { size: 15, sw: 3, depth: 2 },
      press: { scale: 0.95, hit: { x: -52, y: -62, w: 104, h: 124 } },
    },
    idle: {
      bobAmp: 3, bobPeriod: 3.6,
      glowSwell: 0.06, glowPeriod: 2.4,
      seamAlphaBase: 0.35, seamAlphaAmp: 0.6, seamSpeed: 2.6,
      seamWidthBase: 0.5, seamWidthAmp: 0.5,
      holeTurn: 0.08, holeTurnSpeed: 1.1,
      haloAlphaBase: 0.6, haloAlphaAmp: 0.4, haloSpeed: 2.2,
    },
    /** no key: the door shakes (from this x back to 0) */
    knock: { fromX: -6, duration: 0.5, ease: "elastic.out(1,.3)" },
    flight: {
      /** the camera distance of the arrival: min(maxK, W / refW, H / refH) * margin */
      maxK: 1.25, refW: 390, refH: 700, margin: 1.08,
      lightY: 0.48, lightSize: 1.3,
      /** the door lands this far below the middle (px * k) */
      landY: 0.5, landDrop: 30,
      restScale: 0.29,
      bgIn: { duration: 0.35, ease: ease.out, at: 0 },
      landPos: { duration: 0.5, ease: ease.pop, at: 0 },
      landScale: { duration: 0.5, ease: ease.pop, at: 0 },
      haloFlare: { scale: 2.6, duration: 0.3, ease: ease.out, at: 0.3 },
      openAt: 0.7,
      holeRestScale: 1,
      holeShrink: { to: 0.2, duration: 0.25, ease: ease.in, at: 0.45 },
      holeFade: { duration: 0.25, ease: ease.in, at: 0.45 },
      seamWiden: { scale: 6, duration: 0.35, ease: ease.in, at: 0.45 },
      /** a leaf turning on its hinge: its width shrinks to this */
      leafTurn: { to: 0.02, duration: 0.7, ease: "power2.inOut" },
      lightIn: { duration: 0.7, ease: ease.out },
      rush: { scale: 4.4, duration: 0.6, ease: ease.in, gap: 0.4 },
      hapticGap: 0.4,
      coverGap: 0.9,
      lightOut: { duration: 0.5, ease: ease.out, gap: 1.6 },
    },
  },
} as const;

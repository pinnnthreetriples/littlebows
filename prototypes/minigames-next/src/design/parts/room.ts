// The room scene's door on the home screen (and its flight into the room): layout, idle motion and the flight
// timeline (design system; every value of its look lives here).
import { ease, time } from "../tokens";

export const roomLook = {
  /** the room itself (old index.html?set=star&night=1: the game's wheel page in its night set, wheel/night.css) */
  scene: {
    /** the 390 × 700 stage the old page was drawn in */
    stage: { w: 390, h: 700 },
    /** the wheel's camera, the same as the game's: idle centre (0.457 of the stage: the night mock-ups), the centre
     *  when the camera is in, the tension pull; idle, the night rim stays `edge` px inside the screen's sides */
    camera: { y0: 320, y1: 560, k: 1.06, tense: 0.055, edge: 12 },
    /** the game's life behind and over the wheel, as the main wheel's (homeLook: its sizes, turns, shake and tension
     *  shade); only the light's tone is the night's: the glow and two ray fans in this colour */
    burst: { ray: "blue2" },
    /** the title over the wheel's crown on the design system's ribbon, blue for the night (`rare`; owner 2026-12-14: as the
     *  home wheel's «КОЛЕСО УДАЧИ», never bare words): the words' centre on the stage, never higher than this far under the
     *  top row (the wallet and the arrow); the ribbon at `ribbon.k` of the stage scale (1, as in the win window: its long words are 16 px), its 362 box
     *  centred, the words `ribbonMid` down the box */
    bottom: {
      titleY: 62, titleMin: 64, titleK: 1.05, ribbon: { tone: "rare", w: 362, k: 1, mid: 52 },
    },

    /** the sapphire in the hub is the button (owner 2026-12-15: «где самоцветы? вернуть»): a tap within `tap` stage px of
     *  the centre (never under `tapMin` px on the screen: an 88 px target) spins, a finger that moved more than `slop`
     *  px is no tap; while the wheel waits the stone swells `pulse` every `period` s */
    hub: { tap: 50, tapMin: 44, slop: 18, pulse: 0.05, period: 1.6 },
    /** «КРУТИТЬ» under the wheel, on the carpet below the stand (the game's lamp button, violet as the night's), at the
     *  turbo lamp's place (the lamp shows only while the wheel turns); its badge: a key and «×1» on its right shoulder */
    spinBtn: { w: 220, y: 620, badge: { h: 28, w: 64, x: 84, y: -26, key: 30, keyX: 18, numX: 44, num: { size: 14, sw: 3, depth: 2 } } },
    /** the turbo lamp's place (old #spin at stage 195, 620) and the TURBO word's (the spin itself: playLook.round) */
    meterY: 620, turboY: 588,
    /** the night sky (nb_bg, with its podium) covers the screen */
    sky: { anchorY: 0.3, y: 0.3, cover: 1.05 },
    /** three clouds over the floor, low enough to leave the podium and the carpet in sight (docs/ROOM-NIGHT.md §1.5а) */
    clouds: { widths: [260, 300, 340], alpha: 0.8, at: [[0.5, 30], [0.15, 0], [0.88, -10]], swing: 12, period: 6 },
    /** the wallet (keys, stars) at the top right */
    hud: { w: 92, h: 36, keyIcon: 38, starIcon: 28, iconX: 24, numL: 44, cy: 18, num: { size: 15, sw: 3, depth: 2 }, chipGap: 8, gap: 100, right: 92, top: 4 },
    top: 10,
    /** the passage of light the player arrives in, and the room coming in under it */
    portal: {
      // the passage itself: design/parts/passage.ts
      uiIn: { duration: time.long1, delay: 0.9 },
      wheelIn: { from: 0.2, duration: time.xlong3, delay: 0.15, ease: ease.pop },
      sparks: { y: 0.45, n: 24, k: 1.6 },
    },
    /** the window over the wheel: the wheel dims under it and comes back, the UI steps aside while the wheel turns */
    spin: {
      wheelDim: { alpha: 0.3, duration: time.long3, delay: time.medium1 }, wheelBack: { alpha: 1, duration: time.long1 }, ui: { duration: time.medium3 },
    },
  },
  door: {
    layout: {
      /** the door is drawn in a 300 × 374 box (its parts' places: design/parts/portal.ts, in the picture's own pixels);
       *  the night through the doorway is the sky picture, this far down */
      skyShiftY: 0.3,
      seam: { w: 16 },
      frame: { w: 300, h: 373 },
      hole: { halo: 134 },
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

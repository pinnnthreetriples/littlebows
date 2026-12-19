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
    /** the sapphire in the hub is the button (owner 2026-12-15: «где самоцветы? вернуть»): a tap within `tap` stage px of
     *  the centre (never under `tapMin` px on the screen: an 88 px target) spins, a finger that moved more than `slop`
     *  px is no tap; while the wheel waits the stone swells `pulse` every `period` s */
    hub: { tap: 50, tapMin: 44, slop: 18, pulse: 0.05, period: 1.6 },
    /** the turbo lamp's place (old #spin at stage 195, 620) and the TURBO word's (the spin itself: playLook.round) */
    meterY: 620, turboY: 588,
    /** the night sky (nb_bg, with its podium) covers the screen */
    /** the sky grows by `zoom` of its size with the camera's lunge (the parallax: the wheel grows much more) */
    sky: { anchorY: 0.3, y: 0.3, cover: 1.05, zoom: 0.06 },
    /** three clouds over the floor, low enough to leave the podium and the carpet in sight (docs/ROOM-NIGHT.md §1.5а) */
    clouds: { widths: [260, 300, 340], alpha: 0.8, at: [[0.5, 30], [0.15, 0], [0.88, -10]], swing: 12, period: 6 },
    /** the wallet (keys, stars) at the top right */
    hud: { keyIcon: 44 },
    /** the window over the wheel: the wheel dims under it and comes back, the UI steps aside while the wheel turns */
    spin: {
      wheelDim: { alpha: 0.3, duration: time.long3, delay: time.medium1 }, wheelBack: { alpha: 1, duration: time.long1 }, ui: { duration: time.medium3 },
    },
  },
  door: {
    layout: {
      /** the door is drawn in a 300 × 401 box (its parts' places: design/parts/portal.ts, in the picture's own pixels);
       *  the night through the doorway is the sky picture, this far down */
      skyShiftY: 0.3,
      seam: { w: 16 },
      frame: { w: 300, h: 401 },
      hole: { halo: 134 },
      pivot: { x: 150, y: 200 },
      /** the door's resting scale on the home screen */
      restScale: 0.29,
      glowSize: 150,
    },
    /** LOCKED (no key): the gold and the night behind it go cold and dim (`tint`), nothing glows or glints. A tap
     *  knocks: the door jerks `x` px side to side, the lock tries to turn `turn` degrees and falls back, a red light
     *  blinks in it; the sheet opens `sheet` s later */
    locked: {
      tint: "violet3", sky: "violet6",
      knock: { x: 9, duration: 0.5, ease: "elastic.out(1,.3)", turn: 16, turnIn: 0.1, turnBack: 0.32, turnEase: "back.out(3)", flash: "red6", flashAlpha: 0.9, flashSize: 520, flashOut: 0.45, sheet: 0.42 },
    },
    idle: {
      bobAmp: 3, bobPeriod: 3.6,
      glowSwell: 0.06, glowPeriod: 2.4,
      seamAlphaBase: 0.35, seamAlphaAmp: 0.6, seamSpeed: 2.6,
      seamWidthBase: 0.5, seamWidthAmp: 0.5,
      holeTurn: 0.08, holeTurnSpeed: 1.1,
      // the keyhole stays dark at rest (owner 2026-12-19: no light in it); its halo only flares as a key turns
      haloAlphaBase: 0, haloAlphaAmp: 0, haloSpeed: 2.2,
      /** glints wander over the frame's rubies: this many at once, each one's life (s), its size in the picture's px,
       *  how many rubies it skips to the next, its quarter turn while it lives */
      twinkle: { n: 2, period: 2.4, size: 110, skip: 5, turn: 0.12 },
    },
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

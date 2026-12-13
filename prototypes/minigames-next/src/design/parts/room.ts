// The room scene's door on the home screen (and its flight into the room): layout, idle motion and the flight
// timeline (design system; every value of its look lives here).
import { ease } from "../tokens";

export const roomLook = {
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

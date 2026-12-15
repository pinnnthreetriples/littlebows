// The first key (old room/reveal.js + reveal.css): the scene that plays the first time a player sells a video and goes
// «В КОМНАТУ». Laid out on a 390-wide stage zoomed to the phone, like the old one.
import { ease, time } from "../tokens";

export const revealLook = {
  stage: { w: 390, h: 700, maxK: 1.25 },
  /** full size */
  unit: { x: 1, y: 1 },
  /** the key's length while it fills the screen (share of the height, at most `max`), its height ratio, its small size */
  key: { share: 0.6, max: 500, ratio: 0.523, small: 124, head: 0.3, tilt: 78, born: -462, bornScale: 0.04 },
  /** where things stand: the key's middle (share of the height), the door's top (from the middle, at least `min`), the rest spot */
  at: { midY: 0.43, doorMin: 70, doorUp: 195, restX: 292, restY: 300, doorK: 1.08, capGap: 18, capBottom: 96, capLift: 62 },
  sky: { y: 0.3 },
  beams: { a: { color: "cyan1", alpha: 0.85, on: 3, period: 20 }, b: { color: "night1", alpha: 0.8, on: 5, period: 30 }, size: 900, turn: time.loop12 },
  halo: { size: 560 },
  ring: { size: 200, wide: 8, thin: 4, color: "cyan1", ease: ease.out },
  rune: { r: 150, dash: 36, dashOn: 0.55, width: 2, inner: 14, innerW: 1.5, innerAlpha: 0.6, dots: 30, dotR: 1.6, dotsIn: 30, color: "cyan1", dotColor: "night1", alpha: 0.9, turn: time.loop12 },
  orbit: { n: 9, size: 28, k: 0.5, turn: time.loop10 },
  mist: { y: 150, rise: 40, a: { w: 520, x: -160, drift: 40, period: time.loop12 }, b: { w: 460, x: 60, drift: -50, period: time.loop11 }, alpha: 0.9 },
  cap: { size: 27, fit: 356 },
  gather: { n: 22, nHole: 16, r: 150, rSpan: 170, span: 0.3, spanHole: 0.25, size: 14, sizeSpan: 16, scale: 1.3, end: 0.2, turn: 260, off: 10,
    move: { duration: time.long2, ease: ease.in }, sink: { duration: time.long2, ease: ease.inStrong } },
  /** a tap plays the rest this much faster */
  fast: 3,
  tl: {
    sky: { duration: time.long3, ease: ease.out },
    rune: { scale: 0.55, from: 0.1, at: 0.05, duration: time.long3, ease: ease.pop },
    tremble: { x: 3, at: 0.12, repeat: 9, duration: time.short1, ease: ease.wave },
    mist: { at: 0.2, duration: time.xlong4, ease: ease.out, stagger: 0.2 },
    birth: { at: 0.62, duration: time.xlong2, ease: ease.pop },
    ghosts: { at: 0.66, step: 0.045, alpha: 0.4, alphaStep: 0.1, fadeAt: 1.1, fade: { duration: time.medium4, ease: ease.out } },
    hit: 0.78, glints: 0.92, stars3: 1.08,
    stars: { a: { n: 28, k: 1.4 }, b: { n: 16, k: 0.9 }, c: { n: 18, k: 1.9 }, cap: { n: 14, k: 0.8 }, door: { n: 18, k: 0.8 } },
    flash: { from: 0.9, duration: time.xlong2, ease: ease.out },
    ringA: { at: 0.78, from: 0.3, to: 4.6, duration: time.xlong3 }, ringB: { at: 0.92, from: 0.2, to: 3.4, duration: time.xlong3 },
    halo: { at: 0.74, from: 0.2, duration: time.xlong1, ease: ease.pop },
    beamsA: { at: 0.74, from: 0.3, alpha: 0.9, duration: time.xlong2, ease: ease.out },
    beamsB: { at: 0.8, from: 0.3, to: 1.25, alpha: 0.7, duration: time.xlong3, ease: ease.out },
    runeGrow: { at: 0.74, k: 300, duration: time.xlong2, ease: ease.pop },
    orbit: { at: 1, sx: 0.3, sy: 0.12, rot: -18, to: 0.42, duration: time.xlong2, ease: ease.pop },
    shake: { a: 12, b: 6, c: 10, d: 7, kY: 0.7, duration: time.long3, ease: ease.spring },
    falls: [1.1, 1.7, 2.3, 3.9],
    fall: { x: 120, xSpan: 250, y: 30, ySpan: 120, angle: 148, dx: 190, dy: 118, from: 0.2, in: { duration: time.short4, ease: ease.out }, fly: { duration: time.xlong1, ease: ease.in }, out: { duration: time.medium1, ease: ease.in }, outAt: 0.42, outScale: 0.3 },
    sway: { at: 1.32, to: 86, duration: time.xlong3, ease: ease.wave },
    cap: { at: 1.25, from: 3.2, duration: time.medium3, ease: ease.inStrong }, capHit: 1.55, bump: { from: 1.2, duration: time.long1, ease: ease.spring }, capStarsDy: 28,
    door: 3.05,
    capUp: { scale: 0.86, duration: time.xlong2, ease: ease.inOut },
    beamsOut: { scale: 0.6, duration: time.long1, ease: ease.in },
    orbitOut: { sx: 0.4, sy: 0.16, duration: time.long1, ease: ease.in },
    toHole: { duration: time.xlong2, ease: ease.inOut }, haloDim: 0.6, runeHole: 1.25,
    keyAside: { rot: -20, duration: time.xlong2, ease: ease.inOut },
    doorIn: { gap: 0.12, from: 150, fromK: 0.5, duration: time.xlong1, ease: ease.pop },
    land: { gap: 0.5, dy: 360, ring: { from: 0.4, to: 3.4, alpha: 0.9, duration: time.xlong1 } },
    in: 1.3,
    back: { dx: 16, dy: 10, rot: -40, k: 1.14, duration: time.medium2, ease: ease.out },
    fly: { rot: 24, k: 0.62, duration: time.long2, ease: ease.windup },
    turn: { rot: 114, duration: time.medium3, ease: ease.inOut, ring: { gap: 0.2, from: 0.2, to: 2.6, duration: time.long3 }, shake: 0.28 },
    give: { k: 0.97, duration: time.short4, ease: ease.out, back: { duration: time.long1, ease: ease.spring } },
    keyOut: { k: 0.2, duration: time.medium2, ease: ease.in },
    beamsOpen: { a: 1.5, b: 1.8, bAlpha: 0.8, duration: time.xlong1, ease: ease.out },
    /** the blue of the way in starts this long after the leaves begin to swing (s) */
    blueGap: 0.3,
    pour: { n: 34, r: 320, rSpan: 380, span: 0.55, k: 3, turn: 180, duration: time.xlong2, ease: ease.in },
  },
  /** after the blue covers the screen, the scene is put away (s) */
  cleanup: 2.4,
} as const;

// The finger on the wheel (old wheel/input.js, hints.js, hint.css, swipe.css): the throw, the swipe hint, the tap hint and
// the round back arrow of the game screens. Sizes in the 390-wide stage's px unless said otherwise.
import { ease, space, time } from "../tokens";

export const playLook = {
  /** grab the rim and throw: where a finger takes the wheel, and what counts as a throw (rad/s, rad) */
  grab: {
    /** the finger may land this far outside the rim (stage px), and not inside the hub (stage px from the centre) */
    rimSlack: 14, hubMin: 50,
    /** the speed is read over the last 110 ms of the drag (at most 16 samples: phones send 120 a second) */
    window: 110, samples: 16, minDt: 0.016,
    /** after a throw the wheel keeps turning on its own while the server decides (it froze before): it loses speed down
     *  to `keep` of it over `time` s; the spin then takes it from the speed it has */
    coast: { keep: 0.55, time: 1.2, ease: ease.out },
    /** a throw: faster than `fast`, or turned more than `turn` and faster than `slow` */
    fast: 1.6, turn: 0.5, slow: 0.3,
    /** the throw's speed handed to the spin is kept between these */
    min: 2.5, max: 10.5,
    /** not a throw: back onto the nearest sector */
    back: { duration: time.long4, ease: ease.pop },
  },
  /** the swipe hint: a hand drags along the rim clockwise while the wheel waits (touch screens only) */
  swipe: {
    /** from / to (degrees, 0 = right, clockwise) along an arc through the middle of the cells, `r` of the glass's radius
     *  (owner 2026-12-16: «не должна она по ободку идти, а по середине на ячейках», «не прямой а дугой»; on the rim's right
     *  side the hand left the screen): over the upper half, from the upper left to the upper right */
    a0: -165, a1: -15, r: 0.6,
    /** the hand (old .swipe .hd 66 × 130): the fingertip it turns around, its tilt, its press */
    hand: { w: 66, cuffX: 4, cuffY: 68, cuffW: 64, tipX: 13, tipY: 9, lift: 16, tilt: -20, tiltPerDeg: 0.22, scale: 1.06, pressScale: 0.1 },
    /** the ring the finger presses (old .swipe u 56 px) and its ring-out */
    ring: { size: 56, from: 0.4, to: 1.6, at: 0.3, duration: time.xlong1, tint: "gold2" },
    /** the white line (trailLine.ts) drawn behind the hand, at most `tail` % of the path long */
    trail: { tail: 95 },
    /** the loop (old swipeTl) */
    tl: {
      repeatDelay: time.xlong1,
      handIn: { duration: time.medium2, ease: ease.out },
      pressAt: 0.08, press: { duration: time.medium1, ease: ease.in },
      moveAt: 0.36, move: { duration: time.xlong3, ease: ease.inOut },
      tail: { duration: time.xlong2, ease: ease.out },
      lineIn: { duration: time.medium1, ease: ease.out },
      liftAt: 1.13, lift: { duration: time.medium2, ease: ease.out },
      outAt: 1.2, handOut: { duration: time.medium3, ease: ease.out }, fadeTail: { duration: time.long3, ease: ease.in },
    },
    /** first show after this long; after a touch it waits `afterTouch`, after being hidden `afterHide` (s) */
    firstQuiet: 1.4, afterTouch: 7, afterHide: 2.5,
    /** shows only with the camera out and the stand up */
    zMax: 0.02, fade: time.medium3,
    /** a hand counts as on the screen above this opacity (the checks) */
    shown: 0.02,
    /** …and once the game's UI has fully come in */
    fadeIn: 0.99,
  },
  /** THE LINE on the wheel behind the hint's hand and the player's finger (trailLine.ts; owner 2026-12-16: «нейтральная
   *  полоса полупрозрачная белого цвета», «не прямой а дугой», «нужна обычная без всякой», «хвост чтобы исчезал»): one
   *  ordinary see-through white line, `width` screen px wide, `alpha` opaque; the tail melts away over the oldest `fade` of
   *  its length (a gradient picture `gradSize` px long). Laid through `points` points; `minSpan` rad of path before it
   *  shows, hidden below the strength `minStrength`.
   *  Not flat (owner 2026-12-16: «более красивее но также минималистичным, сейчас слишком плоский»): the line is a comet —
   *  it tapers from nothing at the tail to `width` at the head (by the power `taper`), under it a soft `glow` (`k` times
   *  wider), in it a bright thin `core`, and a small bright `head` right under the finger. All white. */
  trail: { points: 40, width: 16, alpha: 0.46, fade: 0.55, gradSize: 256, minSpan: 0.01, minStrength: 0.002, taper: 0.75, glow: { k: 2.3, alpha: 0.17 }, core: { k: 0.34, alpha: 0.85 }, head: { k: 0.62, alpha: 0.9 } },
  /** the trail of the player's finger on the wheel: its end is under the finger; its length is the path of the last `window`
   *  s (it grows with the speed and is cut to `maxSpan` rad); on release it goes out over `out` s, pushed on `push` rad in the
   *  throw's direction; a cancel goes out in `cancel` s */
  finger: { window: 0.8, maxSpan: 1.7, out: 0.2, push: 0.3, cancel: 0.12 },
  /** the tap hint during the cruise: «ТАПАЙ — РАЗГОНЯЙ!», a hand poking a ring (old .hint at stage 195, 400) */
  tap: {
    x: 195, y: 400,
    /** shows when the camera is in this far, nothing was tapped for `quiet` s, and no turbo yet */
    zMin: 0.97, quiet: 1.6, fade: time.medium3,
    /** the word on the capsule plate: its place over the hand, the plate's height, its side room and widest size; the plate
     *  beats `beat` with each press of the hand, a glint runs over the letters every `rest` s (owner 2026-12-14: the
     *  letters no longer jump out of their plate) */
    word: { y: -104, h: 46, padX: space[5], maxW: 330, beat: 0.04, shine: { delay: 0.2, rest: 1.1 } },
    /** two rings (old 92 px) ripple from the fingertip, the second one 0.31 s later */
    rings: { size: 92, from: 0.25, to: 1.5, peakAt: 0.4, lag: 0.31 },
    /** one poke every 0.6 s: the hand rests 14, 18 px off (turned 6°), presses in at 45 % (−4°, 90 %) */
    poke: { period: time.xlong1, pressAt: 0.45, restX: 14, restY: 18, restRot: 6, pressRot: -4, pressScale: 0.9, tilt: -24 },
    /** the hand squashes as it presses, the cuff waves */
    squash: { at1: 0.45, sx1: 1.06, sy1: 0.9, at2: 0.6, sx2: 0.97, sy2: 1.05 },
    cuff: { rotA: 5, rotB: -7, liftB: 3, at: 0.55 },
    hand: { w: 66, cuffX: 4, cuffY: 68, cuffW: 64, tipX: 10, tipY: 6 },
  },
  /** one spin, the same in the game and the secret room (games/wheel/round.ts): haptic ticks above this speed; the
   *  sparks of a passing second (above the hub) and of a new turbo stage (at the meter's ends); the landing: the
   *  winner's glow, the others' dim, a won prize's pop and sparks, the wait before the window (a miss, a win) */
  round: {
    tick: 0.15,
    fx: { secondLift: 480, secondCount: 8, stageInset: 20, stageCount: 8, stageSpeed: 1.2 },
    prize: {
      glow: { to: 0.55, duration: 0.5 }, dim: { to: 0.45, duration: 0.6 }, pop: { to: 0.14, duration: 0.2, ease: "back.out(3)" },
      sparks: { count: 14, speed: 1.5 }, waitMiss: 0.7, waitWin: 0.75,
    },
  },
  /** where the back arrow (ui/pixi/back.ts) stands on the game screens: from the side and the top */
  /** the wallet in the corner steps aside while the wheel turns and comes back when the round is over (owner 2026-12-14) */
  hud: { duration: time.medium3 },
  back: { edge: 20, top: 10 },
} as const;

// The way into the secret room and back (the owner's storyboard of 2026-12-14): the key flies into the door's lock and
// turns it, the leaves swing open onto a star tunnel, the camera dives through and flies to the room's wheel; the way
// back rises as an arch of light out of the wheel's heart and lands the door on the home again.
// Every value of its look lives here: the door's parts (in the frame picture's own pixels), the tunnel, both timelines.
import { ease } from "../tokens";

/** the door picture (dr2_frame) and where its parts sit on it, in its own pixels */
const frame = { w: 1122, h: 1394 };
/** the arched opening: straight sides from x0 to x1, a half-circle top of radius r around (cx, top + r) */
const opening = { x0: 224, x1: 876, cx: 550, top: 216, bottom: 1248, r: 326 };

/** natural size (a scale of one) */
const whole = { x: 1, y: 1 };

export const portalLook = {
  whole,
  door: {
    frame,
    opening,
    /** the leaves reach this far under the frame on every side */
    leafOver: 14,
    /** the lock on the seam: the dial ring behind, the star in front, the key's bow in the keyhole */
    lock: { x: 550, y: 760, ring: 370, star: 235, bow: 170, keyhole: { y: 8, glow: 280 } },
    /** the latch bolts across the seam (top and bottom), how far they slide back when the key turns */
    bolts: [{ y: 470, w: 170 }, { y: 1080, w: 170 }],
    boltSlide: 0.75,
    /** the side of a leaf seen as it turns: its thickness at 90° */
    side: { w: 34 },
    /** the rubies on the frame, bottom-left round the arch to bottom-right (lit one by one) */
    rubies: [
      [97, 1068], [96, 862], [96, 657], [109, 464], [165, 350], [250, 243], [360, 169],
      [559, 93],
      [760, 169], [870, 243], [946, 349], [1004, 467], [1015, 656], [1015, 858], [1016, 1068],
    ],
    rubyGlow: 120,
    /** the seam of light between the leaves */
    seam: { w: 26, glowW: 120 },
    /** the leaf turning on its hinge: the free edge goes back (shorter) as it opens */
    perspective: { far: 0.17, grid: 16, maxDeg: 84, brightTo: 0.52 },
  },

  /** the small door on the home: frame width on the screen and the key plate under it (in the door's own pixels) */
  home: { frameW: 87 },

  /** the star tunnel between the two scenes (fx/tunnel.ts) */
  tunnel: {
    cold: { base: "night5", halo: "night2", core: "cyan1", nebula: ["violet7", "blue2", "night2"], streak: ["cyan1", "white", "violet2"] },
    warm: { base: "ink4", halo: "orange5", core: "gold1", nebula: ["red6", "orange5", "violet7"], streak: ["gold2", "white", "orange2"] },
    /** the whirlpool (the owner's pick): clouds of glowing fog spiral out of the black heart, stars and streaks fly
     *  past along the spiral. How many of each, on a full phone and on a weak one */
    full: { nebula: 2, streaks: 60, stars: 130, arms: 30 },
    lite: { nebula: 1, streaks: 24, stars: 44, arms: 12 },
    /** the quality levels that draw the `lite` counts */
    lighterOn: ["low", "lite"],
    /** the spiral: how far round a streak or a star (`twist`) and a cloud (`armTwist`) turns on its way out */
    twist: 3.2,
    armTwist: 4.2,
    /** fog arms of the whirlpool (pt_mist): this many to an arm, how big near us, how bright */
    arms: { perArm: 6, period: 3, size: 1.3, alpha: 0.7, near: 0.05, far: 1.1, fadeIn: 0.2, fadeOut: 0.75 },
    /** the rush breathes: the speed swells a little and eases, slowly, the heart glows up with each swell */
    surge: { amp: 0.06, rate: 0.4, flash: 0.15 },
    speed: { idle: 0.3, dive: 1.5, cruise: 0.95, land: 0.12 },
    nebula: { period: 3.2, from: 0.5, to: 2.6, alpha: 0.55, turn: 0.12, step: 120, fadeIn: 0.25, fadeOut: 0.7 },
    streaks: { period: 1.3, vary: 0.25, spread: 0.618, golden: 137.5, near: 0.06, far: 1.15, len: 300, lenBase: 0.15, minStretch: 0.25, thick: 3, alpha: 0.9, fadeIn: 0.1, fadeOut: 0.85 },
    core: { size: 140, pulse: 0.08, rate: 1.7 },
    /** the black hole at the heart while we are pulled in: a dark disc in the glow */
    hole: { size: 170, alpha: 1, color: "black" },
    /** the stars flying out of the heart past us (big enough to see), each with a soft light round it */
    stars: {
      period: 1.8, vary: 0.35, size: [7, 17], near: 0.02, far: 1.25, grow: 3.5, fadeIn: 0.12, fadeOut: 0.9, glow: 2.6, glowAlpha: 0.45,
      art: ["fx_star", "fx_star", "fx_glint"], cold: ["white", "gold3", "cyan1"], warm: ["white", "gold3", "orange2"],
    },
    halo: { size: 520, alpha: 0.6 },
  },

  /** THE WAY IN (seconds from the tap). Beats: tap · to the centre + the key flies · in · press · turn + CLICK · RELEASE
   *  (the leaves open: the blue begins, 1.4 s from the tap) · dive · fly · arrive */
  enter: {
    /** the ceremony door fits the screen whole: its frame no wider than `maxW`, inside the grid margin and the safe
     *  zones (`layout()`), its centre at this share of the free band; it keeps coming closer (×push.k, already counted
     *  in the fit) until the dive; `slack` px of room for the tap's rebound and the shake of the release */
    stage: { y: 0.5, maxW: 460, slack: 4, push: { at: 1, k: 1.04, duration: 1.3, ease: "sine.inOut" } },
    /** the home under the door goes dark plum */
    dim: { color: "ink6", alpha: 0.74, duration: 0.45, ease: ease.out },
    /** tap: squash and rebound (x, y scale), then a lift */
    tap: { squash: [1.025, 0.955], rebound: [0.99, 1.035], down: 0.07, up: 0.13, settle: 0.1, downEase: "power2.out", upEase: "back.out(1.2)" },
    /** to the centre */
    travel: { at: 0.03, duration: 0.55, ease: "power3.inOut" },
    /** the key leaves its counter and flies an arc to the keyhole, turning lightly; the counter's own key goes to an outline */
    key: {
      at: 0.1, duration: 0.55, ease: "power2.inOut", bend: { x: -110, y: -110 }, turnFrom: -70, turnTo: 0,
      /** the key picture (nt_key_xl): its bow's middle (share of the picture) and the bow's share of its width */
      bow: { x: 0.263, y: 0.5, share: 0.53 },
      /** its light: this many bows wide */
      halo: { k: 2.6, alpha: 0.75, in: 0.12 },
      /** a glint every this many frames (every `litePerFrames` on the weak levels), size, life */
      trail: { perFrames: 2, litePerFrames: 4, size: [8, 16], life: 0.5 },
      /** it goes in: the shaft shortens into the keyhole (to this share), its shadow darkens the hole, the bow takes its place */
      insert: { at: 0.65, duration: 0.18, ease: "power3.in", shrink: 0.12, shade: 0.55 },
      /** the counter's key while its twin is away: this clear */
      counterAlpha: 0.3,
    },
    /** a speck of dust is pulled into the keyhole before the key arrives */
    suck: { at: 0.42, n: 10, from: 110, duration: 0.25, ease: "power2.in", size: [6, 12] },
    /** the pause before the turn: the bow is pressed in a touch */
    press: { at: 0.83, duration: 0.09, to: 0.93, ease: "power2.out" },
    /** the key turns a quarter with a spring, the dial turns the other way and the star opens */
    turn: {
      at: 0.93, duration: 0.3, ease: "back.out(2.4)", bowDeg: 90, ringDeg: -60, starDeg: 30, ringEase: "power3.out",
      /** the bow springs back to its size */
      springBack: { duration: 0.22, ease: "back.out(2)" },
      bolts: { duration: 0.2, ease: "power3.in" },
      rubies: { each: 0.03, duration: 0.1, ease: "power2.out" },
      runner: { duration: 0.3, ease: "power1.inOut", size: 90 },
      seam: { to: 1, duration: 0.2, ease: ease.in },
    },
    /** THE CLICK (seconds from the tap): a flash in the lock, a ring, sparks, a tick in the hand; then the dial, the
     *  bolts and the rubies go */
    click: {
      at: 1.07,
      flash: { to: 1.7, up: 0.05, down: 0.22, ease: "power2.out" },
      ring: { size: 330, from: 0.3, duration: 0.4, ease: "power2.out", alpha: 0.9 },
      sparks: { n: 10, power: 0.8 },
    },
    /** THE MOMENT: the lock bursts into light, the leaves swing open, sparks, the screen shakes */
    release: {
      at: 1.32, hold: 0.04,
      burst: { size: 300, up: 0.065, peak: 1.24, down: 0.22, ease: "expo.out", downEase: "power2.in" },
      lock: { to: 1.24, duration: 0.08, gone: 0.15, ease: "expo.out" },
      /** slow at first, then faster and faster */
      leaves: { duration: 1, ease: "sine.in", lag: 0.05 },
      flare: { w: 420, h: 34, duration: 0.45, ease: ease.out },
      shafts: { n: 3, deg: [-18, 0, 18], len: 520, w: 120, alpha: 0.32, duration: 0.5, ease: "power2.out" },
      sparks: { gold: 24, cyan: 14, power: 1.1 },
      shake: [[0, 0], [-1.2, 1.6], [1, -1], [-0.6, 0.6], [0.3, -0.2], [0, 0]],
      shakeStep: 0.035,
    },
    /** THE BLUE (shared with the way in without a door): the tunnel dives (rush, swirl, black heart), covers the screen,
     *  flies down to the wheel's heart and opens around the room. Seconds from its own start; through the door it starts
     *  `gap` after the release */
    dive: { gap: 0.7, duration: 0.8, ease: "power2.in", scale: 7, gone: 0.82, swirl: 1.3, spinDeg: 14, hole: { at: 0.35, duration: 0.6 } },
    /** the flight down the tunnel (from the end of the dive): one smooth glide, straight to the wheel's heart; the
     *  rush eases from the dive's speed to a cruise, then slows to land; everything wheels slowly round the heart */
    fly: { cruise: 1.7, slow: { duration: 0.8, ease: "power2.out" }, swirl: 0.8, path: "sine.inOut" },
    arrive: {
      /** from the start of the dive */
      after: 2.5,
      open: { duration: 0.6, ease: ease.out },
      /** the wheel is a touch small under the tunnel, grows softly to its size and breathes once (never past its
       *  size: it fills the screen's width, a bigger wheel would be cut at the sides). Steps: [scale, seconds] */
      wheel: { from: 0.93, keys: [[1, 0.7], [0.985, 0.35], [1, 0.45]], ease: "sine.inOut" },
      heart: { from: 190, to: 28, duration: 0.5, ease: "power2.in", alpha: 0.7 },
      ui: { delay: 0.35, duration: 0.4 },
      sparks: 10,
    },
  },

  /** THE WAY IN WITHOUT A DOOR (from the deck's summary and the first key): the blue is born at a point, a light flares
   *  there and a round opening grows out of it over the whole screen (as long as the dive); then the same blue */
  through: {
    heart: { size: 300, duration: 0.3, ease: ease.out },
    /** the opening starts at `start` × its size (a mask of no size is no mask: the whole tunnel would show) */
    iris: { at: 0.12, r: 80, start: 0.05 },
    sparks: 14,
  },

  /** THE WAY BACK (no door): the wheel's heart flares and opens into a round warm tunnel; a moment down it, then
   *  it fades open onto the home */
  back: {
    /** the room lets go: its heart flares, the wheel shrinks back */
    heart: { size: 260, duration: 0.35, ease: ease.out },
    wheel: { to: 0.94, duration: 0.4, ease: "power2.in" },
    ui: { duration: 0.25 },
    sparks: 14,
    /** the round opening grows out of the heart over the whole screen */
    iris: { at: 0.2, r: 100, duration: 0.8, ease: "power2.in" },
    swirl: 0.6,
    fly: { duration: 0.7, ease: "sine.inOut" },
    open: { duration: 0.7, ease: "power2.inOut" },
  },
} as const;

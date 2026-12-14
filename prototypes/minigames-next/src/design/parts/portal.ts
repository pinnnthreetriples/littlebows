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

  /** THE WAY IN (seconds from the tap). Beats: tap · to the centre + the key flies · in · turn · RELEASE · dive · fly · arrive */
  enter: {
    /** the ceremony door's width on the screen (min of this and the screen share), its centre (share of the screen) */
    size: { w: 290, share: 0.74, y: 0.47 },
    /** the home under the door goes dark plum */
    dim: { color: "ink6", alpha: 0.74, duration: 0.45, ease: ease.out },
    /** tap: squash and rebound (x, y scale), then a lift */
    tap: { squash: [1.025, 0.955], rebound: [0.99, 1.035], down: 0.09, up: 0.18, settle: 0.12, downEase: "power2.out", upEase: "back.out(1.2)" },
    /** to the centre */
    travel: { at: 0.25, duration: 0.7, ease: "power3.inOut" },
    /** the camera comes close to the lock for the key (×k), then keeps coming slowly closer (×push.k) until we dive in */
    zoom: { k: 1.6, push: { at: 1.95, k: 1.85, duration: 1, ease: "sine.inOut" } },
    /** the key leaves its plate and flies an arc to the keyhole (side view, then it goes in) */
    key: {
      at: 0.45, duration: 0.8, ease: "power2.inOut", bend: { x: -150, y: -60 }, turnFrom: -30, turnTo: 0,
      /** the key picture (nt_key_xl): its bow's middle (share of the picture) and the bow's share of its width */
      bow: { x: 0.263, y: 0.5, share: 0.53 },
      /** its light: this many bows wide */
      halo: { k: 2.6, alpha: 0.75, in: 0.15 },
      trail: { every: 0.03, size: [8, 16], life: 0.5 },
      /** it goes in: shrinks into the keyhole, the bow takes its place */
      insert: { at: 1.25, duration: 0.22, ease: "power3.in", shrink: 0.45, dx: 0.32 },
    },
    /** a speck of dust is pulled into the keyhole before it opens */
    suck: { at: 1.0, n: 18, from: 150, duration: 0.4, ease: "power2.in", size: [6, 12] },
    /** a click: the mechanism stops a moment (hit-stop) */
    click: { at: 1.47, hold: 0.06 },
    /** the key turns, the dial turns the other way, the bolts slide back, rubies light bottom to top */
    turn: {
      at: 1.53, duration: 0.4, ease: "power2.inOut", bowDeg: 90, ringDeg: -60,
      bolts: { duration: 0.3, ease: "power3.in" },
      rubies: { at: 1.5, each: 0.05, duration: 0.12, ease: "power2.out" },
      runner: { at: 1.5, duration: 0.6, ease: "power1.inOut", size: 90 },
      seam: { to: 1, duration: 0.3, ease: ease.in },
    },
    /** THE MOMENT: the lock bursts into light, the leaves swing open, sparks, the screen shakes */
    release: {
      at: 2.25, hold: 0.05,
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
    /** the dive: the camera goes into the arch; the door passes the screen's edges */
    dive: { at: 2.95, duration: 0.8, ease: "power2.in", scale: 7, gone: 0.82, swirl: 1.3, spinDeg: 14, hole: { at: 0.35, duration: 0.6 } },
    /** the flight down the tunnel, then the room opens around its light */
    /** the flight down the tunnel (from the end of the dive): one smooth glide, straight to the wheel's heart; the
     *  rush eases from the dive's speed to a cruise, then slows to land; everything wheels slowly round the heart */
    fly: { cruise: 1.7, slow: { duration: 0.8, ease: "power2.out" }, swirl: 0.8, path: "sine.inOut" },
    arrive: {
      at: 5.45,
      open: { duration: 0.6, ease: ease.out },
      /** the wheel is a touch small under the tunnel, grows softly to its size and breathes once (never past its
       *  size: it fills the screen's width, a bigger wheel would be cut at the sides). Steps: [scale, seconds] */
      wheel: { from: 0.93, keys: [[1, 0.7], [0.985, 0.35], [1, 0.45]], ease: "sine.inOut" },
      heart: { from: 190, to: 28, duration: 0.5, ease: "power2.in", alpha: 0.7 },
      ui: { delay: 0.35, duration: 0.4 },
      sparks: 10,
    },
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

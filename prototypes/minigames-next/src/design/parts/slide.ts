// The home's two slides (owner 2026-12-19: «дверь не вписывается в интерфейс совсем»): the day wheel and, a swipe away, the
// secret room's night wheel under its own sky. Everything that changes between them rides on ONE progress value p
// (0 day … 1 night) that a finger and the snap both drive: the wheels on a turntable, the sky's sweep, the clouds, the lamps,
// the main button. Every value of the look lives here (design system); the scene (scenes/homeSlide.ts) only runs them.
import { ease, time } from "../tokens";

export const slideLook = {
  /** the swipe on the hero: the first `decide` px of a touch say horizontal (|dx| over `ratio` × |dy|) or vertical (the page
   *  scrolls); past the ends the slide gives by `rubber`; a flick quicker than `flick` slides a second (p/s) switches whatever
   *  the place; the night is built `build` s after the home, and warmed (put on the GPU, drawn at `warm` alpha) from the
   *  touch on, so the first frame of the move does not stall */
  swipe: { decide: 10, ratio: 1.15, rubber: 0.3, flick: 1.4, window: 0.12, warm: 0.004, warmHold: 0.6, build: 1.1 },
  /** the snap to the nearest slide: a real spring (`stiffness`, `damping`: a hair under critical, so it lands with the
   *  slightest give) that starts from the finger's own speed, so a flick and a slow drag both end in one move; `eps` of p
   *  and `still` p/s are «at rest»; a frame longer than `step` s is cut in steps, and counts as `longest` s at most */
  snap: { stiffness: 210, damping: 25, eps: 0.002, still: 0.03, step: 0.008, longest: 0.064, vMax: 9 },
  /** the EDGE TAB (owner 2026-12-19, the way to the other slide): a capsule sticking out of the screen's edge at the wheel's
   *  middle, `visible` px of it in sight (the rest behind the edge), `w` × `h` in all; it gives a `nudge` px hop outward for
   *  `len` of every `period` s; its light breathes. It slides out by p = `outAt` and the other one slides in from `inAt`.
   *  Shown only where the hero has the screen's whole width (`maxGap`). The key (night) or the ruby (day) over the chevron. */
  tab: {
    w: 94, h: 56, visible: 52, maxGap: 40, nudge: 3, period: 4, len: 0.16, outAt: 0.2, inAt: 0.8,
    glow: { w: 116, h: 128, alpha: 0.85, period: 3.2, breath: 0.35, day: "gold5", night: "cyan2", lit: 0.25 },
    /** the contents stand on one axis at the capsule's middle, measured inward from the screen's edge: the picture nearest the
     *  wheel (`x` its middle), the arrow (`x`) between it and the edge, all inside the glass with room to spare */
    icon: { night: "nt_key", day: "hb_ruby", pic: 22, x: 29 },
    pointer: { w: 14, h: 20, line: 3, outline: 1.5, pts: [4, 4, 10, 10, 4, 16], fill: "white", edge: "violet12", x: 9 },
    /** the zone's height in px (at least `touch.min` anyway) */
    zone: 64,
    /** with no edge to stand at, the tutorial lights the hero's side edge this many rims tall */
    zoneRims: 1.4,
  },
  /** the wheels on the turntable: at rest the neighbour is `rest` of its size and as bright as `dim`; the moving pair rolls
   *  (the rim turns by the way it has travelled over the rim's radius) */
  turn: { rest: 0.9, dim: 0.78, dimEase: [0, 1], fade: 0.06 },
  /** the night's sky (the room's own picture, nb_bg), laid as the room lays it: `row` is the share of the picture's height
   *  that stands at the wheel's heart, `perWheel` its scale for the wheel's (measured on the room), `cover` the overscan.
   *  It comes in with depth, not with a wipe: it dissolves in over `fade` of p while it drifts `shift` of the screen's
   *  width to its place and settles from `zoom` closer; a `bloom` of light (its size in screen widths, gold turning to the
   *  night's blue) swells between the wheels half way and rides `travel` of the width against the move; far `stars` (per
   *  whole slide, in the sky above `down` of the wheel's height) drift against the move */
  sky: {
    row: 0.456, perWheel: 3.3, cover: 1.04, shift: 0.14, zoom: 0.12, fade: [0.18, 0.72],
    bloom: { size: 2.1, alpha: 0.34, travel: 0.5, from: "gold5", to: "cyan2" },
    stars: { per: 16, slow: 0.4, art: ["fx_glint", "fx_star"], size: [7, 16], life: [0.5, 1], drift: 70, down: 1.5, tint: ["white", "cyan1", "gold3"] },
  },
  /** the light behind the night wheel: the room's glow and two ray fans (as the room's `burst`), at `halo` and `rays` times the
   *  hero's width, as bright as the room's at home's ray alphas */
  light: { halo: 1.3, rays: 2.9, ray: "blue2", haloAlpha: 0.9 },
  /** the clouds at the hero's foot (the room's three): their widths (hero units), where (share of the hero's width from the
   *  middle, px up from the rim's foot), how far they rise from below, the stagger, the drift */
  clouds: { widths: [250, 290, 330], alpha: 0.85, at: [[0.0, 6], [-0.34, -6], [0.36, -10]], rise: 130, stagger: 0.12, from: 0.22, swing: 12, period: 6, anchorY: 0.3 },
  /** the stand under the wheel: it fades and sinks as less of the hero's foot is left for it (`over` px past the foot and it is gone) */
  stand: { over: 40 },
  /** the lamps of the ticker band and the hero halo go from gold to this */
  lamps: { tint: "cyan2" },
  /** the main button swap: the ticket hops out below this share of p (spin, shrink, fade), the plaque pops in above it */
  swap: { at: 0.5, spin: 160, outAt: 0, popEase: "back.out(2.6)" },
  /** no key: the wheel stays as bright as ever (it is the lure; owner 2026-12-19: the darkened wheel «плохо выглядит») and
   *  wears a golden LOCK on its hub: the door's lock pictures baked once at `bake` px (crisp), as wide as `ring` wheel units
   *  (the star inside), on a soft dark shadow (its width in rings, strength, drop) and a warm light that breathes behind it
   *  (`glow`); it sways `sway` deg every `period` s, its star the other way */
  sleep: {
    lock: {
      bake: 150, ring: 300, star: 190, shadow: { w: 1.5, alpha: 0.55, dy: 18, color: "night5" }, sway: 4, period: 3,
      glow: { w: 2.3, tint: "gold5", alpha: 0.55, amp: 0.3, period: 2.4 },
    },
  },
  /** a key arrives: the padlock bursts open (grows, fades), the lamps run a wave for `wave` s */
  wake: { lock: { to: 2.3, duration: 0.55, ease: ease.out }, wave: 1.6, sparks: 16, power: 1.3, ring: { to: 1.5, duration: 0.7 } },
  /** the key is gone (spent in the room): the padlock falls back onto the hub */
  sleepAgain: { from: 2.2, duration: 0.55, ease: ease.pop },
  /** the plaque (the ticket's place, as big as the ticket): the capsule, the word on it, the tag with the key and its number
   *  hanging on its lower edge. Without a key it is the same plaque, wider for its two words on one line (`need`), and
   *  the tag says 0 with its key dimmed; it stays `edge` px inside the screen's side */
  plaque: {
    w: 150, h: 54, wordFit: 112, wordY: -2, edge: 8,
    need: { w: 184, fit: 152, keyAlpha: 0.45 },
    tag: { y: 36, minW: 58, keyPic: 22, gap: 3 },
    glow: { w: 190, alpha: 0.5, tint: "cyan2", period: 2.2, amp: 0.3 },
    pop: { from: 0.55, to: 1, duration: 0.45 },
  },
  /** the way in: the wheel steps back (`back` of its size, dimmed to `dim`), the door pops out of its heart (as tall as `size` of the rim's
   *  width) on a back-out spring, a flare and a ring of sparks leave the hub */
  entry: {
    back: { scale: 0.9, dim: 0.72, duration: 0.35, ease: ease.out },
    size: 0.52,
    pop: { at: 0.08, duration: 0.6, ease: "back.out(2.4)" },
    flare: { size: 1.25, alpha: 0.6, duration: 0.55, ease: ease.out },
    sparks: { count: 12, reach: 0.5, step: 0.5236, power: 1 },
    ring: { to: 1.6, duration: 0.6, alpha: 0.7 },
    /** the door stands this long popped before the key flies (s) */
    hold: 0.18,
    /** back from the room: the plaque and the lamps greet the player */
    greet: { sparks: 12, power: 1 },
    /** the entry is refused (the room did not build): the door goes back into the wheel */
    undo: { duration: 0.4, ease: ease.windup },
  },
  /** in the game's camera the tab and the plaque fade out over this much of its move */
  game: { fade: 0.35 },
  /** the slide's settle: a ring of stars behind the arriving wheel */
  arrive: { sparks: 14, power: 1.2, reach: 0.9 },
  /** the lock shakes when a keyless player taps it: `knock` of the door (roomLook.door.knock) scaled to the wheel */
  knock: { x: -0.045, duration: time.long4, ease: "elastic.out(1,.3)" },
} as const;

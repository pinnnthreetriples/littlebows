// The home's two slides (owner 2026-12-19): the day wheel and, a swipe away, the secret room's DOOR under the room's own sky,
// as tall as the wheel with its crown and stand. Everything that changes between them rides on ONE progress value p
// (0 day … 1 night) that a finger and the snap both drive: the wheel and the door on a turntable, the sky, the lamps, the
// ticket and the door's key tag. Every value of the look lives here (design system); the scene (scenes/homeSlide.ts) only runs them.
import { time } from "../tokens";

export const slideLook = {
  /** the swipe (it starts on the hero, with a panel beside the wheel anywhere): the first `decide` px of a touch say horizontal (|dx| over `ratio` × |dy|) or vertical (the page
   *  scrolls); past the ends the slide gives by `rubber`; a flick quicker than `flick` slides a second (p/s) switches whatever
   *  the place; the night is built `build` s after the home, and warmed (put on the GPU, drawn at `warm` alpha) from the
   *  touch on, so the first frame of the move does not stall */
  swipe: { decide: 10, ratio: 1.15, rubber: 0.3, flick: 1.4, window: 0.12, warm: 0.004, warmHold: 0.6, build: 1.1 },
  /** the snap to the nearest slide: a real spring (`stiffness`, `damping`: a hair under critical, so it lands with the
   *  slightest give) that starts from the finger's own speed, so a flick and a slow drag both end in one move; `eps` of p
   *  and `still` p/s are «at rest»; a frame longer than `step` s is cut in steps, and counts as `longest` s at most */
  snap: { stiffness: 210, damping: 25, eps: 0.002, still: 0.03, step: 0.008, longest: 0.064, vMax: 9 },
  /** the EDGE TAB (owner 2026-12-19, the way to the door, on the day slide only: the way back is the swipe): a capsule sticking out
   *  of the screen's edge at the wheel's middle, with a panel beside the wheel at its ticket's, `visible` px of it in sight (the rest
   *  behind the edge), `w` × `h` in all; it gives a `nudge` px hop outward for
   *  `len` of every `period` s; its light breathes. It slides out by p = `outAt`.
   *  Stands at the screen's edge at any width (owner 2026-12-19: it vanished on wide screens). The key over the chevron. */
  tab: {
    w: 94, h: 56, visible: 52, nudge: 3, period: 4, len: 0.16, outAt: 0.2,
    glow: { w: 116, h: 128, alpha: 0.85, period: 3.2, breath: 0.35, tint: "cyan2", lit: 0.25 },
    /** the contents stand on one axis at the capsule's middle, measured inward from the screen's edge: the picture nearest the
     *  wheel (`x` its middle), the arrow (`x`) between it and the edge, all inside the glass with room to spare */
    icon: { art: "nt_key", pic: 22, x: 29 },
    pointer: { w: 14, h: 20, line: 3, outline: 1.5, pts: [4, 4, 10, 10, 4, 16], fill: "white", edge: "violet12", x: 9 },
    /** the zone's height in px (at least `touch.min` anyway) */
    zone: 64,
  },
  /** the wheel and the door on the turntable: at rest the neighbour is `rest` of its size and as bright as `dim`; the wheel
   *  rolls as it moves (its rim turns by the way it has travelled over the rim's radius) */
  turn: {
    rest: 0.9, dim: 0.78, dimEase: [0, 1],
    /** the door comes in between these shares of the way; with a panel at its side it waits nearer (`near` of the way), and comes in
     *  between the wheel that has left and the cards */
    fade: [0, 0.06], beside: { near: 0.5, fade: [0.4, 0.7] },
  },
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
  /** the light behind the door: the room's glow and two ray fans (as the room's `burst`), at `halo` and `rays` times the
   *  hero's width, as bright as the room's at home's ray alphas */
  light: { halo: 1.3, rays: 2.9, ray: "blue2", haloAlpha: 0.9 },
  /** the lamps of the ticker band and the hero halo go from gold to this */
  lamps: { tint: "cyan2" },
  /** the swap: the ticket hops out below this share of p (spin, shrink, fade), the door's key tag pops in above it */
  swap: { at: 0.5, spin: 160 },
  /** the first key arrives while the door is shown: the door wakes (design/parts/room.ts `locked`), a ring and sparks
   *  leave its lock; back from the room it greets the player the same way */
  wake: { sparks: 16, power: 1.3, ring: { to: 1.5, duration: 0.7, alpha: 0.7 } },
  /** THE DOOR on its slide: it stands from `top` rims over the wheel's heart down to the wheel's stand's foot (as tall as
   *  the day wheel with its crown and stand, so the two slides are one height) */
  door: { top: 1.14 },
  /** the KEY TAG on the door, `under` px under the lock's ring: a key and the keys' number, drawn at its own size; it
   *  breathes by `breath` every `period` s and stays in the game's own tag look */
  keyTag: { minW: 84, keyPic: 34, gap: 4, h: 38, pad: 14, under: 14, rest: 1, breath: 0.025, period: 2.4 },
  /** in the game's camera the tab and the key tag fade out over this much of its move */
  game: { fade: 0.35 },
  /** the slide's settle: a ring of stars behind the arriving wheel */
  arrive: { sparks: 14, power: 1.2 },
  /** the key tag shakes `x` px when a keyless player taps the door (the door itself knocks: design/parts/room.ts) */
  knock: { x: 9, duration: time.long4, ease: "elastic.out(1,.3)", sound: { level: 0.7, rate: 0.8 } },
} as const;

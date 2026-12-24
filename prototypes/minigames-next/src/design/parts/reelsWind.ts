// The look of «Тапай, заводи» (games/reels/windFx.ts, windDial.ts, windGale.ts): a great jewelled clockwork stands in the middle of the running reels, every tap
// takes it further apart and winds it (its parts: reelsWorks.ts), fire climbs round it as it is wound, the wind is drawn into it; wound to the top it draws breath, bursts and drives the
// reels in a storm. Units of the stage 1170 wide, times in s, turns in rad. When things happen and how fast the reels run: `wind` in reels.ts.
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";
type Pair = readonly [number, number];

export const windLook = /* @__PURE__ */ skinned({
  colors: { gold: 0xffb43c, warm: 0xffe2a0, honey: 0xffb84a },
  /** where the clockwork stands: a share of the field's height; the field's height it was drawn for, how small it gets on a lower one */
  seat: { y: 0.42, tall: 1560, least: 0.62 },
  /** how lit the spin is before a tap, by the last one, in the storm, in a row that is wound already; how quickly it follows */
  heat: { rest: 0.12, top: 1, storm: 1.5, wound: 0.55, rate: 9 },

  /** The running reels step back behind the clockwork (their dye: `smear.calm` in reelsSpin.ts): s until they have, how far in the storm; a tap and a stage bring back so much of their light for so
   *  long; as it dives into the stone all of it comes back at once: the blow that lets them go */
  calm: { inS: 0.16, storm: 0.12, tap: [0.42, 0.13] as Pair, stage: [0.4, 0.15] as Pair, outS: 0.09 },
  dial: {
    /** the dial, across */
    ring: 700,
    /** it is thrown up out of the stone, faster and faster, and strikes its place; it dives back into the stone */
    from: 0.16, inS: 0.2, rise: 1.7, turnIn: -2.4, slam: 5, outS: 0.35, /** a little up, nearer and turned back first */ liftS: 0.1, lift: 0.12, crouch: -0.26, away: 0.26, spinOut: 6.3, /** drawn out along its way */ long: 0.3,
    /** the whole of it is pressed in by a tap, in the very frame of the touch: by so much of its size (unwound, wound), the spring; how much bigger it is wound; strained it trembles, all as one */
    press: [0.062, 0.105] as Pair, /** while its parts are out it gives by this share */ apart: 0.4, spring: { stiff: 2100, damp: 30 }, /** it tips to the finger (units), turns round under it (rad a s) and springs back; the farther out the finger, the more */ tip: { x: 10, near: 0.45, reach: 420, more: 0.5, stiff: 1500, damp: 24 }, roll: { v: [1.6, 3.2] as Pair, stiff: 1700, damp: 22 }, swell: 0.02, /** nobody has tapped yet: its heart beats, so much bigger, beats a s */ beg: { k: 0.04, hz: 2.2, rate: 8 }, tremble: 2, trembleHz: 71,
    /** breath: drawn in */ breath: { k: 0.8 },
    /** how big it stands as it is wound */ size: 1.07, /** the storm: how big while its parts are out, and once it is whole; how it is thrown at the eye */ /** and how soon it stands so */ storm: { out: 1, k: 1.16, pop: 5, peak: 11, rate: 55 },
    /** the light in the stone */ /** and while the parts are out */ heart: { k: 2, a: 0.03, more: 0.05, out: 0.34, rate: 20 },
  },
  /** the fire round the dial (its shader: below): where it stands, how far its shape goes, how far it reaches; a tap and a stage throw more on it; out of `show` parts of its power it is seen whole */
  fire: { r: 344, inner: 0.78, outer: 700, sides: 28, reach: 92, power: [0.34, 0.86] as Pair, tap: [0.2, 0.4] as Pair, stage: 0.6, storm: 1.2, /** the climax: what it throws on; while the parts are out it burns round the plate */ fuel: 0.95, flung: 0.72, core: 318, breath: 0.1, damp: 6, show: 5, climb: [1.8, 4] as Pair, swirl: [0.16, 0.5] as Pair, stormK: 1.5, rate: 12 },
  /** the thin dusk over the reels: before a tap (only the pool below, not yet the reels), wound, while it draws breath, in the storm; under `few` it is not drawn */
  veil: { few: 0.01, color: 0x3c1c06, a: [0.08, 0.14] as Pair, breath: 0.5, storm: 0.06, rate: 16, outS: 0.22 },
  /** the soft dark behind the clockwork: how dark for the dusk, how wide, and how much wider when it stands apart; a little lower, as a shadow */
  pool: { color: 0x3a1a05, a: 9, k: 9.5, open: 0.016, y: 20 },

  /** the wind: lights drawn into the clockwork from the first stage on, close round it (far from it they are scratches on a film); in the storm they burst out of it */
  gale: {
    n: 22, far: [430, 620] as Pair, near: 330, s: [0.5, 0.3] as Pair, curl: 0.5, long: [0.5, 0.95] as Pair, wide: [0.16, 0.3] as Pair, a: [0.3, 0.6] as Pair,
    out: { from: 300, to: 1250, s: [0.2, 0.34] as Pair, /** short and full: a long thin one is a scratch */ long: [0.55, 1.1] as Pair, wide: [0.36, 0.62] as Pair, /** they leave it so long after the burst; then not before the key is in */ gust: 0.16 }, /** they go out so near the arch and the console, the stage's sides */ edge: 130, side: 50, tints: [0xffd070, 0xffb84a, 0xfff3d2],
  },
  /** under the finger: a burst, soon out, and a ring that runs out from under it; `soft`: how much of its own light it has. The last tap jams it: all of it is jolted once, then it is still */
  touch: { /** wider than a fingertip, and wider still as it is wound */ burst: [0.5, 0.85] as Pair, hoop: [2.3, 3.4] as Pair, calm: 0.42, calmHoop: 1.5, quick: 3.2, soft: 0.8, last: { burst: 0.5, hoop: 1.1, quick: 6, y: 12, s: 0.12, eye: 0.5 } },
  /** a tap: sparks off the teeth under the pawl; embers that rise off it all the time, more as it is wound */
  shed: { arts: ["rl_fm_streak"], n: 3, /** the place round the gear */ at: [-2.5, -2.1] as Pair, v: [700, 1500] as Pair, size: [90, 210] as Pair, life: [0.22, 0.42] as Pair, fade: 5, g: 900, drag: 1.8, r: 232 },
  /** the light a blow throws out of it: thin streaks, out as soon as they are slow (`least`, units a s): a slow one is a scratch on the glass */
  streak: { arts: ["rl_fm_streak"], vMin: 1000, vMax: 2700, sizeMin: 130, sizeMax: 340, lifeMin: 0.2, lifeMax: 0.42, fade: 5.5, g: 0, drag: 3, align: true, least: 620 },
  ember: { every: [0.09, 0.03] as Pair, v: [90, 380] as Pair, up: 240, size: [18, 46] as Pair, life: 0.8, fade: 2.2, drag: 0.8, r: [300, 400] as Pair, sway: 60 },
  /** at a stage a star of light flies from the dial to each lamp it lights, the lamp bursts; a tap sends one from the finger to its lamp on the dial, quicker */
  fly: { n: 10, tap: 0.1, s: 0.2, arc: 220, k: 0.18, trail: 0.5, wide: 1.2 }, pop: { n: 8, s: 0.26, glow: 2, star: 0.32 },
  /** light up the bars between the reels: a stage, the storm, the wave as the clockwork goes into the stone */
  run: { x: [8, 291, 586, 876, 1162], /** gone before the first reel strikes */ s: 0.22, lag: 0.03, long: 1.4, wide: 0.7, a: [0.5, 0.6, 0.95] as readonly number[], grow: [0.8, 1, 1.6] as readonly number[] },
  /** a stage: a hoop out of the dial; what is thrown open is the blow */
  stage: { burst: 0, hoop: 2.8, streaks: 9, quick: 3, soft: 0.5 },
  /** the eye: nearer as it is wound; thrown by a tap, a stage, the blow; it trembles in the storm */
  camera: { k: 0.028, stage: 0.3, blow: 1.1, breath: 0.06, storm: 0.02, tremble: 0, hz: 47, stiff: 300, damp: 15, outS: 0.2 },

  /** it bursts: the flash over the field, one hoop, what flies; `lock`: the key falls in (the sparks) and is turned to its end (the hoop) */
  blast: { flash: 0.8, flashS: 0.12, flashK: 24, burst: 0.9, hoop: 6.5, quick: 5, soft: 0.2, streaks: 30, jolt: 9, lock: { burst: 0, hoop: 5.4, streaks: 14, quick: 3, soft: 0 } },
  rays: { k: 3, a: 0.12, /** the climax */ peak: 0.3, turn: 0.5, inS: 0.16, tint: 0xffb040, back: 0xffdc9c },
  /** the stone as it is thrown out of it */ rise: { burst: 0.7, quick: 3, soft: 0.5 },
  /** the stone it dives into: pressed in, thrown out, at rest (s); `weak`: not wound to the top */ dive: { press: { down: 0.8, up: 1.2, inS: 0.06, outS: 0.08, backS: 0.13 }, burst: 1.7, hoop: 4.2, streaks: 26, quick: 2.4, soft: 0.6, bow: 75, turn: Math.PI * 2 / 3, weak: { burst: 1, hoop: 2.2, streaks: 14, quick: 2.4, soft: 0.5 } },

  /** the words, always under the clockwork (from its middle, in its own units): how they are popped */
  words: { y: 640, from: 0.6, over: 2.4, inS: 0.12, /** the hint comes after the light that runs up from the ruby */ late: 0.1, hop: 0.07, /** as the glove pokes */ poke: 0.09, hopS: 0.16, breath: 0.012, hz: 2.2, /** what calls for the first tap beats like a heart */ beg: 0.035, outS: 0.07, small: 0.15, ring: 0.05,
    /** the climax: it slams in from the glass */
    peak: { y: 650, from: 1.4, inS: 0.09, beat: 0.018 }, lasts: { y: 922, at: 1.42 },
    /** both stand till the dial, on its way into the stone, runs into them: when its lower edge is so near their middle; they are pressed flat and thrown down before it */ struck: { near: 70, outS: 0.08, flat: 0.45, wide: 1.12, down: 170 } },
  /** where the glove touches the gear, from its middle: its rim up on the right, clear of the key at rest and turned; how big it is; what each next poke throws on the fire */ glove: { x: 170, y: -150, k: 0.8, fire: [0.26, 0.4, 0.56] as readonly number[], /** a ring runs out of the clockwork from under its poke */ hoop: 3.2 },
} as const, home.wind);

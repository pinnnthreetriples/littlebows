// The look of «Тапай, заводи» as a whole (games/reels/windFx.ts): the dusk over the running reels and the dark pool under the watch, the eye, the light that flies from a finger to the numeral it lights,
// the blow of a tap, the words. The watch itself: reelsWatch.ts, the run of the background: reelsRush.ts, the climax: reelsFinale.ts. Units of the stage 1170 wide, times in s.
import { skinned } from "../reelsSkin";
import type { LetterWord } from "./reelsGears";
import { home } from "./reelsHome";
type Pair = readonly [number, number];

export const windLook = /* @__PURE__ */ skinned({
  colors: { gold: 0xffb43c, warm: 0xffe2a0, honey: 0xffb84a },
  /** The watch hangs right under the arch, as great as the field lets it: so high a field for its own size, its smallest and greatest (four fifths of the screen); its middle and its foot from the arch, in its
   *  own units; the words stand in the middle of what is left under it, whole in so much of it */
  seat: { tall: 1365, least: 0.6, most: 1.32, y: 634, foot: 1008, words: 330 },
  /** how lit the spin is before a tap, by the last one, in the storm, in a row that is wound already; how quickly it follows */
  heat: { rest: 0.12, top: 1, storm: 1.5, wound: 0.55, rate: 9 },

  /** The running reels step back behind the clockwork (their dye: `smear.calm` in reelsSpin.ts): s until they have, how far in the storm; a tap and a stage bring back so much of their light for so
   *  long; as it dives into the stone all of it comes back at once: the blow that lets them go */
  calm: { inS: 0.16, storm: 0.2, tap: [0.42, 0.13] as Pair, stage: [0.4, 0.15] as Pair, outS: 0.09 },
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
  veil: { few: 0.01, color: 0x0a0630, a: [0.08, 0.14] as Pair, breath: 0.5, storm: 0.1, rate: 16, outS: 0.22 },
  /** the soft dark behind the clockwork: how dark for the dusk, how wide, and how much wider when it stands apart; a little lower, as a shadow */
  pool: { color: 0x0a0428, a: 9, k: 9.5, open: 0.016, y: 20 },

  /** under the finger: a burst, soon out, and a ring that runs out from under it; `soft`: how much of its own light it has. The last tap jams it: all of it is jolted once, then it is still */
  touch: { /** wider than a fingertip, and wider still as it is wound */ burst: [0.38, 0.55] as Pair, hoop: [1.5, 2.2] as Pair, calm: 0.3, calmHoop: 1, quick: 3.2, soft: 0.8, last: { burst: 0.5, hoop: 1.1, quick: 6, y: 12, s: 0.12, eye: 0.5 } },
  /** embers that rise off it all the time, more as it is wound (`ember`) */
  /** the light a blow throws out of it: thin streaks, out as soon as they are slow (`least`, units a s): a slow one is a scratch on the glass */
  streak: { arts: ["rl_fm_streak"], vMin: 1000, vMax: 2700, sizeMin: 130, sizeMax: 340, lifeMin: 0.2, lifeMax: 0.42, fade: 5.5, g: 0, drag: 3, align: true, least: 620 },
  /** What a tap that winds throws out of the watch (windSalvo.ts): four shots, one after another; [the first tap, the last one] in each. `r`: the rim, `v` units a s, `out`/`on`: which part of it goes away from the middle
   *  and along the rim; every thing is drawn into nothing as it falls */
  salvo: {
    kinds: 4, r: 372, fade: 7, spin: 15, streak: { drag: 3.2, size: [150, 360] as Pair, life: [0.18, 0.36] as Pair, fade: 5.5, tint: 0xffe2a0, least: 1000 },
    /** six jets, three things in each, one behind the other */
    jets: { arts: ["rl_wa_gear2", "rl_wa_loz", "rl_wa_screw"], n: [12, 21] as Pair, one: 3, slower: 0.2, lag: 0.03, v: [1700, 2900] as Pair, out: 0.62, up: 260, g: 2600, drag: 0.9, size: [70, 150] as Pair, life: [0.5, 0.8] as Pair },
    /** a ring that opens at once, all but stands and falls */
    ring: { arts: ["rl_wa_loz"], n: [14, 22] as Pair, v: [2300, 3700] as Pair, up: 0, g: 1700, drag: 5.2, size: [90, 120] as Pair, life: [0.55, 0.7] as Pair },
    /** out of the crown, a fan that rises and rains down; `y`: the crown */
    fountain: { arts: ["rl_wa_gear1", "rl_wa_star", "rl_wa_gear2", "rl_wa_cog"], n: [10, 18] as Pair, y: -520, spread: 1.15, v: [1500, 2500] as Pair, more: 1.35, g: 4300, drag: 0.4, size: [80, 170] as Pair, life: [0.7, 1] as Pair, lag: 0.05 },
    /** arms of a whirl: what leaves first is the slowest */
    spiral: { arts: ["rl_wa_star", "rl_wa_moon", "rl_wa_star", "rl_wa_loz"], n: [12, 22] as Pair, arms: 4, wind: 1.5, least: 0.5, on: 0.55, lag: 0.09, v: [1900, 3100] as Pair, up: 120, g: 1500, drag: 1.9, size: [70, 140] as Pair, life: [0.5, 0.75] as Pair },
  },
  ember: { every: [0.09, 0.03] as Pair, v: [90, 380] as Pair, up: 240, size: [18, 46] as Pair, life: 0.8, fade: 2.2, drag: 0.8, r: [300, 400] as Pair, sway: 60 },
  /** at a stage a star of light flies from the dial to each lamp it lights, the lamp bursts; a tap sends one from the finger to its lamp on the dial, quicker */
  fly: { n: 10, tap: 0.1, s: 0.2, arc: 220, k: 0.18, trail: 0.5, wide: 1.2 }, pop: { n: 8, s: 0.26, glow: 2, star: 0.32 },
  /** light up the bars between the reels: a stage, the storm, the wave as the clockwork goes into the stone */
  run: { x: [8, 291, 586, 876, 1162], /** gone before the first reel strikes */ s: 0.22, lag: 0.03, long: 1.4, wide: 0.7, a: [0.5, 0.6, 0.95] as readonly number[], grow: [0.8, 1, 1.6] as readonly number[] },
  /** a stage: a hoop out of the dial; what is thrown open is the blow */
  stage: { burst: 0, hoop: 2.8, streaks: 9, quick: 3, soft: 0.5 },
  /** the eye: nearer with every tap that winds, never back again; thrown by a tap, a stage, the blow; it trembles in the storm */
  camera: { k: 0.15, tap: 1, stage: 1.9, blow: 1.1, breath: 0.088, storm: 0.05, tremble: 0, hz: 47, stiff: 330, damp: 26, outS: 0.2 },

  /** it bursts: the flash over the field, one hoop, what flies; `lock`: the key falls in (the sparks) and is turned to its end (the hoop) */
  blast: { flash: 0.8, flashS: 0.12, flashK: 24, streaks: 30, jolt: 9, lock: { burst: 0, hoop: 5.4, streaks: 14, quick: 3, soft: 0 } },
  rays: { k: 3, a: 0.12, /** the climax */ peak: 0.3, turn: 0.5, inS: 0.16, tint: 0xffb040, back: 0xffdc9c },
  /** the stone as it is thrown out of it */ rise: { burst: 0.7, quick: 3, soft: 0.5 },
  /** the stone it dives into: pressed in, thrown out, at rest (s); `weak`: not wound to the top */ dive: { press: { down: 0.8, up: 1.2, inS: 0.06, outS: 0.08, backS: 0.13 }, turn: Math.PI * 2 / 3, weak: { burst: 1, hoop: 2.2, streaks: 14, quick: 2.4, soft: 0.5 } },

  /** the words, always under the clockwork (from its middle, in its own units): how they are popped */
  words: { from: 0.6, over: 2.4, inS: 0.12, /** the hint comes after the light that runs up from the ruby */ late: 0.1, hop: [0.07, 0.15] as Pair, /** as the glove pokes */ poke: 0.09, /** as the watch runs down by a click */ slip: 0.08, hopS: 0.16, breath: 0.012, hz: 2.2, /** what calls for the first tap beats like a heart */ beg: 0.035, outS: 0.07, small: 0.15, ring: 0.05,
    /** the climax: its letters are thrown in from the edges as the watch bursts (gears/letters.ts), stand till they have been read, and go into the stone one after another: that lets the reels go. What a letter that
     *  strikes throws out of its place, all of them as they slam, one that is in the stone; the last one of those has the blow of `dive.weak` */
    peak: {
      y: 14, lines: [
        { art: "rl_fw_w0", halo: "rl_fw_h0", y: -106, at: 0, k: 0.94, grow: [1, 1], cuts: [0.1537, 0.3201, 0.4919, 0.6462, 0.8376] },
        { art: "rl_fw_w1", halo: "rl_fw_h1", y: 109, at: 0.1, k: 0.94, grow: [1, 1], cuts: [0.1675, 0.3673, 0.5382, 0.7218, 0.9302] },
      ] as readonly LetterWord[],
      letter: { streaks: 4 }, slam: { burst: 1.5, hoop: 5, streaks: 16, quick: 3, soft: 0.6, quake: 14, y: 10, s: 0.2 }, stone: { streaks: 3 },
    },
    /** the ribbon of a row stands under it, and is pressed flat and thrown down before the first letter on its way into the stone */ lasts: { y: 392, at: 0.6 }, struck: { outS: 0.08, flat: 0.45, wide: 1.12, down: 170 } },
  /** The capsule a word stands in (windSign.ts): the half of its height, its width and how much of the picture is an end (the middle between them is stretched); where its bulbs stand, from the top one round to the right; how big the
   *  word is in it and how much lower; the picture of the word itself */
  sign: {
    width: 948, tall: 392, one: { art: "rl_cp_one", end: 170, bulbs: [[0, -117], [340, -117], [457, 0], [340, 117], [0, 117], [-340, 117], [-457, 0], [-340, -117]] as readonly Pair[] },
    two: { art: "rl_cp_two", end: 206, bulbs: [[0, -171], [340, -171], [457, 0], [340, 171], [0, 171], [-340, 171], [-457, 0], [-340, -171]] as readonly Pair[] },
    words: { hint: { board: "two", k: 0.78, y: 4 }, more: { board: "one", k: 0.78, y: 2 }, go: { board: "one", k: 0.73, y: 2 } } as const,
    /** the soft dark it throws on what is behind it: how much wider and taller than it, how far down; how dark; how far up it is thrown from the light as it falls */
    shade: { tint: 0x05021c, wide: 1.55, tall: 2.8, y: 56, a: 1, far: 60 },
    bulb: 0.8, /** the light over a burning bulb */ glow: { k: 1.05, tint: 0xffae3c, a: 0.8, hot: 0.55 },
    /** it falls out of the clockwork: from so high, so small, s; drawn out on its way; one that turns over (another word stood there) comes on edge */
    fall: { y: -190, k: 0.55, s: 0.13, long: 0.24, thin: 0.12 }, flip: { s: 0.15, over: 2.2, y: 26, /** so thick is its edge, a share of its height */ edge: 0.1 },
    /** it strikes its place: how fast it is pressed flat, sinks (units a s) and rocks (rad a s); the springs that bring it back; how much of that a turned one has */
    land: { flat: 5.6, down: 520, rock: 0.9, soft: 0.45, streaks: 8, y: 7, s: 0.1 }, flat: { stiff: 900, damp: 17 }, sway: { stiff: 620, damp: 13 }, tilt: { stiff: 480, damp: 9 }, most: { flat: 0.2, y: 46, tilt: 0.09 },
    /** the word grows on it as it comes, and leaps as it strikes: it starts so long after that */ word: { late: -0.13, turned: -0.13 },
    /** the bulbs light up one after another round it, each with a flare that is gone at `cool` a s; then a light runs round it: how low it is between, how many of them, rounds a s, how sharp */
    lamps: { every: 0.032, rate: 34, cool: 5, run: { low: 0.22, n: 2, hz: 0.62, sharp: 1.6 }, flare: 1 },
    /** a tap knocks it (at first, wound to the top): flat, down, and over to the side of the finger, `reach` units out all of it */
    tap: { flat: [2.6, 4.6] as Pair, down: [300, 560] as Pair, rock: [0.55, 1.15] as Pair, reach: 330, flare: 1 },
    /** it goes: thrown up a little first (`up`, for `lift` of the time), then it turns over its long side and falls */
    out: { s: 0.17, lift: 0.3, up: 26, down: 120, k: 0.9, tilt: 0.07 },
  },
  /** where the glove touches the gear, from its middle: its rim up on the right, clear of the key at rest and turned; how big it is; what each next poke throws on the fire */ glove: { x: 170, y: -150, k: 0.8, fire: [0.26, 0.4, 0.56] as readonly number[], /** a ring runs out of the clockwork from under its poke */ hoop: 3.2 },
} as const, home.wind);

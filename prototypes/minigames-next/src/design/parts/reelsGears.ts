// The look of «Лови шестерёнки» (games/reels/catch.ts, games/reels/gears/): eight jewelled gears fly out of the depth of a dial at the
// player's face, glide by and come again; a fuse burns round the dial, each catch is a blow, the sum of the percents stands in light. Units of the stage 1170 wide, times in s, turns in rad.
import type { BigWord } from "./reelsBig";
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";

type Pair = readonly [number, number];
type Words = readonly BigWord[];
/** words that are thrown letter by letter: where the picture is cut between two letters, shares of its width */
export interface LetterWord extends Pick<BigWord, "art" | "halo" | "y" | "at" | "k" | "grow"> { cuts: readonly number[]; /** a sum stands over them: they come from under it only */ low?: true }
type Stops = readonly (readonly [number, string])[];
const bare = { x: 0, hit: 0.15, cut: [6, 2], grow: [1, 1], wave: 0, haste: 1.6, trims: [] } as const;

export const gearsLook = /* @__PURE__ */ skinned({
  colors: { gold: 0xffb43c, warm: 0xffd98a, white: 0xffffff, ember: 0xff8a2a, deep: 0x2a1203 },
  few: 0.01,
  /** a tap on what is only show: the rest of it runs so many times quicker; not before the title is in, nor by a finger that still catches */
  haste: { times: 3, start: 0.95, end: 0.8 },
  /** when each gear comes out of the dial, s from the start */
  out: [0, 0.08, 0.16, 0.34, 0.42, 0.5, 0.7, 0.78],
  /** how a gear flies (gearRun.ts); sizes are shares of its working size, ways are shares of the oval round the dial (`rx`, `ry` units, `wall`: how near the field's edge) */
  flight: {
    rx: 425, ry: 900, wall: 130, /** the eight places all over the field (shares of its half), the order they are taken in: far from one another */ seats: [[-1, -1], [1, 1], [0.08, 0.54], [1, -0.94], [-1, 0.12], [-0.08, -0.54], [-1, 0.94], [1, -0.12]] as readonly Pair[],
    /** each goes round its own place: how far, no more than such a share of the field, how fast */ round: { x: 92, y: 96, most: 0.2, rate: 2.6 },
    /** the sparks as a gear snaps shut */ snap: 5, /** out of the depth: how small, how long; the first time right at the player's face: how big, when, how it springs back */
    deep: 0.1, /** one that comes again is seen only once it is out of the dial (shares of the way out) */ clear: [0.34, 0.5] as Pair, rushS: 0.4, leap: 0.3, faceS: 0.5, face: { k: 2.2, at: 0.52, /** it closes with a blow there: how much it swells */ punch: 0.16, over: 1.1 },
    /** the time to catch it: how long (each its own), how it grows as it comes nearer */
    glideS: [0.85, 1.35] as Pair, vary: 0.618, from: 0.84, out: 1.12, /** where it hangs then: from here to there it goes outward */ near: 0.95, far: 1.06,
    /** past the glass: how big, how far out, over which share it goes clear; so long behind the player; still caught after it has gone */
    passS: 0.26, past: 3.3, wide: 1.4, fade: 0.14, gapS: 0.06, graceS: 0.06,
    /** how they whirl out of the dial, how they bob */
    swirl: 1.1, bob: 16, bobHz: 3.1, bobY: 0.8,
    /** a blow throws them aside: how hard, how far it is felt, the spring that brings them back; how much quicker they turn, how soon that is over */
    spring: { v: 620, far: 900, k: 90, damp: 9, whirl: 9, calm: 3 },
    /** the time is over: past the player one after another, or home into the dial */
    fleeS: 0.26, fleeLag: 0.012, fleeWide: 2.4, /** all eight at once: so much of their tails */ fleeTail: 0.45, dropS: 0.4, dropLag: 0.012, dropWide: 0.6, /** they stand still till the shutter slams: its blow throws them */ hold: 0.17, /** the biggest are the faintest: all eight at the glass at once would be a sheet of gold */ melt: 0.4, /** what is left falls: a hop first, how hard down */ hop: 620, fall: 6400,
    /** how far a gear has come apart: out of the depth the first time and later (till which share of the way it is whole), past the glass, as it falls */
    open: { /** it flies in pieces, so far apart, till a share of the way, and snaps shut in the next few hundredths; its joints spring once */ first: 1, held: 0.62, from: 0.38, till: 0.52, again: 0.6, againFrom: 0.42, againTill: 0.62, spring: 0.16, springW: 0.14, pass: 0.42, flee: 1, drop: 1, /** a blow opens it in this share of its way */ burst: 0.7, /** a blow, a miss near by: its joints give a little; how quickly, how soon they close */ jolt: 0.45, quick: 34, calm: 7.5 },
  },
  /** a gear: the pictures, how wide its wheel stands, units, `k` of that at its working size, how it sways about an axis that turns, how thick it is */
  gear: {
    art: ["rl_wd_gear", "rl_ct_gear1"] as const, royalEvery: 4, d: 285, k: 0.62, /** on a short field they are smaller */ short: { tall: 1500, least: 0.82 }, /** a finger takes the nearest one within so much */ touch: 235, thick: 1.1,
    tilt: 0.5, tiltHz: [2.1, 3.1] as Pair, axisHz: 0.45, spin: 2.6, flat: 0.2, run: 700, /** how much quicker it turns as it comes at the glass */ rush: 3,
    /** its side: the plain edge laid so many times through its depth, a little darker at the back */
    rim: { n: 3, depth: 46, tint: 0xffffff, dark: 0xa06a3c, /** the farthest is its dark outline */ ink: 0x1c0a02 },
    /** its pieces (tools/make-parts.py): how far the middle of each is from the wheel's, units; how far each goes when it is all open; which come later out and earlier in (a share of the way) */
    parts: {
      rim: 98, side: 87, band: 40.5, rimFar: 190, bandFar: 120, tumble: 1, bandLate: 0.2,
      /** no two quarters go alike: how fast, how far off their own way, how they turn, how much sooner each is home */
      laws: [{ v: 0.85, off: 0.22, turn: 1.1, soon: 0 }, { v: 1.12, off: -0.28, turn: -1.7, soon: 0.14 }, { v: 0.95, off: 0.16, turn: 1.5, soon: 0.06 }, { v: 1.25, off: -0.2, turn: -2.1, soon: 0.22 }],
      screw: { r: 98, k: 0.62, far: 250, early: 2.4, turn: 9, /** from here on they grow smaller, to nothing */ gone: 0.45 }, hub: { k: 0.84, turn: 1.6 }, crown: { r: 156, far: 120 },
      /** the flash as the joints close: how bright, how near closed it begins */ lock: { a: 0.75, from: 0.2 },
    },
    /** the crowned ones: how the crown rocks and leans the way they fly */
    royal: { rock: 0.2, hz: 4.2, lean: 0.16 },
    /** the lamp up on the left: the face as it looks away from it and at it; the flash on the way; deep in the dial it is dark */
    light: { x: -0.6, y: -0.8, dark: 0x9a6e40, full: 0xffffff, rest: 1, amp: 0.4, at: 0.3, w: 0.1, a: 0.5, deep: 0x6e4420 },
    halo: { k: 5, a: 0.55, amp: 0.16, hz: 7, tints: [0xffa52c, 0xffe2a0] },
    /** the light it draws behind it: only a quick one has it */
    tail: { ax: 0.93, k: 0.95, wide: 2.3, from: 620, full: 1700, a: 0.8 },
    /** «tap me», until the first is caught: a swell and a ring that runs out of it */
    call: { every: 0.95, s: 0.62, from: 0.55, to: 1.22, a: 0.6, swell: 0.07 },
  },
  /** the glove drops from the arch and snaps its fingers, the velvet runs from it (gears/snap.ts, hall.ts): when it snaps, how soon the game may begin; where its fingers are (`y`: under the arch's foot), how big, how it leans; where it
   *  comes from, how it is turned there; how it draws back and rings; how long it stays and goes; its light, how hard it and the halves strike as they meet */
  call: {
    /** the loss is seen first: the glove comes so long after the last blow */ lost: 0.26,
    inS: 0.12, snap: 0.17, s: 0.5, x: 585, y: 250, k: 1.5, lean: 0.35, over: 1.4, from: [120, -760] as Pair, turn: 0.5, back: 0.3, kick: 0.35, hz: 30, damp: 12, wait: 0.12, outS: 0.18,
    flash: 0.6, hoop: 1.5, streaks: 12, quake: 10, meet: { quake: 16, lamps: 0.8 },
  },
  /** what the reels go behind: the theatre's velvet (curtain.ts): how long its rail runs, in and out, how soon the light comes on it and goes; dust off its seam; the light behind the dial, in the last second, how it breathes and
   *  beats; rays out of the dial (how bright in the game, as the sum stands, as nobody caught any) */
  hall: { inS: 0.27, outS: 0.42, litS: 0.3, darkS: 0.13, /** a soft dark on the cloth behind the words, the dial and the sum: the braid steps back there */ pool: { w: 1240, h: 1080, a: 0.55, /** while the gears fly there are no words on it */ game: 0.4, tint: 0x1c0a02 }, /** one more on the braid alone while words or the sum stand on it: gold on gold is not read; its middle under the dial's */ hush: { w: 330, h: 1250, a: 0.82, y: 150, rate: 9 }, seam: { rows: 11, n: 2, v: 420, size: 0.7 }, rays: { tint: 0xffd98a, k: [4.1, 4.7], a: 0.2, hot: 0.14, sum: 0.24, none: 0.24, turn: [0.16, -0.11], rate: 5 }, /** the cloth itself in that heat, how soon it is hot, cold again, a s */ dye: { tint: 0xffa0b6, up: 40, down: 4.5 }, /** so much of the curtain's dark under the arch and at its foot, in the words and in the game */ dusk: [0.6, 0.45] as Pair, glow: { k: 12.5, /** so much wider when it is hot */ wide: 0.45, tint: 0xe09a3c, a: 0.68, /** each catch leaves it brighter: so much more with all of them */ won: 0.22, hot: 0xff3e6c, hotA: 0.95, /** the soft dark on the cloth is so much less then */ clear: 0.45, breath: 0.05, hz: 12.6, beat: 0.3, /** a catch, the first and the last */ hits: [0.12, 0.5] as Pair, swell: 0.12, calm: 7 },
    /** dust that flies at the player out of the dial */ dust: { every: 0.035, from: 190, v: 700, vMax: 1700, size: 60, sizeMax: 190, life: 0.62, fade: 3, a: 0.5 } },
  /** the dial they come out of, its fuse; the numbers in it */
  ring: {
    /** in the game it stands behind everything: how big, how much of it is seen, more in the last second, its lights; how soon it goes back, comes forward again */
    behind: { k: 1.9, a: 0.36, /** its gold is duller then: the gears are read before it */ tint: 0xccbb9c, lights: 0.5, wait: 0.12, backS: 0.34, foreS: 0.13 },
    d: 470, y: 0.5, inS: 0.23, tint: 0xf0dcb8, bright: 0xffffff, /** the enamel and its gold in the last second */ ember: 0xd08a78,
    /** that second's fire in the enamel: a ring of light, `k` of the dial; at first, at the end, with a beat; how soon it is there, a s */
    fire: { d: 300, k: 1.04, tint: 0xff3e6c, stops: [[0, "rgba(255,255,255,0)"], [0.6, "rgba(255,255,255,0)"], [0.7, "rgba(255,255,255,.75)"], [0.8, "rgba(255,255,255,1)"], [0.9, "rgba(255,255,255,.7)"], [1, "rgba(255,255,255,0)"]] as Stops, a: 0.4, hot: 0.62, beat: 0.3, rate: 9, few: 0.02 },
    /** the last two stones: the dial moves on by a seat with a blow and all its stones flare: s, how far past it, the flare; how long the whole dial stands once all are caught; the blow of the sum that leaps to the whole */
    whole: { last: 2, s: 0.2, over: 2, flareS: 0.34, stones: 1.5, lit: 0.75, quake: 14, stay: 0.58, sum: 28,
      /** the last stone has locked: «8» strikes the second out of the dial: how big it comes, how soon it is there; the flare runs round the stones, so much later from one to the next, so often, how bright; the stage burns */ eight: { from: 1.8, s: 0.12, over: 1.2, lag: 0.026, laps: 2, flareS: 0.13, flare: 1.7, flash: 1, hoop: 3.4, streaks: 24 } },
    /** its four quarters: as wide as this the whole dial is in their size, how far the middle of one is from the dial's (a share of it); where they fly in from, one after another, turned and nearer the eye; how they fly out */
    quarters: { whole: 469.7, r: 0.369, from: 1250, lags: [0, 0.022, 0.038, 0.06], s: 0.17, turn: -1.1, tumble: 2.4, big: 1.9, /** it strikes its place: pressed in, springs */ kick: 16, hz: 62, damp: 24, streaks: 5, out: 1250, fall: 300, spin: 3, melt: 0.15,
      /** the trail behind a quick one: from what speed, how long, how wide; on its way out it is only a breath */ trail: { from: 900, full: 3000, a: 0.75, k: 2.2, wide: 5, out: 0.22 } },
    /** the shutter: six leaves; they grow in from under the dial, tremble, spring open (how far they turn aside, how small they are under the dial) */
    blades: { n: 6, r: 190, inS: 0.11, lag: 0.09, tremble: 0.035, hz: 70, /** pressed the other way first */ press: -0.14, pressS: 0.04, openS: 0.12, over: 0.9, turn: 0.75, least: 0.13, out: 1000, tint: 0xd9b27a },
    well: { d: 380, stops: [[0, "#5a2c08"], [0.45, "#2c1203"], [0.86, "#0f0501"], [1, "#0f0501"]] as Stops },
    /** the places in its enamel for the stones of the caught gears: where, how big, the empty one; a stone locks with a turn */
    seats: { r: 199, k: 0.6, hole: 0.56, /** a steady light on a stone; at the end each flares in its turn, the empty places go out */ glow: { k: 1.5, a: 0.5, amp: 0.15, hz: 5 }, flare: { k: 0.35, lag: 0.018, s: 0.12 }, /** a new one is set: a flash runs back through all that are there, one after another */ chain: { k: 0.3, a: 0.6, lag: 0.045, s: 0.16 }, outS: 0.12, inS: 0.24, lag: 0.12, over: 3, lockS: 0.11, turn: -1.4, big: 1.5, /** the empty one: dark glass, its rim, the light on its edge: from, to (rad), how wide */ glass: { d: 132, edge: 4, wide: 6, in: 9, light: 1.3, groove: "rgba(8,4,34,.9)", rim: "#8a6428", stops: [[0, "#4a2a9c"], [0.55, "#2a1460"], [1, "#12082e"]] as Stops, shines: [[3.4, 4.9, 6, "#beacff"], [0.6, 1.4, 4, "rgba(190,172,255,.5)"]] as readonly (readonly [number, number, number, string])[] },
      /** they fly together at the end */ swirl: 1.7, bulge: 60, swell: 0.5 },
    lights: { n: 24, r: 0.428, k: 0.4, a: 0.7, off: 0, waveHz: 6, step: 0.5, hotK: 0.75 },
    head: { k: 0.34, beat: 0.18, hz: 23, glow: 1.7, every: 0.045 }, beat: { k: 0.12, s: 0.24 },
    /** the time is over: it stands still, the shutter slams, the dial sinks and springs, the stones go to the sum, the quarters fly apart */
    end: { hold: 0.08, shutS: 0.07, drop: 26, hz: 26, damp: 9, outS: 0.14, stonesS: 0.2, wait: 0.034, apartS: 0.3, /** the slam */ flash: 0.9, hoop: 2.4, streaks: 14, shake: 14 },
    /** the dark round under the number */ plate: { k: 3.5, a: 0.62, tint: 0x1c0a02 }, count: { k: 0.86, /** the old one is gone before the new one comes */ outS: 0.05, inS: 0.2, over: 1.9, wide: 1.25, y: 88, rest: 0.88, fadeS: 0.7, tint: 0xf4dcae, hot: 0xffffff },
  },
  fuse: { arts: ["rl_glow", "rl_fm_streak"], vMin: 120, vMax: 620, sizeMin: 34, sizeMax: 110, lifeMin: 0.18, lifeMax: 0.42, fade: 5, g: 700, drag: 1.5, align: true },
  /** the last second: everything runs quicker, the heart beats */
  hot: { at: 2, /** they come nearer: so much bigger */ near: 0.12, pace: 1.38, beats: [2, 2.34, 2.6, 2.8], blow: { punch: 0.55, lamps: 0.6 } },
  camera: { run: 0.035, hot: 0.03, punch: 0.035, damp: 6, ease: 7 },

  /** the way in: light is drawn into the emerald, the plate slams, flies to the arch, the emerald bursts */
  start: { charge: { n: 5, r: 620, near: 0.5, life: 0.34, size: 150, sizeMax: 290, fade: 6 }, gem: { glow: 5.4, star: 1.15, tint: 0x9e6d2b, turn: 3 }, turn: 9, shiver: 5, shiverHz: 60, flash: 1.1, streaks: 42, screws: 12, shake: 16, spread: 1.25 },
  /** the words that are thrown on the stage (big/title.ts), where from the field's middle; the rule under the first ones, in the small gold letters */
  title: {
    intro: [
      { art: "rl_ct_w0", halo: "rl_ct_h0", y: -116, at: 0, k: 1, grow: [1, 1], cuts: [0.2621, 0.5175, 0.7538] },
      { art: "rl_ct_w1", halo: "rl_ct_h1", y: 100, at: 0.17, k: 1, grow: [1, 1], cuts: [0.1323, 0.2175, 0.3177, 0.4097, 0.4949, 0.5826, 0.6675, 0.7623, 0.8575, 0.9564] },
    ] as readonly LetterWord[],
    none: [
      { ...bare, art: "rl_ct_w2", halo: "rl_ct_h2", y: -104, at: 0, k: 0.6, from: 1.04, lean: 0.05, high: 90 },
      { ...bare, art: "rl_ct_w3", halo: "rl_ct_h3", y: 86, at: 0.2, k: 0.7, from: 1.15, lean: -0.05, high: 70 },
    ] as Words,
    chance: [{ art: "rl_ct_w4", halo: "rl_ct_h4", y: 0, at: 0, k: 0.94, grow: [1, 1], low: true, cuts: [0.1219, 0.2229, 0.3107, 0.4339, 0.5218, 0.653, 0.7402, 0.8217, 0.9134] }] as readonly LetterWord[],
    all: [{ art: "rl_ct_w5", halo: "rl_ct_h5", y: 0, at: 0, k: 1, grow: [1, 1], low: true, cuts: [0.0778, 0.1598, 0.2572, 0.3624, 0.4396, 0.5232, 0.6042, 0.7034, 0.7926, 0.8702, 0.9628] }] as readonly LetterWord[],
    /** when the first ones are thrown, when they are blown away; the slam of both: its light, how hard it is; a letter's own blow */
    at: 0.14, y: 0.5, flash: 0.8, hoop: 3.6, streaks: 34, shake: 20, /** its light is behind the letters */ behind: 1.7, letter: { flash: 0.34, streaks: 3, shake: 4 }, /** the dial's quarters fly in behind them */ leaveAt: 1.18, ringAt: 1.2,
    /** the emerald's light flies up to the dial */ beam: 0.2,
  },
  /** the words letter by letter (gears/letters.ts), units, s, rad */
  letters: {
    /** a letter's flight, how much later the next one is thrown, over which share of the way it comes out of the light */
    s: 0.17, lag: 0.03, seen: 0.12, /** from where: aside, over or under, how near the player, how it is turned; how far its way is bent */ from: { x: 360, y: 440, k: 2.1, turn: 1.7, bow: 110 },
    /** what a blow does: it is pressed and leans, lights up; those round it are thrown up and aside */
    hit: { k: 5.5, turn: 3, v: 420, push: 2.2, far: 420, lit: 0.85, out: 9 }, spring: { k: 620, damp: 13, /** how much a bigger letter moves out from the middle */ out: 0.4 },
    /** all are in: so long after the last one, how hard they leap, how bright the light behind them is then */ slam: { wait: 0.05, k: 5.5, light: 0.6 },
    /** the jump that runs through them: how long after the slam, how often, how much later the next one, how high, how much bigger, how bright (s after a blow) */ wave: { first: 0.12, every: 0.72, lag: 0.03, v: 620, k: 3.2, lit: 0.05 },
    /** they go: pressed together, then flung out past the player; they are gone before they are big */ blow: { press: 0.05, squeeze: 0.12, s: 0.27, lag: 0, wide: 500, x: 1300, y: 1000, k: 1.7, turn: 1.8, melt: 0.35 },
  },
  /** a caught one: it swells white, bursts, its light flies to the counter */
  take: {
    /** a finger that finds nothing: a small spark, two screws off the glass, the gears near by open a little and close */ miss: { streaks: 4, flash: 0.36, hoop: 0.9, whirl: 0.5, screws: 2, shove: 0.16, jolt: 1 }, flash: [0.62, 0.95] as Pair, hoop: [1.6, 3] as Pair, streaks: [14, 26] as Pair, /** how hard it throws the others aside */ shove: [0.5, 0.9] as Pair, lamps: [0.35, 1] as Pair,
    /** it goes up along the near edge and turns in at the top: past the number, not over it; the farther the longer */
    comet: { /** the score is out first */ wait: 0.07, s: [0.24, 0.36] as Pair, far: 1700, edge: 40, bow: 0.2, pow: 1.45, head: 0.42, headEnd: 0.24, long: 1.25, wide: 2.6, spark: 0.022 },
    /** it comes apart: pressed and ablaze, then all its pieces fly, units of the wheel */
    apart: { at: 0.034, press: 0.2, glow: 0.06, s: 0.26, fade: 0.16, /** all of them away from the dial, and down */ away: 200, g: 3000, /** the blow's light is out sooner: the pieces are to be seen */ quick: 5, /** they grow smaller as they fly */ small: 1.7, rim: 520, band: 620, screw: 1300, crown: 800, turn: 2.2, dim: 0xd0a870 },
    /** its stone flies to its place in the dial: when, how long, how it swells on the way, how far aside; the spark as it is set */
    stone: { at: 0.05, s: 0.23, pow: 1.8, swell: 0.35, spin: 7, flash: 0.42, streaks: 6, /** the ruby light it draws behind it: how long at which speed, how wide, how bright */ wake: { tint: 0xff4a6e, k: 1.15, full: 4200, wide: 3.4, a: 0.95 } },
    land: { flash: 0.42, streaks: 6, k: 0.7 },
    /** from the third on a hoop runs out of the dial, each time wider; from the fifth on the theatre feels it, each time harder */ grow: { from: 3, hoop: 2, more: 0.45, quakeFrom: 5, quake: 10, step: 2.5, /** in the last moment as if so many more were caught */ late: 3 },
  },
  /** «+5 %» that leaps up from it: the later the bigger */
  score: { gap: -34, plus: 0.8, pct: 0.78, /** two digits fit between the number of the dial and the field's edge */ k: [0.75, 0.95] as Pair, from: 0.3, inS: 0.16, over: 2.6, /** it stands under where the gear was: the light of the catch flies up from there, its burst is not over the digits; no room for it there: over it */ up: -205, low: 60, aside: 110, /** never over the number of the dial: at least so far from its middle; one too wide for that goes over or under the number (half of its room across and down) */ clear: 325, count: [205, 300] as Pair, rise: 90, s: 0.5, fade: 0.16, last: 0.1, edge: 170, /** the air between it and the field's edge; how much wider it is as it leaps out */ air: 24, wide: 1.14, tilt: 0.07, roof: 130,
    /** one that stands where a new one leaps up is pushed over it (how near they may come, how fast it goes) or, under the roof, goes out */
    w: 360, h: 206, push: 16, most: 1, /** one caught so soon after another is added to its number */ join: 0.42, joined: 0.04 },
  comet: { arts: ["rl_glow"], vMin: 0, vMax: 90, sizeMin: 60, sizeMax: 130, lifeMin: 0.16, lifeMax: 0.3, fade: 4, g: 0, drag: 0 },
  streak: { arts: ["rl_fm_streak"], vMin: 700, vMax: 2300, sizeMin: 120, sizeMax: 330, lifeMin: 0.2, lifeMax: 0.46, fade: 5.5, g: 0, drag: 3, align: true },
  small: { arts: ["rl_gear_g", "rl_star", "rl_gear_c"], v: 520, vMax: 1500, g: 2600, drag: 0.6, spin: 14, size: 40, sizeMax: 84, life: 0.95, fade: 4 },
  /** the screws that spring off */
  screw: { fan: 2.2, v: 700, vMax: 1700, g: 3400, drag: 0.4, spin: 22, size: 18, sizeMax: 32, life: 0.55, fade: 4 },
  /** a blow: the burst, the hoop, the soft light under them */
  blow: { n: 10, s: 0.5, turn: 0.7, from: 0.35, hoopS: 0.46, hoopFrom: 0.3, hoopA: 0.95, glow: 4.6, glowA: 0.85 },

  /** the end. Caught: the gears come back and mesh over the sum, each strikes more into it, rays behind it, the words under it; then all of it dives into the emerald */
  last: {
    /** what the end needs over the middle of the highest gear (the gear itself; its crown) and under the middle of its words (of the line under them): in a field too short for it, it is moved and made smaller */ room: { gear: 175, crown: 292, words: 75, line: 40 },
    at: 0.12, most: 8, stay: 1.5, allStay: 2.9, awayS: 0.62, y: 0.5,
    /** the caught gears over the sum (gears/train.ts), units from its middle: a diadem, the biggest in the middle: how wide that one is at the most, how much smaller each next one is,
     *  the room of them all, the round of the arch, where the lowest tooth is; the teeth, how near two middles are (a share of the width); they come from the ends to the middle, one in `s`, the next so much later: quicker and quicker, the last one is waited for */
    train: { d: 330, grade: 0.14, room: 1100, r: 780, /** it is measured so many times till it fits */ tries: 6, foot: -172, teeth: 14, mesh: 0.925, s: 0.26, lag: [0.13, 0.065] as Pair, wait: 0.12, counter: 270, from: 0.2, near: 0.9, sag: 190, wide: 1.4, turns: 7,
      /** a bite: how it springs, the kick it gives the train, how soon that is over, its light */ over: 0.2, hz: 24, damp: 9, spin: 0.55, kick: 5.5, calm: 5, hotOut: 5, flash: 0.75, hoop: 1.1, streaks: 5, blow: [0.35, 0.7] as Pair,
      /** the way into the emerald: they run faster, the last so much later, aside */ rush: 60, late: 0.5, bow: 150, end: 0.12, /** the leap to the whole: they race; the crown sits down on them: how deep, from the middle outwards, s */ race: 26, dip: 26, dipLag: 0.045, dipS: 0.3, /** the wave runs through them so often, one after so long */ dips: 2, dipEvery: 0.52, shade: { tint: 0x3c1602, a: 0.55, x: 8, y: 20 } },
    /** the soft brown behind the numbers: warm, else the yellow under it turns green */ shade: { tint: 0x3a1802, a: 0.66, kx: 9.4, ky: 3.3 },
    digits: { k: 1.46, /** the widest it stands, and with a blow in it */ room: 1000, most: 1100, /** its numbers leap one after another: how high, how much bigger, how long, how much later the next; how often, how much of it is left then */ leap: { y: 74, k: 0.16, s: 0.3, lag: 0.055, every: 0.78, again: 0.6 }, squash: 0.085, squashHz: 25, squashDamp: 9, gap: 24, plus: 160, pct: 245, land: 0.3, landS: 0.34, lit: 0.5, breath: 0.02, hz: 5 },
    /** all eight: «+40 %» stands, trembles hotter and hotter while the light draws in and the gears race, runs up and leaps to «100 %», here and on the arch at once */
    leap: { at: 0.8, from: 0.22, shiver: 9, hz: 70, swell: 0.07, hot: 0.4, draw: 0.45, /** what it runs through, how long each stands */ run: [55, 70, 85], runS: 0.085 },
    /** the words under the sum and the line under them */
    words: { y: 282, /** a beat after the last blow: the number is read first */ at: 0.28, /** all eight: after the leap */ allAt: 1.14, /** once the last letter has landed */ allLine: 1.62, line: 422, lineK: 0.56, w: 980, s: 0.3, from: 0.3, over: 1.6 },
    /** the light is behind the gears, over the numbers */ sky: -215, tint: 0xffdfa8, rays: { k: 2.5, a: 0.56, turn: 0.28, inS: 0.07, /** once the words stand: so much of it, that late after them */ calm: 0.7, calmAt: 0.6 }, glow: { k: 11, a: 0.42 }, burst: { k: 1.9, a: 0.4, /** with a blow */ hot: 0.55, turn: 0.4, /** without it its heart goes green-yellow */ tint: 0xffc48c },
    /** a blow on it: all its light bursts out from behind it, so much bigger, and settles (a s); before it only the hoop. The sum stays clean: sparks fly from its two ends, small gears from under them, so hard that they stay under it; the great hoop is for all eight */
    blow: { pop: 0.7, out: 9, hoop: 4, side: 500, low: 190, v: 0.6 },
    /** all eight: the light behind the whole is ruby, how soon, a s */ grand: { tint: 0xff7aa4, glow: 0xff3e6c, /** as it strikes, then */ a: [0.95, 0.5] as Pair, rays: [0.95, 0.62] as Pair, rate: 40, /** so long it burns, how soon it is calm, a s */ s: 0.6, calm: 3.5, /** how hot the cloth is then */ cloth: [1, 0.62] as Pair, /** a second hoop so long after the first */ echo: 0.09, echoHoop: 5.4 },
    /** small gears and stars shoot up from both sides of the console as it strikes and once more as the crown sits: from where (x, over the emerald), how many, how fast, how they lean inwards and scatter */
    fount: { x: 60, up: 190, n: 14, v: 1500, vMax: 2750, g: 2500, drag: 0.35, lean: 0.12, spread: 0.13, thin: { n: 7, spread: 0.035 }, life: 1.7, fade: 4, size: 44, sizeMax: 96 },
    crown: { /** it comes up from behind the gears and sits down on them: so far over the middle of the highest */ y: -170, k: 1, small: 0.5, at: 0.94, s: 0.34, over: 2.6, ring: 0.09, ringHz: 26, ringDamp: 8 },
    twinkle: { every: 0.2, w: 520, h: 230, size: 60, sizeMax: 130, life: 0.45, fade: 4, turn: 2.4 },
    streaks: 28, /** a chance is no win: small gears and stars, never coins */ bits: 16, rain: 1, /** they fall at the sides, so wide */ side: 0.15, /** shares of `awayS`: first the words go out where they stand, then the sum dives, its gears run after it, the curtain opens */ dive: { words: 0.24, small: 0.85, from: 0.12, to: 0.78, gears: 0.3, curtain: 0.5, /** nobody caught any: not before the last shard is out */ none: 0.72, back: 0.1, spin: 0.5, end: 0.06 }, gem: { flash: 1.1, streaks: 16, turn: 6 },
  },
  /** a chance waits for the next spin (gears/vow.ts): gold breathes round the emerald, a hoop runs out of it in the first share of each breath */
  vow: { tint: 0xffb43c, every: 1.6, inRate: 3, outRate: 12, glow: { k: 5.2, a: [0.18, 0.42] as Pair }, hoop: { k: [1.5, 2.5] as Pair, a: 0.75, of: 0.7 } },
  /** the glove: where its finger tip is in the picture; a poke lasts `every` s and its shares: it hangs, drops, presses, lifts off */
  hand: { k: 1, ax: 0.012, ay: 0.985, every: 0.7, from: 0.26, hit: 0.44, deep: 0.5, lift: 0.6, free: 0.74, dx: 118, dy: -132, sink: 12, swing: 0.1, bend: 0.08, near: 0.14, squash: 0.06, over: 1.5, /** it flies in from so far aside and over it, turned, and out again the same way; solid from `solid` of its way on */ inS: 0.13, outS: 0.09, fly: { x: 300, y: -200, turn: 0.55, solid: 0.35 },
    shadow: { color: 0x1c0a02, dx: 52, dy: 70, least: 0.14, a: 0.55, far: 0.25 },
    /** «Лови шестерёнки»: nobody has caught any so long after the burst: it shows how; how quickly it follows its gear */
    late: 0.95, again: 0.75, /** not so late in the game; only at a gear so far over or under the dial's middle: the number stays in sight */ until: 2, clear: 230, small: 0.72, follow: 22, turn: 0.52 },
  /** nobody caught any: they fly past the player, the words are thrown after them, hang and lean back into the dark */
  sigh: { at: 0.5, stay: 0.98, outS: 0.42, y: 0.47, streaks: 8, shake: 7, drop: 16, small: 0.86, sink: 40,
    /** a last gear rolls along the top of the words, tips off their end and falls: when, how long it rolls, from where to where, how high over their middle, how the words are bent */ roll: { at: 0.62, s: 0.56, from: -120, to: 1090, y: -168, arch: 46, k: 0.8, hop: 24, hops: 3, v: 900, up: 520, g: 5200 } },
} as const, home.gears);

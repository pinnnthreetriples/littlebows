// The solemn way a won gift comes out in «Барабаны» (games/reels/gala/): the hall goes dark, the lights of the theatre look for the gift and find it, a blow, rays behind it, paper out of
// both corners, its name letter by letter. Each gift has an act of its own in that light: the tries a great watch that strikes twelve, a video the crystal ball it is born from, five and ten
// of them come out of the ball one after another. Units of the stage 1170 wide, times in s, turns in rad.
import type { ArtName } from "../art";
type Pair = readonly [number, number];

/** what stands in the light: the colour of the hall, of its rays, of its rings */
export type Gift = "stars" | "tries" | "videos" | "coupon";
export interface Hue { readonly glow: number; readonly rays: Pair; readonly beams: Pair; readonly hoop: number; readonly paper: readonly number[] }

export const galaLook = {
  hues: {
    stars: { glow: 0xff9a2a, rays: [0xffd070, 0xff8a3a], beams: [0xffd070, 0xffa030], hoop: 0xffd890, paper: [0xffcf4a, 0xffffff, 0xff8a2a, 0xffe49a, 0xff3e5c] },
    tries: { glow: 0x2a6cff, rays: [0x8fd0ff, 0xffc860], beams: [0x7ac4ff, 0xffc860], hoop: 0xa8dcff, paper: [0x35c8ff, 0xffcf4a, 0xffffff, 0x4a7cff, 0x9af0ff] },
    videos: { glow: 0x9a3cff, rays: [0xe08cff, 0xffb04a], beams: [0xe080ff, 0xffb850], hoop: 0xffd0ff, paper: [0xc85cff, 0xffcf4a, 0xffffff, 0xff5cc0, 0x7a5cff] },
    coupon: { glow: 0xff3e7a, rays: [0xffd070, 0xff6a8a], beams: [0xff9a90, 0xffc860], hoop: 0xffd6a4, paper: [0xffcf4a, 0xff3e5c, 0x7a5cff, 0xffffff, 0x4a7cff] },
  } satisfies Record<Gift, Hue>,
  /** under so little of it nothing is drawn */
  few: 0.012,
  /** a tap: all that comes is so many times quicker */
  hurry: 2.6,
  /** the dark: how deep it is at first, once the gift is on its way; how quickly it changes, a s; so far it goes behind the arch and the console; how it goes */
  dusk: { tint: 0x060324, first: 0.4, deep: 0.84, rate: 7, over: 130, outS: 0.32 },
  /** the light behind the gift: before the blow and after it; how it breathes; how much of the hall's strength a small gift has */
  glow: { k: [6.5, 11] as Pair, a: [0.35, 0.62] as Pair, breath: 0.08, hz: 4.2, s: 0.3 },
  /** two wheels of rays that turn against each other, they open with the blow */
  rays: { k: [2.1, 1.45] as Pair, a: [0.5, 0.42] as Pair, turn: [0.24, -0.36] as Pair, before: 0.12, s: 0.5, over: 1.5, from: 0.3, kick: 5, kickS: 0.7 },
  /** The lights of the hall: where each hangs (from the stage's middle, `up`: over the field, else on the console's edge), how far it swings as it looks for the gift, how fast, in what time; when they find it and in how many s;
   *  how wide the light is at the gift, how much longer than the way there; how they sway once they have it, how they sweep after the blow */
  beams: {
    at: [{ x: -500, up: true, swing: 0.55, hz: 3.1, late: 0 }, { x: 500, up: true, swing: 0.55, hz: 2.7, late: 1.9 }, { x: -430, up: false, swing: 0.4, hz: 2.3, late: 0.8 }, { x: 430, up: false, swing: 0.4, hz: 3.4, late: 2.6 }],
    over: 70, inS: 0.16, findS: 0.42, wide: 520, past: 1.5, a: 0.8, lit: 0.62, sway: 0.045, swayHz: 1.7, kick: 0.5, kickS: 0.9,
  },
  /** the blow: a flash, a burst, rings one after another, lights that fly */
  bang: {
    flash: { from: 4, k: 17, a: 0.8, s: 0.28 }, star: { from: 0.8, to: 4.4, a: 0.9, s: 0.55, turn: 0.5 }, hoops: { n: 3, lag: 0.09, from: 0.8, to: [6.6, 5, 3.6] as readonly number[], a: 0.9, s: 0.6 },
    streaks: 26, quake: 18, lamps: 1,
  },
  /** paper and gold shot out of both lower corners in volleys; `lean`: how far from straight up, towards the middle; gold dust that rains from the arch for so long after it */
  paper: {
    n: 34, volleys: [0, 0.16, 0.42] as readonly number[], x: 575, down: 40, lean: 0.3, spread: 0.24, v: 1700, vMax: 3500, /** so far it goes in a field this tall, a lower one gets less */ tall: 1800, g: 1500, drag: 1.05, size: 44, sizeMax: 92, life: 2.8, fade: 2.6, sway: 90, flip: 4, flipMax: 12,
    /** every so-many-th is a ribbon, a star */ ribbon: 4, star: 5, ribbons: ["c0", "c1", "c3", "c2"] as readonly ArtName[], ribbonK: 1.7,
  },
  rain: { s: 1.5, every: 0.045, size: 28, sizeMax: 66, v: 260, vMax: 520, g: 160, life: 2.1, fade: 1.8, sway: 60, over: 60 },
  /** a small win: a ring and a burst behind its number, no dark */
  wink: { rays: { k: 0.95, a: 0.6 }, hoop: { from: 0.5, to: 3.2, a: 0.8 }, star: { from: 0.3, to: 1.7, a: 0.7 }, s: 0.7, /** the smallest sums */ power: 0.7 },

  /** The name of the gift: each letter falls from before the eye, one after another, strikes its place (`s`) and shakes; then a wave of light and a leap run through them again and again; they go up one after another */
  title: {
    most: 14, k: 1.35, room: 1040, lag: 0.05, s: 0.15, from: 3.1, pow: 2.6, lean: 0.5, ring: { k: 0.22, damp: 11, w: 30 }, hot: { a: 0.95, s: 0.34, tint: 0xfff0c8 },
    wave: { first: 0.45, every: 1.25, lag: 0.05, s: 0.34, y: 34, k: 0.1, a: 0.5 }, breath: 0.012, hz: 3.6, out: { lag: 0.018, s: 0.18, y: 150 }, quake: 5, last: 13, streaks: 14,
    /** the soft night they stand on */ night: { tint: 0x0a0330, a: 0.62, wide: 1.25, tall: 3.1 },
  },

  /** The great watch of won tries. Where its middle is under the field's; how big; how it comes: from how small, in how many s, a spring; it is so far wound when its hands snap to the twelve; how it is pressed by its own blow; its
   *  numerals flare one after another round the dial; while the sum stands before it it steps back; how it goes */
  watch: {
    /** one try and more: how strong the hall is; the tickets circle it so much longer; how long its blow has to itself */ power: [0.75, 1] as Pair, wheel: 1.35, after: [0.3, 0.42] as Pair,
    y: 100, k: 0.98, tall: 1240, least: 0.62, from: 0.1, rise: 420, s: 0.42, over: 1.7, turn: -0.5, snap: 0.84, heat: [0.25, 1] as Pair, spring: { v: 5.2, stiff: 900, damp: 13 }, sum: 70,
    flare: { lag: 0.02, s: 0.42, k: 1.9, a: 1 }, back: { tint: 0x6a62b8, k: 1.12, rate: 9, at: 0.1 }, rim: 0.6, storm: 6, stormS: 0.9, gleam: 0.7, outS: 0.24, end: 0.55,
    /** what flies out of it as it strikes */ gears: { n: 14, arts: ["rl_wa_gear1", "rl_wa_gear2", "rl_wa_star", "rl_wa_cog"] as readonly ArtName[], vMin: 700, vMax: 1900, sizeMin: 46, sizeMax: 104, lifeMin: 0.8, lifeMax: 1.3, fade: 3, g: 2300, drag: 0.5, aMin: -2.7, aMax: -0.44 },
  },

  /** The crystal ball a video is born from. The clappers of the line leap, whirl into it one after another; with each it is bigger, turns faster and shines more; it holds its breath, cracks with light and bursts */
  orb: {
    y: -10, k: 0.8, tall: 1180, least: 0.62, rimK: 0.985, most: 8, /** out of nothing */ born: { at: 0.05, s: 0.4, k: 0.5, over: 2.2 },
    fly: { at: 0.22, lag: [0.15, 0.075] as Pair, s: 0.44, pow: 2.1, turn: 2.4, spin: 5.5, k: 0.92, end: 0.18, pop: 0.3, popS: 0.24, tail: { step: 40, size: 260, v: 180, life: 0.26, fade: 4.4, a: 0.8 } },
    /** a clapper is in it */ got: { s: 0.24, over: 3.4, streaks: 9, quake: 6, lamps: 0.4, flash: 0.75, flashS: 0.3 },
    /** its sky: rounds a s as it is born and before it bursts; the second one, lighter, against it */ sky: { spin: [0.12, 1.5] as Pair, echo: 0.55, echoK: 0.8, echoSpin: -0.7 }, rim: [0.05, 0.85] as Pair,
    /** it is full: it trembles, light is drawn into it, the lamps go out */ hush: { s: 0.62, shake: 11, hz: [83, 109] as Pair, swell: 0.1, draw: 0.13, pull: { every: 0.018, r: 620, life: 0.32, size: 190, fade: 6 }, crack: { k: [0.5, 1.7] as Pair, a: 1, turn: 1.6 }, core: { k: [1, 5.2] as Pair, a: 1 } },
    shards: { n: 22, arts: ["rl_wa_shard", "rl_wa_half", "rl_cd_star", "rl_star"] as readonly ArtName[], vMin: 900, vMax: 2700, sizeMin: 40, sizeMax: 110, lifeMin: 0.6, lifeMax: 1.1, fade: 3.4, g: 2200, drag: 0.8 },
    /** one video: how much paper flies as it bursts; the dark stays so long after it, till the curtain comes; how far the lights go out in its breath */ paper: 0.7, shut: 1.75, dim: 0.75,
    /** it throws the videos out one after another: it is pressed by each, and smaller */ throw: { give: 0.16, s: 0.16, end: 0.55 },
  },

  /** Five videos, ten: out of the ball one after another, each turning over on its way to its place in the rows (how many in each, how big, how far from one another); their places are under the title. The last one bursts the ball; all of
   *  them slam, the name strikes, the crown falls on it. They stand, a leap runs through them; then they fly to the counter one after another */
  cards: {
    most: 10, rows: { 5: { of: [3, 2], k: 0.68, dx: 352, dy: 365 }, 10: { of: [3, 4, 3], k: 0.54, dx: 280, dy: 300 } } as Readonly<Record<number, { readonly of: readonly number[]; readonly k: number; readonly dx: number; readonly dy: number }>>,
    down: 165, tall: 1740, least: 0.55, /** the quick mode: so much quicker */ quick: 1.6, lag: [0.17, 0.1] as Pair, s: 0.46, over: 1.5, from: 0.12, turns: 1, arc: 170, lean: 0.07, shine: { k: 1.5, a: 0.75, s: 0.3 }, land: { k: 0.16, s: 0.26, streaks: 5, quake: 4 },
    slam: { at: 0.12, k: 0.24, s: 0.36 }, title: { up: 420, at: 0.05 }, crown: { at: 0.5, k: 1.2, up: 0.36 }, second: 0.75, float: 7, hz: 2.6, rock: 0.022,
    wave: { first: 0.9, every: 1.5, lag: 0.06, s: 0.32, y: 40, k: 0.09 }, stand: 2.3, seen: 0.7,
    home: { lag: [0.07, 0.045] as Pair, s: 0.42, back: 40, crouch: 0.24, pow: 2, end: 0.16, arc: 150, tail: { long: 2.4, wide: 3, a: 0.8 } }, /** edge on it is not drawn thinner */ thin: 0.06, dark: 0x6a4ab8,
  },

  /** the coupon's own room over it for the name: so tall for all of it, no smaller than this part of it; how strong the hall is */
  coupon: { room: 190, least: 0.5, k: 0.92, power: 1, second: 0.9, /** how much darker than its own night; how hard the seal strikes the hall */ dark: 0.5, bang: 0.6, /** so far under the middle of that room; the quick mode's share of the paper, and the second volley's */ down: 6, quick: 0.5 },
  /** stars: from so many on the hall opens for them, the paper flies, the rockets go up; how strong it is for the least and the greatest of them; how deep its dark is: the winners are seen */
  stars: { from: 50, paper: 50, rockets: 250, power: [0.5, 1] as Pair, dark: 0.45, second: 0.45, /** how hard its blow is, the paper of the least of them */ bang: 0.6, shoot: 0.6 },
  rockets: { n: 5, lag: 0.17, x: [170, 480] as Pair, y: [150, 520] as Pair, n0: 18, v: 1250, g: 520, drag: 2.4, size: [120, 250] as Pair, life: 0.85, fade: 2.6, flash: 560, tints: [0xffcf5a, 0xff6a9a, 0x7ad0ff, 0xd08cff, 0xfff0c0] },
} as const;

export const galaSize = { rl_go_sky: [540, 540], rl_go_glass: [540, 540] } as const;

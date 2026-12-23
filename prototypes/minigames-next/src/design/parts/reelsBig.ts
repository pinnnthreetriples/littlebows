// The big win of «Барабаны» (games/reels/big/): the reels are drawn into a point of light, it bursts, a title is thrown in from the player's
// side, the sum runs up on a gold plate while coins rain; each step of the sum breaks the title and throws in a bigger one. Units of the
// stage 1170 wide, the middle of the reels' field is 0, 0; times in s, turns in rad.
import type { ArtName } from "../art";
type Stops = readonly (readonly [number, string])[];
type Spots = readonly (readonly [number, number])[];

/** the lamps of the plate, on its drawing 1017 wide with the plate's middle at 508, 280 */
const lampsX = [160, 247, 334, 421, 508, 595, 682, 769, 856] as const;
const lampsAt: Spots = [...lampsX.map((x) => [x, 130]), [965, 237], [965, 322], ...[...lampsX].reverse().map((x) => [x, 428]), [53, 322], [53, 237]].map(([x, y]) => [(x - 508) * 1.042, (y - 280) * 1.042] as const);

export const bigLook = {
  /** the sums at which the next title comes */
  tiers: [0, 500, 1000],
  titles: ["rl_bw_t0", "rl_bw_t1", "rl_bw_t2"] as const satisfies readonly ArtName[],
  /** the field it was laid out for: in a taller one it stands lower by this share of the difference */
  fit: { tall: 1320, low: 0.16 },
  /** the show's course: the reels are drawn in; the title is thrown (it strikes `hit` later, the one before it breaks `part` after the throw); the count to a step, the breath on it; how long the whole sum stands; it gathers; the reels come back */
  course: { suck: 0.6, hit: 0.15, part: 0.07, wait: 0.3, count: 1.75, breath: 0.5, stand: 2.5, gather: 0.42, away: 0.5 },
  /** how the reels go into the point of light: how far (a share), the whirl, when each begins (by how far it is), how the lights are drawn in */
  suck: { far: 0.94, whirl: 1.1, late: 0.35, pow: 1.9, camera: 0.16, over: 1.4, from: 700, streaks: 5, size: 240, sizeMax: 520, life: 0.3, fade: 7, point: 9, star: 2.6, starTurn: 5, flicker: 60 },
  /** the dark velvet: how fast it comes, what it is in each step; how much wider than its half it is */
  velvet: { lag: 0.16, inS: 0.42, leastS: 0.14, tints: [0x46307c, 0x5a3078, 0x6c3454], w: 760, x: -80, swell: 0.012, hz: 1.3, over: 90 },
  shade: { stops: [[0, "rgba(16,2,40,0)"], [0.35, "rgba(16,2,40,.16)"], [0.7, "rgba(12,1,30,.72)"], [1, "rgba(7,0,18,.96)"]] as Stops, size: 128, wide: 1.25, tall: 1.2 },
  /** the light behind it all: rays that turn against each other, a burst at their heart, a glow that breathes; one number a step of the sum */
  light: {
    y: 40, rays: [
      { tint: 0xffa21e, k: 4.2, turn: 0.13, a: [0.62, 0.85, 1] }, { tint: 0x8a3cff, k: 4.7, turn: -0.09, a: [0.7, 0.52, 0.36] }, { tint: 0xffcf5a, k: 3.3, turn: -0.21, a: [0, 0.45, 0.85] },
    ],
    heart: { tint: 0xffb040, k: 3.8, a: [0.16, 0.24, 0.36], turn: 0.3 }, glow: { tint: 0xff8a1c, k: 15, a: [0.3, 0.42, 0.55], breath: 0.09, hz: 3.4 },
    /** how much a blow swells it, how quickly that is over; how quickly it comes to the next step's light */
    kick: 0.5, damp: 3.2, rate: 5,
  },
  /** bits of gold in the air */
  dust: { rate: [16, 26, 40], size: 26, sizeMax: 90, v: 60, up: 120, life: 1.8, fade: 1.4, a: 0.75, tints: [0xffc25a, 0xffe2a0, 0xe0a0ff], soft: 0.3 },
  /** the great cog wheel behind it, from the second step on */
  wheel: { k: 0.86, from: 0.3, tints: [0x7a5a80, 0xd0a080, 0xffffff], a: [0.85, 0.9, 1], turn: 0.22, y: -20, kick: 2.4, rate: 6 },
  /** the title: thrown in from the player's side; it rings after the blow; how it floats; the light that runs over it */
  title: {
    y: -266, k: 1, from: 3.6, lean: 0.16, pow: 2.2, ring: 0.13, ringHz: 21, ringDamp: 7, fadeS: 0.05, float: 7, floatHz: 1.9, sway: 0.007, swayHz: 1.35, breath: 0.012, breathHz: 3.1, step: [0.94, 0.97, 1.03],
    hot: 0.75, hotS: 0.4, ghosts: { n: 2, lag: 0.035, a: 0.4 },
    sheen: { every: 1.35, s: 0.75, w: 230, lean: 150, a: 0.6, soft: 0.42 },
    /** it breaks: pieces across and down, how they fly */
    shards: { nx: 9, ny: 3, s: 0.75, v: 1500, up: 420, g: 2600, turn: 9, near: 0.9, jitter: 0.3 },
  },
  /** the plate with the sum: it springs up under the title; a blow presses it down; its lamps */
  plate: {
    y: 118, ax: 0.4995, ay: 0.5166, k: 1, from: 0.25, s: 0.5, over: 2.1, lag: 0.05, dip: 26, dipHz: 17, dipDamp: 7, step: [0.94, 0.97, 1.01],
    lamps: { at: lampsAt, k: 0.5, halo: 1.35, haloA: 0.75, tint: 0xffd27a, hot: 0xfff0c0, hz: [7, 10, 15], step: 0.571, pow: 2, dim: 0.12, blink: 9 },
  },
  /** the numbers: 207x260 each; the star after them; a place that has changed hops; every hundred is a punch */
  digit: { step: 186, k: 1.12, most: 6, room: 900, star: 0.6, starW: 150, dy: 6, hop: 16, hopS: 0.16, punch: 0.13, punchS: 0.26, last: 0.24, lastS: 0.5, breath: 0.012, breathHz: 3.4, lit: 0.55, sheen: { every: 1.35, lag: 0.09, s: 0.42, a: 0.42 } },
  /** the crown of the last step: it falls on the title */
  crown: { y: -508, from: -760, at: 0.3, s: 0.32, k: 0.8, turn: -0.35, ring: 0.16, ringHz: 18, ringDamp: 6, sway: 0.03, hz: 2.2 },
  /** a blow: one number a step of the sum */
  blow: {
    flash: { a: [0.85, 0.95, 1], s: 0.42, tint: 0xff9218, k: 22 }, burst: { from: 2.4, to: [5, 6, 7.5], s: 0.55, turn: 0.5 }, hoop: { n: 2, from: 0.4, to: [6.5, 7.5, 9], s: 0.62, lag: 0.09, a: 0.9, tint: 0xffd488, flat: 1 },
    streaks: [26, 34, 46], coins: [22, 34, 52], shake: { y: [9, 11, 14], turn: 0.004, hz: 31, damp: 6.5 }, camera: { k: 0.07, damp: 5 }, creep: 0.045,
    /** as a step comes near: how much the light and the coins grow */
    heat: { light: 0.55, coins: 0.8 },
  },
  streak: { arts: ["rl_fm_streak"], vMin: 1500, vMax: 3600, sizeMin: 200, sizeMax: 520, lifeMin: 0.28, lifeMax: 0.6, fade: 5, g: 0, drag: 2.4, align: true },
  /** at a hundred: sparks from the plate's edge, coins that jump off it */
  hundred: { streaks: 6, coins: 3 },
  fire: { every: 0.27, n: 24, x: [200, 500], y: [-840, -380], tints: [0xffffff, 0xffd27a, 0xd9a2ff], v: 1250, vMin: 520, size: 110, sizeMax: 240, life: 0.75, fade: 2.4, g: 520, drag: 2.2, flash: 620, glints: 8, glint: 60 },
  twinkle: { every: 0.13, size: 40, sizeMax: 105, grow: 0.7, life: 0.5, fade: 4, turn: 2.6, w: 480, h: 90, plateW: 500, plateH: 200 },
  /** the coins: the pictures of a quarter turn, how many are in the air at most; thrown from the corners, falling from above, very near ones; coins a second in each step */
  coins: {
    faces: ["rl_bw_c0", "rl_bw_c1", "rl_bw_c2", "rl_bw_c3", "rl_bw_c4", "rl_bw_c5", "rl_bw_c6", "rl_bw_c7"] as const satisfies readonly ArtName[], near: ["rl_bw_n0", "rl_bw_n1"] as const satisfies readonly ArtName[],
    most: 150, unit: 100, starEvery: 6, starK: 0.42, tilt: 0.5, turn: 2.2, spin: 5, spinMax: 13, g: 2500, foot: 520, over: 420,
    /** the ones behind the plate are smaller and darker */
    back: { share: 0.42, k: 0.72, tint: 0xc9a07a },
    jet: { rate: [22, 36, 58], x: 640, y: 330, vx: 60, vxMax: 1050, /** those before the plate keep to the sides */ side: 420, vy: 1500, vyMax: 2550, size: 74, sizeMax: 150 },
    /** nearer to the middle than `clear` they fall behind the plate, so that the sum is read */
    clear: 430,
    rain: { rate: [16, 26, 42], vy: 420, vyMax: 950, vx: 60, size: 56, sizeMax: 160 },
    close: { rate: [0.7, 1.4, 2.4], size: 420, sizeMax: 780, vy: 2300, vyMax: 3300, x: 540, xMax: 700, a: 0.9 },
    burst: { r: 160, v: 900, vMax: 2500, spread: 1.5, size: 80, sizeMax: 190 },
  },
  /** it gathers into a point where the sum stood */
  gather: { turn: 0.5, back: 1.2, streaks: 26, flash: 0.55, coinPull: 9 },
  /** under this nothing is seen */
  few: 0.004,
} as const;

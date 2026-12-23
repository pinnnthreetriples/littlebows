// The big win of «Барабаны» (games/reels/big/): the reels are drawn into a point of light, it bursts, a title is thrown in from the player's
// side, the sum runs up on a gold plate while coins rain; each step of the sum breaks the title and throws in a bigger one. Units of the
// stage 1170 wide, the middle of the reels' field is 0, 0; times in s, turns in rad.
import type { ArtName } from "../art";
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";
type Stops = readonly (readonly [number, string])[];
type Spots = readonly (readonly [number, number])[];

/** an ornament beside or behind a word: where it is held (a share of its picture) and where that point stands, from the word's middle; `flip` -1: turned over; when it opens after the blow, how long
 *  that takes, how far it goes past its size; `turn`: how far it is folded away, 0 for a board that opens to both sides from `from` of its width; how it sways then */
export interface BigTrim { art: ArtName; flip: 1 | -1; ax: number; ay: number; x: number; y: number; at: number; s: number; over: number; turn: number; from: number; sway: number }
/** a word of a title: its picture, the light in its shape, where it stands, how many s after the first one it strikes and how hard, how long it flies and how big it sets off (under 1: it grows
 *  out of the point of light), how it leans as it comes, how many pieces it breaks into; `grow`: how much bigger than its drawing it stands, across and up; `high`: how far over its middle it
 *  all reaches; `wave`: from where a wave runs through its letters after the blow (-1 its left end, 0 its middle, 1 its right end) */
export interface BigWord { art: ArtName; halo: ArtName; x: number; y: number; at: number; k: number; hit: number; from: number; lean: number; cut: readonly [number, number]; grow: readonly [number, number]; high: number; wave: number; trims: readonly BigTrim[]; /** how much sooner its pieces are gone as it breaks */ haste?: number }
type Titles = readonly (readonly BigWord[])[];
const leaf = { art: "rl_bw_scroll", ax: 0.85, ay: 0.6, y: 24, at: 0.06, s: 0.42, over: 2.4, turn: 1.5, from: 0.2, sway: 0.035 } as const;
const titles: Titles = [
  // «ОТЛИЧНО!» grows out of the stone that opens
  [{ art: "rl_bw_t0", halo: "rl_bw_h0", x: 0, y: -272, at: 0, k: 0.9, hit: 0.24, from: 0.12, lean: 0, cut: [6, 2], grow: [1, 1], high: 96, wave: 0, trims: [] }],
  // «ВОТ ЭТО ДА!»: three blows, each throws those before it; the scrolls unfold after the last one
  [
    { art: "rl_bw_t1a", halo: "rl_bw_h1a", x: -262, y: -424, at: 0, k: 0.5, hit: 0.15, from: 2.2, lean: 0.24, cut: [4, 2], grow: [1, 1], high: 80, wave: 1, trims: [] },
    { art: "rl_bw_t1b", halo: "rl_bw_h1b", x: 262, y: -424, at: 0.26, k: 0.62, hit: 0.15, from: 2.2, lean: -0.24, cut: [4, 2], grow: [1, 1], high: 80, wave: -1, trims: [] },
    { art: "rl_bw_t1c", halo: "rl_bw_h1c", x: 0, y: -136, at: 0.62, k: 1, hit: 0.15, from: 1.65, lean: 0.08, cut: [6, 2], grow: [1.12, 1.12], high: 142, wave: 0, trims: [{ ...leaf, flip: 1, x: -322 }, { ...leaf, flip: -1, x: 322 }] },
  ],
  // «СУПЕРПРИЗ!»: the word alone, then its board opens behind it, then the frame, then the crown
  [{ art: "rl_bw_t2", halo: "rl_bw_h2", x: 0, y: -210, at: 0, k: 1.25, hit: 0.17, from: 2.1, lean: -0.08, cut: [6, 2], grow: [1, 1], high: 250, wave: 0, trims: [{ art: "rl_bw_board", flip: 1, ax: 0.5, ay: 0.6, x: 0, y: 0, at: 0.04, s: 0.36, over: 1.5, turn: 0, from: 0.3, sway: 0 }] }],
];

/** the lamps of the plate, on its drawing 1017 wide with the plate's middle at 508, 280 */
const lampsX = [160, 247, 334, 421, 508, 595, 682, 769, 856] as const;
const lampsAt: Spots = [...lampsX.map((x) => [x, 130]), [965, 237], [965, 322], ...[...lampsX].reverse().map((x) => [x, 428]), [53, 322], [53, 237]].map(([x, y]) => [(x - 508) * 1.042, (y - 280) * 1.042] as const);

export const bigLook = /* @__PURE__ */ skinned({
  /** the sums at which the next title comes */
  tiers: [0, 500, 1000],
  titles,
  /** the field it was laid out for: in a lower one it is smaller, in a taller one it stands lower by this share of the difference */
  fit: { tall: 1240, low: 0.1, /** in a field taller by `more` the title and the plate of each step stand so much farther from each other */ more: 480, title: [-52, -46, 0], plate: [46, 62, 0] },
  /** the show's course: the reels are drawn in; a word is thrown (the title before it breaks `part` after the throw); the count to the
   *  first step and on to the whole sum (`more` s for each ten times over the last step); the breath in which the second title's words strike; the hush before
   *  the last title (`quick`: after a tap); how long the whole sum stands, a number a step; it gathers; the reels come back */
  course: { suck: 0.6, part: 0.01, wait: 0.24, count: [1.35, 1.5], /** the way on from the first step to a sum just over it */ least: 0.7, more: 0.6, breath: 1.16, hush: 0.6, quick: 0.25, stand: [1.6, 1.7, 3], gather: 0.52, away: 0.5, /** after a tap it goes away so much quicker */ brisk: 1.8 },
  /** how the reels go into the point of light: how far (a share), the whirl, when each begins (by how far it is), how the lights are drawn in */
  suck: { far: 0.94, whirl: 1.1, late: 0.3, pow: 1.6, camera: 0.16, over: 1.4, from: 700, streaks: 5, size: 240, sizeMax: 520, life: 0.3, /** before the last title they go out short of the sum */ short: 0.5, fade: 7, point: 9, star: 2.6, starTurn: 5, flicker: 60 },
  /** the dark velvet: how fast it comes, what it is in each step; how much wider than its half it is */
  velvet: { lag: 0.34, inS: 0.26, outS: 0.3, leastS: 0.14, tints: [0xc49a6c, 0xcea06c, 0xe0ac70], w: 760, x: -80, /** on a page wider than this its trim is seen: it ends with the board */ wide: 1250, side: -175, swell: 0.012, hz: 1.3, over: 90 },
  shade: { stops: [[0, "rgba(38,16,3,0)"], [0.35, "rgba(38,16,3,.1)"], [0.7, "rgba(28,11,2,.6)"], [1, "rgba(16,6,1,.94)"]] as Stops, size: 128, wide: 1.25, tall: 1.2, /** past the phone's width it melts into the hall: what is taken off it, from side to side */ melt: [[0, "rgba(0,0,0,1)"], [0.1, "rgba(0,0,0,0)"], [0.9, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,1)"]] as Stops },
  /** the light behind it all: a warm dark, so that the gold on it is read; rays that turn against each other,
   *  a burst at their heart, a glow that breathes; one number a step of the sum */
  light: {
    y: -40, warm: { tint: 0x2a1203, k: [10.5, 12, 14.5], tall: 1.45, rate: 3, a: [0.5, 0.56, 0.62] }, rays: [
      { tint: 0xffce7a, k: 4.2, turn: 0.13, a: [0.42, 0.5, 0.56] }, { tint: 0xe8a040, k: 4.7, turn: -0.09, a: [0.12, 0.4, 0.46] }, { tint: 0xfff0cc, k: 3.5, turn: -0.21, a: [0, 0.14, 0.36] },
    ],
    heart: { tint: 0xffdc9c, k: 4, a: [0.16, 0.24, 0.3], turn: 0.3 }, glow: { tint: 0xe09a3c, k: 15, a: [0.34, 0.4, 0.44], breath: 0.09, hz: 3.4 },
    /** how much a blow swells it, how quickly that is over; how quickly it comes to the next step's light */
    kick: 0.42, damp: 3.2, rate: 5,
    /** what is left of it in the hush before the last title; how quickly it goes out and comes back */
    hush: { left: 0.16, rate: 11, back: 40, star: 1.5 },
  },
  /** the stone the first title comes out of: how big, how far it turns as it gathers light; how much it swells as it opens */
  gem: { k: 0.92, turn: 5.4, over: 1.6, open: 1.15 },
  /** bits of gold in the air */
  dust: { rate: [16, 26, 40], size: 26, sizeMax: 90, v: 60, up: 120, life: 1.8, fade: 1.4, a: 0.75, tints: [0xffc25a, 0xffe2a0, 0xfff4dc], soft: 0.3 },
  /** the great cog wheel behind it, the last step's alone */
  wheel: { k: [0.86, 0.95, 1.22], from: 0.3, tints: [0x6a4a2a, 0x7a5630, 0x9a7040], a: [0, 0, 0.85], turn: 0.22, y: -20, kick: 2.4, rate: 6 },
  /** a word: thrown in from the player's side; it rings after the blow; how it floats; the light that runs over it; the light in its own shape behind it */
  title: {
    k: 1, /** it comes out of the light, not in one frame */ inS: 0.05, pow: 2.2, ring: 0.12, ringHz: 21, ringDamp: 7, float: 6, floatHz: 1.9, sway: 0.006, swayHz: 1.35, breath: 0.018, breathHz: 3.6,
    hot: 0.3, hotS: 0.14, hotTint: 0xffe2a8, ghosts: { n: 2, lag: 0.026, a: 0.34 },
    /** the halo: a blow makes it bigger and brighter */
    /** (at rest a night in the word's own shape, so that its gold rim stands clear of the rays) */
    halo: { tint: 0x421802, hot: 0xffc466, a: 0.8, breath: 0.05, hz: 4.1, swell: 0.16, /** the gold of the blow goes out, then the night comes: how long each */ hotS: 0.26, nightS: 0.3 },
    /** a beat of the count throws it out a little; as the next step comes near it swells and trembles */
    thump: 0.06, near: 0.06, tremble: { from: 0.45, y: 4, turn: 0.006, hz: 63, hzY: 71 },
    sheen: { every: 1, s: 0.7, w: 170, lean: 130, a: 0.42, soft: 0.42, tint: 0xfff0d0 },
    /** the wave through its letters: how high, how long each letter's own move is, how much later it is at the far end; into how many strips the picture is cut */
    wave: { y: 26, s: 0.42, run: 0.46, strips: 26 },
    /** a neighbour's blow, the crown: it is thrown aside and swings back; a trim is gone so soon after its word has broken */
    nudge: { y: 30, turn: 0.035, hz: 15, damp: 6.5 }, fold: 0.12, trimThump: 0.05,
    /** it breaks: pieces across and down, how they fly */
    shards: { s: 0.5, v: 1700, up: 420, g: 2600, turn: 6, near: 0.9, jitter: 0.3 },
  },
  /** the plate with the sum: it springs up under the title; a blow presses it down; its lamps. A number a step; the last step has the grand frame in its place */
  plate: {
    y: [128, 200, 150], ax: 0.4995, ay: 0.5166, k: 1, from: 0.25, s: 0.5, over: 2.1, lag: 0.05, dip: 26, dipHz: 17, dipDamp: 7, step: [1.02, 1.04, 1], rate: 11, thump: 0.026,
    lamps: { at: lampsAt, k: 0.5, halo: 1.35, haloA: 0.75, tint: 0xffd27a, hot: 0xfff0c0, hz: [7, 10, 15], step: 0.571, pow: 2, dim: 0.12, blink: 9, /** the light that runs once round it as the whole sum stands: how long, its tail in lamps */ lap: 0.8, tail: 7 },
  },
  /** the grand frame: it opens out of the plate; the stones that glow in it; `wait`: how long after the title's blow */
  frame: {
    wait: 0.26, from: 0.55, s: 0.5, over: 2.2, hot: 0.6, hotTint: 0xffe2a8, hotS: 0.42, sheen: { every: 1.7, s: 0.95, w: 230, a: 0.25, /** the rows of the frame it runs over: its gold over and under the number, not the velvet behind it */ rows: [[0, 0.33], [0.73, 1]] },
    rubies: { at: [[0, 282], [-205, -170], [205, -170]], k: [1.9, 1, 1], tint: 0xffe2a8, a: 0.34, hz: 5.5, /** as the crown lands they light up one after another */ lag: 0.11, litS: 0.5, lit: 0.9 },
  },
  /** the numbers: 207x260 each; the star after them; a place that has changed hops; every hundred is a punch */
  digit: { gap: 20, k: 1.12, most: 6, /** how wide the number may stand, and with a blow in it: the plate's velvet is 908 wide */ room: [790, 790, 880], inner: [860, 860, 960], star: 0.5, starW: 160, dy: [6, 6, 34], fit: 14, hop: 16, hopS: 0.16, punch: 0.13, punchS: 0.26, last: 0.12, lastS: 0.5, /** the whole sum: its places lock one after another from the left; the star turns once */ lock: 0.13, lockS: 0.34, lockLag: 0.08, spinS: 0.7, hot: 0xffdf9a, breath: 0.012, breathHz: 3.4, lit: 0.28, white: 0.42, sheen: { every: 1.35, lag: 0.09, s: 0.42, a: 0.42 } },
  /** the crown of the last step: how far over the title's middle it stands; when it comes, how long it sinks to `hover` over its place, hangs there, falls */
  crown: { up: 224, from: -900, at: 0.72, sink: 0.34, hang: 0.14, hover: 150, drawn: 22, s: 0.13, turn: -0.4, ring: 0.16, ringHz: 18, ringDamp: 6, k: 1.3, power: 0.7, near: 1.35 },
  /** the count's own pulse: quicker and stronger as the next step comes near: a beat throws the light and the title out, coins jump up from the corners; it stands with a slow one */
  pulse: { soft: 26, hz: [1.5, 2, 2.1], fast: [5.2, 6.4, 2.1], damp: 7, light: [0.35, 1.15], coins: [2, 7], /** the ring of light that runs out from behind the plate */ ring: { n: 5, from: 1.2, to: [4.6, 6.6], s: 0.5, a: [0.4, 0.95], tint: 0xffd48a }, stand: 0.7, /** how hot a beat is when the whole sum stands; how much the last step pours at each */ after: [0.1, 0.25, 0.5], gush: 0.8 },
  /** a blow: one number a step of the sum. Its light is behind the title: the title is read from the first frame; over everything there is only a breath of it */
  blow: {
    flash: { a: [0.6, 0.56, 0.56], s: 0.45, tint: 0xf0b050, k: [20, 22, 27], over: 0.16, overS: 0.1 }, burst: { from: 2.6, to: [5.5, 6.5, 8.5], s: [0.6, 0.65, 0.95], turn: 0.5, a: 0.6, tint: 0xffe0a8 },
    hoop: { n: 2, from: 0.9, to: [6.5, 7.5, 9.5], s: 0.66, lag: 0.1, a: 0.8, tint: 0xffe0a0 },
    streaks: [26, 34, 56], coins: [16, 22, 56], close: [0, 3, 8], shake: { y: [8, 9, 14], turn: 0.004, hz: 31, damp: 6.5 }, camera: { k: [0.05, 0.06, 0.1], damp: [5, 5, 3.2] }, creep: 0.045,
    /** where its lights start: on this ring round the title */
    rim: { x: 470, y: 150, flat: 0.62, /** as far down as this they may fly (a sine): lower stands the sum */ down: 0.12 },
    /** the jolt as the sum lands by itself */
    land: 0.5,
    /** as a step comes near: how much the light and the coins grow */
    heat: { light: 0.7, coins: 0.8 },
    /** after the last title: a downpour that thins out in `s`; the rockets that go up at once, `lag` apart */
    gush: { k: 2.6, s: 1.3 }, salvo: { n: [0, 2, 0], lag: 0.11, crown: 5 },
  },
  streak: { arts: ["rl_fm_streak"], vMin: 1500, vMax: 3600, sizeMin: 200, sizeMax: 520, lifeMin: 0.28, lifeMax: 0.6, fade: 5, g: 0, drag: 2.4, align: true },
  /** at a whole hundred, or thousand of a sum over `big`: sparks from the plate's edge */
  hundred: { streaks: 6, big: 3000 },
  fire: { /** s between two rockets in each step, once it stands */ every: [0, 1.1, 0.75], n: 22, x: [400, 540], y: [-700, -580], tints: [0xffe2b8, 0xffc878, 0xfff6e4], v: 1250, vMin: 520, size: 110, sizeMax: 240, life: 0.75, fade: 2.4, g: 520, drag: 2.2, flash: 520, flashA: 0.6, flashTint: 0xffdc9c, glints: 8, glint: 60 },
  twinkle: { every: 0.13, size: 40, sizeMax: 105, grow: 0.7, life: 0.5, fade: 4, turn: 2.6, w: 480, h: 130, plateW: 520, plateH: 230 },
  /** the coins: the pictures of a half turn, at what angle (deg) and how wide each was painted, how many are in the air at most; thrown from the corners,
   *  falling from above; coins a second in each step */
  coins: {
    faces: ["rl_bw_c0", "rl_bw_c1", "rl_bw_c2", "rl_bw_c3", "rl_bw_c4", "rl_bw_c5", "rl_bw_c6", "rl_bw_c7"] as const satisfies readonly ArtName[],
    at: [0, 38, 62.5, 74, 90, 110.5, 127.5, 158], wide: [0.986, 0.867, 0.589, 0.414, 0.147, 0.486, 0.719, 0.978], thick: 0.147, stretch: [0.75, 1.3],
    most: 150, unit: 96.8, starEvery: 7, starK: 0.42, tilt: 0.5, turn: 2.2, /** how quickly they go out in the hush */ hush: 9, spin: 6, spinMax: 13, g: 2500, foot: 520, over: 420,
    /** the ones behind the plate are smaller and darker */
    back: { share: 0.42, k: 0.72, tint: 0xe8c088 },
    /** before the title and the sum nothing flies: a coin whose way would cross them goes behind. Half as wide as this; how far ahead its way is looked at, in how many steps */
    clear: { x: 500, ahead: 3, steps: 30 },
    jet: { rate: [12, 22, 40], x: 640, y: 330, vx: 60, vxMax: 1050, /** those before the plate keep to the sides */ side: 420, vy: 1500, vyMax: 2550, size: 74, sizeMax: 150 },
    rain: { rate: [3, 12, 34], vy: 420, vyMax: 950, vx: 60, size: 56, sizeMax: 150 },
    /** a blow throws a few past the player: they grow as they come (times a s) */
    close: { r: 0.95, v: 700, vMax: 1500, size: 120, sizeMax: 190, grow: 2.3, spin: 0.5, /** as near as this it has flown past */ most: 760 },
    burst: { r: 160, v: 900, vMax: 2500, spread: 1.5, size: 80, sizeMax: 180 },
    /** a beat's handful out of both lower corners */
    beat: { x: 560, y: 120, lean: 0.3, spread: 0.24, v: 1700, vMax: 2700, size: 80, sizeMax: 140 },
  },
  /** the title and the plate gather into a point behind the numbers */
  gather: { /** smaller than this the plate is not seen */ least: 0.07, /** when the light behind the numbers begins to show (a share), how soon it is out after they have left it */ from: 0.72, out: 0.24, /** how much sooner than the sum the title goes */ title: 1.7, /** how much of a blow's light the point is */ point: 0.5, turn: 0.5, back: 1.2, coinPull: 9,
    /** the numbers fly up into the counter: they crouch (a share of the time, how low, how much they swell), then go quicker and quicker; what is left of their size there; the light behind them (long, wide), how far under their middle it begins */
    fly: { s: 0.46, crouch: 0.26, dip: 34, swell: 0.07, pow: 2.1, end: 0.3, tail: [2.6, 5.5], tailA: 0.9, under: 190 } },
  /** under this nothing is seen */
  few: 0.004,
  /** a hoop that runs out over the whole field is not drawn any more when it is as faint as this */
  faint: 0.02,
} as const, home.big);

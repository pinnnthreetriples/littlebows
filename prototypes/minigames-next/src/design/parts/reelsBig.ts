// The big win of «Барабаны» (games/reels/big/): three shows, each in a light of its own. The magician's hat falls, swallows the reels and throws a fountain of coins, «ОТЛИЧНО!»
// rides on it (gold); the curtain shuts over it and is torn apart, «ВОТ ЭТО ДА!» strikes word by word in an explosion (magenta and orange); the lamps die, a white glove gives the
// sign, «СУПЕРПРИЗ!» and the circus: a tent, horses, the crown, the ribbon of magic (ruby, violet, gold). The hat swallows it all again and spits the number into the counter.
// Units of the stage 1170 wide, the middle of the reels' field is 0, 0, as in a field `fit.tall` high; times in s, turns in rad.
import type { ArtName } from "../art";
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";
type Stops = readonly (readonly [number, string])[];
type Spots = readonly (readonly [number, number])[];

/** an ornament beside or behind a word: where it is held (a share of its picture) and where that point stands, from the word's middle; `flip` -1: turned over; when it opens after the blow, how long
 *  that takes, how far it goes past its size; `turn`: how far it is folded away, 0 for a board that opens to both sides from `from` of its width; how it sways then */
export interface BigTrim { art: ArtName; flip: 1 | -1; ax: number; ay: number; x: number; y: number; at: number; s: number; over: number; turn: number; from: number; sway: number }
/** a word of a title: its picture, the light in its shape, where it stands, how many s after the first one it strikes and how hard, how long it flies and how big it sets off (under 1: it grows
 *  out of the point of light, or rises from `rise` units under its place), how it leans as it comes, how many pieces it breaks into; `grow`: how much bigger than its drawing it stands, across and
 *  up; `high`: how far over its middle it all reaches; `wave`: from where a wave runs through its letters after the blow (-1 its left end, 0 its middle, 1 its right end) */
export interface BigWord { art: ArtName; halo: ArtName; x: number; y: number; at: number; k: number; hit: number; from: number; rise?: number; lean: number; cut: readonly [number, number]; grow: readonly [number, number]; high: number; wave: number; /** the light in its shape behind it at the blow, added to what is there; the night behind it at rest: of the hue of the rays round it, or its edge is mud */ hot?: number; veil?: number; /** how much of that night there is, where it is not `title.veil.a` */ night?: number; trims: readonly BigTrim[]; /** how much sooner its pieces are gone as it breaks */ haste?: number }
const word = { lean: 0, cut: [5, 2], high: 0, wave: 0, trims: [], hit: 0.13 } as const;
const titles: readonly (readonly BigWord[])[] = [
  [{ ...word, art: "rl_bw_t0", halo: "rl_bw_h0", x: 0, y: -505, at: 0.07, k: 0.9, hit: 0.3, from: 0.45, rise: 880, hot: 0xff8a2a, grow: [0.97, 0.97] }],
  // three blows, each throws those before it
  [
    { ...word, art: "rl_bw_t1a", halo: "rl_bw_h1a", hot: 0xff4aa0, x: -284, y: -594, at: 0, k: 0.5, from: 3, lean: 0.3, grow: [0.91, 0.91], wave: 1, veil: 0x5c0670 },
    { ...word, art: "rl_bw_t1b", halo: "rl_bw_h1b", hot: 0xff4aa0, x: 284, y: -594, at: 0.24, k: 0.62, from: 3, lean: -0.3, grow: [0.91, 0.91], wave: -1, veil: 0x5c0670 },
    { ...word, art: "rl_bw_t1c", halo: "rl_bw_h1c", hot: 0xff4aa0, x: 0, y: -240, at: 0.6, k: 1, hit: 0.12, from: 3.4, lean: 0.1, grow: [1.04, 1.04], veil: 0x5c0670 },
  ],
  // two blows: the largest letters of the game
  [
    { ...word, art: "rl_bw_t2a", halo: "rl_bw_h2a", hot: 0xff2a5a, x: 0, y: -520, at: 0, k: 0.8, from: 4, lean: -0.06, grow: [0.9, 0.9], veil: 0x2e0a5a, night: 0.84 },
    { ...word, art: "rl_bw_t2b", halo: "rl_bw_h2b", hot: 0xff2a5a, x: 0, y: -232, at: 0.24, k: 1.1, from: 4, lean: 0.06, grow: [0.9, 0.9], veil: 0x2e0a5a, night: 0.84 },
  ],
];

/** the lamps of the plate, on its drawing 1017 wide with the plate's middle at 508, 280 */
const lampsX = [160, 247, 334, 421, 508, 595, 682, 769, 856] as const;
const lampsAt: Spots = [...lampsX.map((x) => [x, 130]), [965, 237], [965, 322], ...[...lampsX].reverse().map((x) => [x, 428]), [53, 322], [53, 237]].map(([x, y]) => [(x - 508) * 1.042, (y - 280) * 1.042] as const);

export const bigLook = /* @__PURE__ */ skinned({
  /** the sums at which the next title comes */
  tiers: [0, 500, 1000],
  titles,
  /** The field it was laid out for: in a lower one everything stands nearer to its middle, and is smaller by this share of that, a number a show; a taller one pushes it apart, but not farther than `most`. */
  fit: { tall: 1773, small: [0.8, 0.72, 0.94], /** how much higher a show stands then: so much of this as the field lacks of its height */ up: [200, 0, 0], most: 1.1, /** how high a word is over its middle */ word: 180, /** the coins behind the first title are darker so far over and under its middle */ dusk: 300 },

  /** The course of it. The way in: the hat falls and lands, the reels are drawn into it, it gulps, it bursts. A show: how long the count climbs in it before the next begins. How long the whole sum
   *  stands in the second and in the third one; the way out: the hat comes, the scene goes into it, it gulps, the number flies, the hat goes. After a tap everything goes `brisk` times quicker. */
  course: {
    in: { fall: 0.1, land: 0.34, suck: [0.42, 0.84], gulp: 0.86, burst: 0.98, /** how the places wait for each other: the farther, the later */ late: 0.35, whirl: 1.5, pow: 1.7, /** the eye goes with them */ camera: 0.05 },
    /** each leg of the count is quicker towards its end */ pow: 1.45,
    one: { count: [0.24, 2.1], plate: 0.14, /** the first part of the way for a sum that ends in the second show */ share: 0.8, /** how hot the hat's mouth stays */ burn: 0.55 },
    /** the curtain shuts, holds, is torn; the first word is thrown */
    two: { shut: 0.15, tear: 0.42, torn: 0.2, words: 0.5, /** how much of what is left is climbed while the words come */ share: 0.2, onward: [0.8, 1.7], more: 0.5, /** a whole hundred: how hard it jolts the theatre; how much of the light goes as it holds its breath */ quake: 8, dim: 0.55, breath: 0.3, /** so near the sum it holds its breath */ held: 0.97, stand: 2.1 },
    /** the lamps die one after another, with the last of them (`dark`: from, to) the room, all at once; the light falls on the glove, it gives the sign, white, the words. Then a new blow every
     *  550 to 650 ms, each greater than the last but one: a wave of light through the letters (how high it throws them, the second word `waveLag` later), the light's laps round the theatre, the crown, the
     *  ribbon, the horses rear, the digits turn over, both cannons (`quake`: how hard these two jolt it all). It comes `grow` nearer from the ribbon to the cannons. */
    three: { die: 0.3, dark: [0.26, 0.38], hop: 1.7, wave: 2.15, waveLag: 0.12, laps: 2.68, round: { s: 0.55, n: 2, near: 0.2, low: 0.1 }, turn: 4.9, /** the breath before the last blow: from when, how much of the light goes, how slowly it all flies then (a share), how quickly it comes, how dark the words and the theatre grow, how far it all draws back */ held: { at: 5.34, dim: 0.84, slow: 0.22, s: 0.06, night: 0.3, room: 0.55, back: 0.035 }, cannon: 5.62, quake: [20, 44], grow: 0.03, /** how many lamps go out together; how much of the light on the theatre goes */ at: 4, left: 0.8, /** the last stars before the sum: they click over one by one in the hush */ clicks: 9, spot: 0.52, snap: 1.12, white: 1.2, words: 1.21, frame: 1.62, horses: 1.95, crown: 2.62, ribbon: 3.82, rear: 4.42, /** the last bow: the horses rear once more, the letters hop, the number strikes; the hat is already on its way */ bow: 6.16, end: 6.42 },
    out: { /** it comes with light and a jolt */ quake: 8, up: 0.22, suck: [0.22, 0.56], gulp: 0.56, spit: 0.68, fly: 0.26, drop: 0.78, dropS: 0.26, cells: 0.4, cellS: 0.24, cellLag: 0.026, end: 1.1 },
    brisk: 2.4, /** the shows before the last one in the quick mode, from the second big win of a visit on */ swift: 1.67,
    /** a tap: how soon the number is there */ rush: 0.3,
  },

  /** the light a show stands in: a fan of blades round its middle, opaque; `n` blades, some wider than others by `vary`; how it turns */
  fans: [
    { art: "rl_bw_f0", y: 380, n: 22, vary: 0.35, turn: 0.1 },
    { art: "rl_bw_f1", y: -150, n: 30, vary: 0.55, turn: -0.16 },
    { art: "rl_bw_f2", y: -40, n: 24, vary: 0, turn: 0.2 },
  ],
  fan: { blades: 2, r: 1000, /** where its rings lie: closer to the heart they are denser */ rings: [0, 0.09, 0.22, 0.45, 1], reach: 1.12, /** a blow makes it swell, and turns it on */ swell: 0.06, kick: 3.2, dark: 0x120a30, pulse: 0.012 },
  /** the night at the screen's edges, and how it lies in each show */
  edge: { a: [0.6, 0.62, 0.3], tint: [0x12083e, 0x3a0438, 0x4a0620], stops: [[0, "rgba(255,255,255,0)"], [0.45, "rgba(255,255,255,.06)"], [0.75, "rgba(255,255,255,.5)"], [1, "rgba(255,255,255,.95)"]] as Stops },
  shade: { stops: [[0, "rgba(38,16,3,0)"], [0.35, "rgba(38,16,3,.1)"], [0.7, "rgba(28,11,2,.6)"], [1, "rgba(16,6,1,.94)"]] as Stops, size: 128, wide: 1.25, tall: 1.2, /** past the phone's width it melts into the hall: what is taken off it, from side to side */ melt: [[0, "rgba(0,0,0,1)"], [0.1, "rgba(0,0,0,0)"], [0.9, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,1)"]] as Stops },

  /** the lights on it, a number a show: the glow at its heart, rays that turn against each other, the light it throws on the arch and on the console */
  light: {
    y: [330, -150, -210], glow: { tint: [0xffa030, 0xff5a9a, 0xffd890], k: 13, a: [0.4, 0.42, 0.52], breath: 0.1, hz: 3.4 },
    rays: [{ k: 4, turn: 0.17, a: [0.3, 0.3, 0.4] }, { k: 3.3, turn: -0.26, a: [0.18, 0.24, 0.28] }], rayTint: [0xffc86a, 0xffc6a0, 0xffd0b0],
    rim: { w: 1500, /** on the console it lies on the lamps' strip alone, and is warm: its brass must stay brass */ desk: 170, deskY: 26, deskTint: [0xffa030, 0xff8a3c, 0xffd890], deskA: [1, 0.5, 0.8], a: 0.4, kick: 0.5, /** on the arch it lies on its two shoulders: the counter between them has a light of its own */ arch: { w: 660, h: 330, x: 520, y: -90 } },
    /** the light the last show stands on, behind its horses */ floor: { a: [0, 0, 0.62], w: 1500, h: 760, y: -60, tint: 0xffa040, kick: 0.6 },
    kick: 0.5, damp: 4.2,
    /** the nearer the count comes to its end, the brighter the heart, the rays and the lights of the hall, the less night at the edges (a share), the quicker it all turns; how softly it goes with the count */ climb: { a: 0.45, beams: 1.6, edge: 0.85, turn: 5, damp: 5 },
    /** from the ribbon to the cannons the tent stands in the ribbon's light: how quickly it comes, what it makes of the tent's silk (a grey dark would turn its gold to mud), the colour of the glow, of the rays, of the light under the horses; gold comes back with the last blow */ magic: { s: 0.6, silk: 0xb468ec, glow: 0x8a3cff, rays: 0xb47cff, floor: 0xa040ff },
    /** what is left of the lights when the lamps are out */ hush: { left: 0.05, rate: 24 },
  },
  /** a blow: its flash, burst and hoops, a number a show */
  blow: {
    flash: { a: [0.36, 0.5, 0.6], s: 0.34, k: [20, 22, 28] }, burst: { from: 2.2, to: [6, 7, 9.5], s: 0.6, turn: 0.5, a: 0.75 }, /** the words of a show stand in its heart: so much of all this for theirs, a number a show; in the last one it would be a white hole */ words: [1, 1, 0.3], tint: [0xffdc90, 0xffa0d0, 0xffe0c0],
    hoop: { n: 2, from: 0.8, to: [6.5, 7.5, 9.5], s: 0.6, lag: 0.09, a: 0.85 }, streaks: [26, 30, 44], coins: [18, 16, 34], zoom: { /** (the last title is nearly as wide as the screen: more would cut it) */ k: [0.05, 0.06, 0.055], damp: 6 },
    /** where its lights start: on this ring round the word */ rim: { x: 430, y: 130, flat: 0.62, down: 0.2 },
    /** the sum stands: how much of a title's blow that is */ land: 0.8,
  },
  /** The frame before the last title is white: `hold` s, then the show's own colour goes out in `s`; how bright the two are. As the hat bursts there is only the colour, so much of it (`burst`). A round light, so
   *  many times as wide and as high as the screen: it has no edge. It lies behind the title and the hat; on them, the arch and the console falls `veil` of it. `blow`: at a great blow of the last show. */
  white: { hold: 0.024, s: 0.14, a: [0.9, 0.62], burst: 0.4, blow: 0.8, /** the turn of the digits and the last bow are an echo of it; the cannons are the summit: they are white for longer, their colour goes out more slowly (hold, s) */ echo: 0.42, summit: [0.05, 0.36], /** how white they are; what falls on the letters then: not white, it would bleach them */ whole: 1.2, warm: 0xffd2b8, veil: 0.17, size: [2.6, 1.5], tint: [0xffc24a, 0xff4fb0, 0xff8a3c] },
  /** four lights of the hall that sweep over the blast: where they stand, how far to the side they swing */
  beams: { at: [[-430, 960, 0.12], [430, 960, -0.12], [-170, 990, -0.2], [170, 990, 0.2]], k: [1.9, 2.1], swing: 0.55, hz: 1.5, a: 0.4, tints: [0xffe0a0, 0xffa0d8], inS: 0.3 },

  /** the hat: how big, where it stands (its middle over the console's crest), its mouth (from its middle), the line of its lip: what comes out of it is behind it; how it falls, is pressed, gulps, bursts */
  hat: {
    k: 1, over: 272, /** in a low field it stands lower behind the console: so much of this as the field lacks of its height */ sink: 420, mouth: -188, from: -1500, turn: -0.5, squash: 0.3, w: 19, damp: 7.5, gulp: 0.2, burst: 0.34, tremble: 0.012, hz: 47, thump: 0.02, /** it gathers itself and throws a handful of coins: [s, how much higher it is] */ pump: [[0, 0], [0.06, -0.08], [0.14, 0.07], [0.32, 0]] as Spots,
    /** the lip's points on the picture, shares: under them the hat hides what comes out */
    lip: [[0.03, 0.2], [0.15, 0.212], [0.2, 0.245], [0.27, 0.276], [0.38, 0.302], [0.5, 0.311], [0.62, 0.302], [0.73, 0.276], [0.8, 0.245], [0.85, 0.212], [0.97, 0.2]] as Spots,
    /** the light in its mouth, the column of light over it */
    glow: { w: 620, h: 300, a: 0.9, tint: 0xffb648, /** as it comes for the whole show: how much wider and higher, of what colour */ called: { wide: 1.5, high: 2.2, tint: 0xc85cff } }, column: { w: 470, h: 1900, /** as above: so many times wider */ calledW: 1.9, a: 0.62, /** as it comes for the whole show */ called: 0.95, /** while it draws the scene in: magic; while it throws the coins: gold */ tints: [0xa02cff, 0xff8a1c] },
  },
  /** the curtain: half of it, in so many pieces across and down; how far a torn half goes, how narrow its folds are pressed, how much later its foot is; what is left of it at the screen's edge sways */
  curtain: { nx: 10, ny: 8, w: 760, /** the braid on its edge: a share of the picture; how wide it stays when the cloth is pressed */ braid: 0.115, braidW: 58, /** its foot goes down behind the console's low sides */ over: 140, away: 1, left: 172, narrow: 0.72, /** so far its torn edge leans in towards the plate, at so much of its height */ lean: 34, leanAt: 0.66, /** the light of the blast on the cloth beside its edge */ lit: { w: 190, x: 70, a: 0.5, tint: 0xff6ac0 }, late: 0.3, pull: 0.35, bulge: 70, waveY: 5, wave: 16, hz: 7, damp: 2.2, /** a rocket's blast throws its torn halves out: how far, how quickly they swing back */ flap: { y: 70, s: 0.9, w: 13, damp: 5 }, tint: 0xffffff, shut: 0xb8a4e8, slit: { w: 260, a: 0.95, tint: 0xff7ab0 } },

  /** bits of gold in the air */
  dust: { rate: [22, 30, 40], size: 26, sizeMax: 84, v: 60, up: 160, life: 1.7, fade: 1.4, a: 0.8, tints: [0xffc25a, 0xffe2a0, 0xfff4dc], soft: 0.3 },
  /** a word: thrown in from the player's side; it rings after the blow; how it floats; the light that runs over it; the light in its own shape behind it */
  title: {
    k: 1, /** its colour when the lamps are out */ night: 0x2a1c58, /** its ornaments come so quickly (the word itself is solid from its first frame: half clear and so big it is a ghost over those that stand) */ inS: 0.05, /** in a hurry it sets off so long after the last one has struck: that blow holds the picture still */ apart: 0.03, pow: 2.4, ring: 0.13, /** (one that rises goes so far past its size: it is nearly as wide as the screen) */ over: 0.06, ringHz: 23, ringDamp: 7, float: 6, floatHz: 1.9, sway: 0.006, swayHz: 1.35, breath: 0.018, breathHz: 3.6,
    hot: 0.5, hotS: 0.18, hotTint: 0xffe2a8, /** the trail of its flight: gone as it strikes */ ghosts: { n: 2, lag: 0.022, a: 0.15, tint: 0xff7a3a },
    /** a whole hundred throws it out: how much, [s, how far] */ pop: { k: 0.09, at: [[0, 0], [0.06, 1], [0.21, 0]] as Spots },
    /** the halo of the words of «Лови шестерёнки» (gears/letters.ts): a blow makes it bigger and brighter, the gold of the blow goes out, then the night comes: how long each */
    halo: { tint: 0x421802, hot: 0xffc466, a: 0.86, swell: 0.16, hotS: 0.26, nightS: 0.3 },
    /** behind a word of the shows lies a night (`veil`), one closed shape with no holes in it, so that its rim stands clear of the rays; a blow throws a light of the same shape out from behind it (`blaze`), and makes both bigger */
    veil: { tint: 0x2a0a52, a: 0.78, breath: 0.04, hz: 4.1, swell: 0.12, s: 0.1 }, blaze: { tint: 0xffc466, a: 0.8, s: 0.16 },
    /** a beat of the count throws it out a little; as the next step comes near it swells and trembles */
    thump: 0.05, near: 0.05, tremble: { from: 0.45, y: 4, turn: 0.006, hz: 63, hzY: 71 },
    /** the light that runs over it: its edges are `feather` units soft, in so many steps */ sheen: { every: 1.25, s: 0.7, w: 190, lean: 130, a: 0.5, soft: 0.42, feather: 84, steps: 6, tint: 0xfff0c0 },
    /** the wave through its letters: how high, how long each letter's own move is, how much later it is at the far end; into how many strips the picture is cut */
    wave: { y: 26, s: 0.42, run: 0.46, strips: 26 },
    /** a neighbour's blow, the crown: it is thrown aside and swings back; a trim is gone so soon after its word has broken */
    nudge: { y: 34, turn: 0.045, hz: 15, damp: 6.5 }, fold: 0.12, trimThump: 0.05,
    /** it breaks: pieces across and down, how they fly */
    shards: { s: 0.5, v: 1700, up: 420, g: 2600, turn: 6, near: 0.9, jitter: 0.3 },
  },
  /** the plate with the sum: it springs up out of the hat; a blow presses it down; its lamps. A number a show; the last one has the grand frame in its place */
  plate: {
    y: [-40, 316, 224], ax: 0.4995, ay: 0.5166, k: 1, /** solid from its first frame: half clear it is a grey glass */ from: 0.42, rise: 250, s: 0.2, over: 1.9, /** its colour when the lamps are out */ dark: 0x5a4a9c, dip: 30, dipHz: 19, dipDamp: 8, step: [0.98, 1.06, 1], rate: 16, thump: 0.03, /** the whole sum lands: it all swells so much */ slam: 0.09,
    lamps: { at: lampsAt, k: 0.62, halo: 1.45, haloA: 0.6, /** the light round it, its own body */ haloTint: 0xffb040, tint: 0xffe29a, hot: 0xfff3c8, hz: [7, 10, 15], step: 0.571, pow: 2, dim: 0.12, blink: 9, /** the light that runs once round it as the whole sum stands: how long, its tail in lamps */ lap: 0.8, tail: 7 },
  },
  /** the grand frame: it opens out of the plate; the stones that glow in it */
  frame: {
    from: 0.7, s: 0.36, over: 2.6, /** its gold is a little darker than the number's */ tint: 0xe2d2ca, hot: 0.75, hotTint: 0xffe2a8, hotS: 0.42, sheen: { every: 1.7, s: 0.95, w: 250, a: 0.34, /** the rows of the frame it runs over: its gold over and under the number, not the velvet behind it */ rows: [[0.08, 0.31], [0.76, 1]] },
    rubies: { at: [[0, 282], [0, -246], [-302, -210], [302, -210]], k: [1.9, 1.5, 1, 1], /** where each is on the light's round, from the top; how near the light must be */ phase: [0.5, 0, 0.875, 0.125], near: 0.2, /** their own red: a lighter one would bleach them to salmon */ tint: 0xff0c1c, a: 0.12, hz: 5.5, /** as the crown lands they light up one after another; a beat, the laps too: the light in the stone, a glint on its upper left facet (how big, where: shares of its size) */ lag: 0.11, litS: 0.5, lit: 0.3, glint: { size: 72, at: [-17, -15], turn: 0.7 } },
  },
  /** The numbers: 207x260 each, drawn a little narrower; the star after them; a place that has changed hops; every hundred is a punch. `size`, `room`: how big they are in each show, how wide they and
   *  the star may stand; what a punch adds never brings them to the frame. */
  digit: { gap: 12, k: 1.04, narrow: 0.92, size: [1, 1, 1.24], most: 6, room: [800, 800, 790], star: 0.86, /** a number drawn higher makes its star bigger by this share of it */ starHigh: 0.5, starW: 158, dy: [4, 4, 34], fit: 14, /** how quickly a place is as narrow as its new digit */ snug: 40, hop: 4.5, hopS: 0.14, punch: 0.055, punchS: 0.22, last: 0.3, lastS: 0.32, /** the whole sum: its places lock one after another from the left; the star turns once */ lock: 0.1, lockS: 0.34, lockLag: 0.06, spinS: 0.7, /** a beat of the show: it leaps out and comes back, its star makes half a turn, the stones of the frame flash */ beat: { k: 0.1, inS: 0.05, s: 0.2, star: 0.34 }, hot: 0xffdf9a, breath: 0.01, breathHz: 3.4, lit: 0.4, white: 0.6,
    /** it holds its breath: how it trembles, units, rad a s */ shiver: 3.5, shiverHz: 95, sheen: { every: 1.35, lag: 0.09, s: 0.42, a: 0.42 },
    /** the whole sum strikes: its digits are so much higher at the blow and spring back one after another */ flip: { s: 0.24, lag: 0.03, from: 1.1 }, /** they turn over, one after another from the left, the number springs out by `pop` */ turn: { s: 0.34, lag: 0.07, pop: 0.16, popS: 0.4 }, /** a number that is narrow for its plate is drawn so much higher at most; how high it may stand in each show */ tall: 1.3, high: [272, 272, 372], dark: 0x9a86d8 },
  /** the crown: how far over the first word's middle it stands; how long it sinks to `hover` over its place, hangs there, falls */
  crown: { up: 262, from: -640, sink: 0.34, hang: 0.14, hover: 170, drawn: 26, s: 0.12, turn: -0.4, ring: 0.16, ringHz: 18, ringDamp: 6, k: 0.98, power: 0.8, /** the tent blazes as it lands: how bright, how long */ blaze: [1.45, 0.32], near: 1.5, /** how far it presses the letters down */ press: 2.6 },
  /** the glove in its light: where it stands, how it comes, how it draws back and strikes */
  glove: { x: 0, y: -196, k: 1, from: 640, inS: 0.24, over: 1.9, back: -0.14, backS: 0.16, hit: 0.12, hitS: 0.07, down: 46, /** where its fingers meet, from its middle; the star that flies out of them */ snap: [80, -227], star: 430, starS: 0.36, spot: { k: 4.6, tall: 1.05, a: 0.8, tint: 0xd8ccff, pool: 7.5, poolA: 0.12, /** the lamp it comes from, at the arch's edge */ lamp: 2.6, lampA: 0.9, /** behind the arch's edge: its hard upper end is not seen */ drop: -80 }, streaks: 14 },
  /** the tent's curtain in both upper corners: how far over the field's edge it hangs, how it sways */
  drape: { k: 1, up: 40, side: 24, sway: 0.018, hz: 1.7, from: 1.5, inS: 0.4 },
  /** the horses of the carousel: the ring they go round on, how big the near and the far ones are, how they leap */
  horses: { n: 4, y: 668, rx: 480, ry: 74, w: 1.5, k: [0.42, 0.78], leap: 26, leapHz: 5.2, /** so far they step aside for the hat, the more the nearer to the middle one stands */ part: [170, 260], tint: 0x8a6ac8, inS: 0.4, from: 420, lag: 0.07, /** they rear all together: how long, how they come up and down, how far, how much slower the ring goes, how much nearer they are, how much higher each next one leaps */
    rear: { s: 1.25, inS: 0.2, outS: 0.26, over: 2.2, y: 118, turn: -0.35, slow: 0.25, near: 0.16, apart: 0.12 }, /** how quickly they turn at the ends of the ring; narrower than `thin` they are not drawn */ round: 3.4, thin: 0.28 },
  /** the ribbon of magic round the frame: how many places along it, points and pieces of its way; how fast its head goes and how long it is (shares of its way); the cards that fly in it */
  ribbon: { n: 96, points: 44, fine: 200, s: 1.9, turns: 2.2, long: 0.62, swell: 0.12, /** the thin one, the broad one (../ribbon: Wear) */
    wear: [{ wide: 92, turns: 5.2, edge: 0.45, swing: 74, waves: 7, a: 0.95, turnW: -8 }, { wide: 210, turns: 3.4, edge: 0.4, swing: 14, waves: 4, a: 0.7, turnW: -5 }], /** the silk under the light of the broad one, from its lower edge to the upper: two threads of gold in it; its tail thins out */ silk: { w: 64, h: 128, a: 0.96, wide: 138, tail: 0.3, stops: [[0, "rgba(53,16,94,0)"], [0.06, "#35105e"], [0.12, "#4a1690"], [0.15, "#ffb02c"], [0.2, "#ffe89a"], [0.25, "#c06a10"], [0.29, "#6a1cc8"], [0.5, "#b63cf0"], [0.58, "#e08cff"], [0.68, "#a834ec"], [0.74, "#7a22d8"], [0.78, "#ffb02c"], [0.83, "#ffe89a"], [0.88, "#c06a10"], [0.91, "#5a1cb0"], [0.95, "#7a3ae0"], [1, "rgba(122,58,224,0)"]] as Stops },
    /** round the frame, then round the title: how wide, where its middle is, how far under it and over it goes; when it climbs from one to the other */ rx: [540, 545], y: [224, -390], low: [440, 270], high: [345, 330], climb: [0.47, 0.68], /** how much its way is bent out towards the corners of what it goes round */ box: 0.42, /** how wide the glints of its head lie */ dust: 60, cards: 5, card: 0.62, /** how often its head throws a glint, a share of the frames */ often: 0.5 },

  /** the count's own pulse: quicker and stronger as the next step comes near: a beat throws the light and the title out, coins jump up from the corners */
  pulse: { soft: 26, hz: [2.2, 2.4, 2.1], fast: [6, 7, 2.1], damp: 7, light: [0.25, 0.7], /** a number a show: of a calm beat, of a hot one */ coins: [[2, 6], [2, 6], [9, 15]], ring: { n: 5, from: 1.2, to: [4.6, 6.6], s: 0.5, a: [0.3, 0.6], tint: [0xffd48a, 0xffa0d8, 0xffd0a0] }, stand: 0.7, after: [0.1, 0.3, 0.5] },
  streak: { vMin: 1500, vMax: 3600, sizeMin: 200, sizeMax: 520, lifeMin: 0.28, lifeMax: 0.6, fade: 5, g: 0, drag: 2.4 },
  /** the lights that are drawn into the hat with the symbols: from how far, out of which side (rad), how quickly */
  draught: { from: 900, fan: [-2.9, -0.24], s: 0.34, size: 150, sizeMax: 340, fade: 5, rate: 90 },
  /** at a whole hundred, or thousand of a sum over `big`: sparks from the plate's edge */
  hundred: { streaks: 6, big: 3000 },
  /** a rocket: it rises with a tail and opens */
  fire: { /** on their way at once, at most */ most: 8, every: [0, 0.34, 0.4], /** while the number climbs to «ДА!» and on; what of its light the room takes */ climb: 0.28, swell: 0.45, n: 26, x: [150, 480], y: [-820, -260], /** one of so many opens high at a side: only its glints fly before the words */ front: 3, near: [[360, 540], [-800, -640]], up: { s: 0.34, from: 900, size: 260 }, tints: [0xffd97a, 0xff6ab8, 0x8fdcff, 0xffa04a, 0xc89aff], v: 2350, vMin: 950, size: 190, sizeMax: 400, life: 0.95, fade: 2.2, g: 620, drag: 2.3, flash: 1050, flashA: 0.7, glints: 9, glint: 96, /** those that go up at once after a blow, `lag` apart */ salvo: [0, 6, 8], lag: 0.11 },
  twinkle: { every: 0.11, size: 44, sizeMax: 110, grow: 0.7, life: 0.5, fade: 4, turn: 2.6, w: 480, h: 130, plateW: 520, plateH: 230 },
  /** paper in the air: out of both lower corners */
  paper: { n: [0, 46, 60], arts: ["c0", "c2", "c3", "c5", "c0", "c2"] as const satisfies readonly ArtName[], v: 2300, vMin: 1100, lean: 0.34, spread: 0.34, /** of every five two fly before the words, straight up at the sides: so far aside */ front: 5, side: 0.09, g: 1050, drag: 1.1, size: 54, sizeMax: 100, life: 2.8, fade: 2, flip: 9, sway: 130 },
  /** the coins: the pictures of a half turn, at what angle (deg) and how wide each was painted, how many are in the air at most */
  coins: {
    faces: ["rl_bw_c0", "rl_bw_c1", "rl_bw_c2", "rl_bw_c3", "rl_bw_c4", "rl_bw_c5", "rl_bw_c6", "rl_bw_c7"] as const satisfies readonly ArtName[],
    at: [0, 38, 62.5, 74, 90, 110.5, 127.5, 158], wide: [0.986, 0.867, 0.589, 0.414, 0.147, 0.486, 0.719, 0.978], thick: 0.147, stretch: [0.75, 1.3],
    /** after the crown it pours twice as much, for so long */ gushS: 1.4,
    most: 170, unit: 96.8, starEvery: 9, starK: 0.42, tilt: 0.5, turn: 2.4, /** how quickly they go out in the hush */ hush: 7, spin: 7, spinMax: 15, g: 2900, foot: 560, over: 420,
    /** a face that turns from the light is so dark; the light comes from over there, rad */ shade: 0x9a5a28, from: 0.5,
    /** the ones behind the plate are smaller and take the show's colour */
    back: { share: 0.42, k: 0.78, tints: [0xffecc0, 0xffb0a0, 0xf0b0c0], /** behind the first title they stand back: what colour, how much of it */ night: 0x4a2a78, dim: 0.45, /** how much less a face that turns away darkens */ flat: 0.4 },
    /** what falls back into the hat: how wide its mouth is, how deep it is gone */ well: { x: 236, y: 70 }, /** the hat has come for the show: the coins so near to its mouth bend towards it, so strongly, grow smaller on the way (a share a second), and are gone so near */ lure: { reach: 460, a: 9000, shrink: 3.4, gone: 70 },
    /** before the title and the sum nothing flies: a coin whose way would cross them goes behind. Half as wide as this; how far ahead its way is looked at, in how many steps */
    clear: { x: 520, ahead: 3, steps: 30 },
    /** the console's upper edge: its crest in the middle, how much lower it is at its ends; a coin that falls on it jumps off, to the side, and is thrown up no more after `n` */
    floor: { y: -20, side: 118, pow: 1.6, up: 0.4, vx: [160, 420], n: 1, spin: 1.5 },
    /** The fountain out of the hat: a blast, then handfuls, `n` in `gush` s, `lag` after the hat has gathered itself: when each comes, how hard the first and the last are; a thin stream between them (`rate`, so
     *  high: `low`). A handful heats its mouth, throws the title up, lights the room and jolts it. A coin is small as it leaves the mouth (`young`) and whole `grown` units over it; how it leans, rad. */
    jet: { burst: 60, /** the blast throws them higher, and they are on their way already, up to so many s */ high: 1.25, ahead: 0.13, n: 34, gush: 0.09, lag: 0.06, pulses: [0.42, 0.84, 1.24, 1.54, 1.78, 1.96], hard: [0.86, 1.14], low: 0.7, hot: 1, toss: 1, swell: 0.5, quake: 7, young: 0.55, grown: 200, rate: 12, wide: 190, size: 96, sizeMax: 165, /** three streams, so that it opens like a flower round the plate and the title and few fly behind either: how many of them, how they lean to either side, rad, how fast */ ways: [{ n: 0.5, lean: [0.5, 1.05], v: [1050, 1750] }, { n: 0.32, lean: [0.2, 0.4], v: [2050, 2750] }, { n: 0.18, lean: [0, 0.16], v: [1300, 2000] }] },
    rain: { rate: [2, 12, 18], /** as the count climbs to its end: so many times more on top */ climb: 2.4, vy: 420, vyMax: 950, vx: 60, size: 62, sizeMax: 150 },
    burst: { r: 160, v: 900, vMax: 2500, spread: 1.5, size: 80, sizeMax: 170 },
    /** a beat's handful out of both lower corners; a cannon's at the end of the count */
    beat: { x: 560, y: 120, /** they do not start as one lump */ wide: 90, deep: 260, lean: 0.3, spread: 0.24, v: 1700, vMax: 2700, size: 80, sizeMax: 140 }, cannon: [0, 22, 34],
  },
  /** cards thrown about: a card turns over in the air, its back is violet */
  cards: { /** a short word's throw them from so far to its side */ from: 220, faces: ["rl_bw_k0", "rl_bw_k1"] as const satisfies readonly ArtName[], back: "rl_bw_k2" as ArtName, most: 18, blow: [0, 9, 8], v: 1300, vMax: 2500, up: 700, g: 1500, drag: 1.2, size: 0.5, sizeMax: 0.86, flip: 5, flipMax: 11, turn: 3, sway: 90, swayHz: 4, dark: 0x8a6ab8, /** nearly edge on its picture is a brown noise: narrower than `under` of itself it is its gold edge, never narrower than `least` */ edge: { under: 0.22, least: 0.05, w: 16, h: 32, stops: [[0, "#6a3208"], [0.2, "#c8862a"], [0.45, "#ffe2a0"], [0.6, "#e8a83c"], [1, "#7a3f0c"]] as Stops } },
  /** what flies by right before the eye, out of focus: a coin, a card */
  close: { most: 8, coin: [0.9, 1.5], card: [0.9, 1.35], blow: [2, 4, 5], v: 1500, vMax: 2700, grow: 1.7, life: 0.46, fade: 7, /** it goes out so far over the console's edge */ clear: 170, /** from beside the title, not over it: a great blow holds the picture still just then */ x: 580, y: 160, g: 2100, /** they fly up and aside, not down over the number */ lean: [-1, 0.1], turn: 4, a: 0.95, every: [0.75, 0.6, 0.62], fall: { x: [610, 700], vy: 1500, vyMax: 2300 } },
  /** it goes into the hat: how the parts wait for one another, how they are drawn out and turned */
  swallow: { lag: [0, 0.18, 0.3], /** the hat's lip comes before the number only when it has gone so far in */ sinks: 0.4, thin: 1.6, tall: 0.75, turn: 0.7 },
  /** the number flies up out of the hat into the counter: how big it is as it leaves, on its way, there; the light under it; how hard it strikes there, a number a show (units of the quake) */
  fly: { quake: [14, 15, 18], from: 0.4, way: 1.25, end: 0.3, pow: 1.7, tail: [2.6, 5.5], tailA: 0.9, under: 190 },
  /** under this nothing is seen; a hoop that runs out over the whole field is not drawn any more when it is as faint as this */
  few: 0.004, faint: 0.02, /** the turning rays lie over the whole screen: fainter than this they are not drawn */ thin: 0.03,
} as const, home.big);

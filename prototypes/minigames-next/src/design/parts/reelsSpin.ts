// The spin itself in «Барабаны» (games/reels/reel.ts, spinFx.ts, tenseFx.ts, fire.ts): the emerald's charge, the kick, the run, the four blows,
// the symbols that may make a line, the wait for the fourth reel. Units of the stage 1170 wide, cells for the way of a reel, times in s, turns in rad.
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";
type Stops = readonly (readonly [number, string])[];

export const spinLook = /* @__PURE__ */ skinned({
  colors: { gold: 0xffb52e, ember: 0xff7a1e, white: 0xfff4d6, emerald: 0xffc45e, mint: 0xffeec4, night: 0x14043c, rose: 0xff4fa3 },
  /** the light of each symbol: what the eye sees of it at speed */
  jewel: { seven: 0xff2e4d, horse: 0xffb52e, hat: 0xa04cff, orb: 0x1fd8f0, cards: 0xffe2a0, watch: 0x3f86ff, jester: 0x1fdc80, heart: 0xff4fa8 },

  /** how a reel moves */
  reel: {
    /** it draws back, trembles as it is charged, and is thrown: the speed goes `surge` past its own and comes to it at `calm` a s */
    pull: 0.36, pullS: 0.13, holdS: 0.05, shiver: 0.014, shiverHz: 95, upS: 0.13, surge: 0.42, calm: 6.5, /** the speed the eye still follows (cells a s: half a cell a frame), how much of what is over it the strip goes faster */ eye: 33, over: 0.16, /** the share of it each reel runs at: four strips, not one plate */ own: [1, 0.93, 1.06, 0.97],
    /** the same in the quick mode */
    quick: { pull: 0.22, pullS: 0.08, holdS: 0, upS: 0.1 },
    /** the symbols are pressed as it draws back, drawn out as it is thrown */
    crouch: 0.07,
    /** the brake: s to the blow, the share of its speed it strikes with; the spring it hangs on after it: rad/s, how soon it rings out, how long */
    brakeS: 0.17, /** the strip comes to its place on the beat: it runs so much quicker or slower at the most on the last cells before the brake (a cell is a twenty-fifth of a second: without it the second reel could strike before the first) */ beat: 0.17, /** driven slower than this (cells a s) it holds its breath and does not begin to brake */ idle: 6, /** and never makes for its place sooner than so many s before its brake: it runs quicker by then than as it was told (the watch that nobody wound has just let it go) */ soon: 0.3, /** each reel harder than the one before */ strike: [0.32, 0.38, 0.45, 0.56], spring: { w: 32, damp: 8.5, s: [0.3, 0.3, 0.32, 0.32] },
    /** the smear: from this speed (cells a s) to that one the sharp picture gives way to the smeared one; how much it is drawn out by the end */
    smear: { from: 11, to: 22, settle: 0.04, /** its silk is dyed: as a rule, behind the clockwork (`calm`), in the frame of the wait (`lit`: the reel that burns) */ tint: 0xf8f4ff, calm: 0xbcaeea, lit: 0xffffff, /** its picture is so long, cells: its threads run in between those of its neighbours and leave no dark between them; a share of that where the smear begins */ most: 1.95, least: 0.55, /** a blow does not wipe it off: it settles in so long; but no more of it is left: a fast reel's symbols are read as it strikes */ outS: 0.045, blow: 0.5 },
    /** a neighbour's blow: what stands hops so long, landing from `down` of it on; how much it gives then */
    hop: { s: 0.22, down: 0.62, squash: 0.05, /** how high as each of the reels strikes, one farther off so much less; how much later one feels it than the one beside it: the last blow goes through all three all but at once */ up: [0, 13, 21, 36], far: 0.8, lag: [0, 0.05, 0.045, 0.022] },
    /** Nothing has come, but the gears: how soon the symbols take it, reel after reel (their manners: reelsEndings.ts); after any loss a bar of light may run up each reel */
    shrug: { at: 0.17, reel: 0.045, light: 0.6 },
    /** the blow presses the symbols on their feet (`foot`: how far under its middle a symbol stands, cells) */
    dent: { x: 0.07, y: 0.125, foot: 0.36, w: 32, damp: 11, /** the lowest is pressed first and hardest, the weight of the others comes down on it: s from row to row, how much of it each row takes, from under the picture up */ lag: 0.015, rows: [1.3, 1.3, 1.1, 0.95, 0.8, 0.8], /** as deep as this at so many cells a s, at most `most` times it */ at: 11, most: 1.5 },
    /** the wait's last way: how long the reel creeps (s), the least way (cells), the speed it all but stops at; how far over its place it hangs, how hard it drops */
    creep: { s: 1.03, quick: 0.45, pair: 0.85, way: 5, /** or so many cells for a second of it */ rate: 6.8, /** the share of it that it hangs still at the end, on top of it */ hold: 0.27, /** a pawl holds it back at every symbol and lets it slip: how much of its speed */ pawl: 0.6, v: 1.15, hang: 0.44, drop: 95, soft: 1, /** its smear (as `smear`): until it creeps nothing on it is read */ smear: { from: 6, to: 12 } },
  },
  /** The eye (games/reels/eye.ts): it leaps to the reels with the press (`k` nearer, in `s`) and is drawn back with them (`backS`: they are let go then); running it is so much nearer, slow and at `to` cells a s, and more
   *  with the clockwork's heat; the spring it hangs on: rad a s, how soon it is calm. A blow throws it down (each reel harder) and to its side, units, on a spring of its own, and `recoil` back. A win: how near it stays, how hard it
   *  leaps, the smallest and the full one. `tall`: from its middle to the nearer end of the screen */
  eye: { press: { k: 0.038, s: 0.05, backS: 0.12 }, run: { k: [0.012, 0.034], from: 14, to: 30, heat: 0.005, /** and it creeps nearer all the while: so much a s, for so long */ creep: [0.005, 2], /** how much of it is left as so many reels stand: it does not let go of them before the last one, and comes nearest to that; how far it leans to the reels that still run: 1: the screen's right edge stays where it is */ hold: [1, 0.96, 0.98, 1.16], lean: [0, 0, 0.3, 0.7], leanRate: 5 }, /** the wait for the last reel: as near at first and at the end, slower and slower to begin with; it holds its breath with the reel */ wait: { k: [0.006, 0.015], pow: 1.7, lean: 0.5 }, w: 26, damp: 0.42, kick: { y: [14, 18, 25, 40], x: 12, w: 34, damp: 0.3, rest: 0.4 }, recoil: 0.22, quick: 0.8, win: { k: [0.008, 0.032], leap: [0.35, 1.3] }, tall: 1150, rest: 0.0004 },
  /** seconds between the starts of neighbours */
  gap: { normal: 0.05, quick: 0.028 },
  /** brief reel-spin beat before aiming a neutral 0-attempts demo spin, s */
  demoSpinS: { normal: 0.22, quick: 0.08 },

  /** The press: the ruby is squeezed and bursts (the times and sizes of the stone), the console gives under it (units down, rad a s, how soon it is calm), light swells in the
   *  stone, two rings leave it, sparks of rose and gold; then its magic flies round (reelsMagic.ts) and lets the reels go one after another */
  press: {
    squeeze: { k: 0.84, s: 0.05 }, burst: { k: 1.17, s: 0.09 }, rest: { s: 0.34 }, give: { y: 17, w: 26, damp: 9, s: 0.5 },
    core: { k: 4.4, a: 0.85, s: 0.4 }, star: { k: 2.3, from: 0.6, a: 0.7, s: 0.42, turn: 0.7 }, ring: { from: 0.9, to: 4.6, a: 0.8, s: 0.42, lag: 0.07 }, at: 0.05,
    sparks: { n: 9, size: 0.45, v: 420, r: 30 },
    /** thrown about the stone: streaks of light */ streaks: { arts: ["rl_fm_streak"], vMin: 700, vMax: 2100, sizeMin: 120, sizeMax: 330, lifeMin: 0.16, lifeMax: 0.36, fade: 5, g: 900, drag: 3, align: true, aMin: -3.05, aMax: -0.1 }, n: 16,
  },
  /** a reel is thrown down: the field kicks up by so many units, reel after reel harder; in the quick mode so much of it */
  recoil: { up: [5, 6, 7, 9], quick: 0.7 },
  /** the foot of the reels over the console's edge: [x of the stage, units under the console's top] */
  foot: [104, 44, 44, 104],
  /** light that runs up a gold hoop: its size, how long, its tail */
  rail: { w: 0.62, h: 3.4, s: 0.42, a: 1, heart: 0.42 },
  /** lines of speed: how many a reel, their size, how much quicker than the reel they fall */
  rush: { n: 8, w: 9, h: 340, wide: 2.6, /** driven harder than this none of them is rose */ gilt: 0.2, v: 105, vary: 0.5, /** so much brighter when the clockwork drives them */ heat: 1.1, /** the ember ones, the gold ones: never white, white lines are the scratches of an old film */ a: 0.42, gold: 0.62, from: 13, to: 26, edge: 30, up: 220 },
  /** Light that runs up the gold between the drums while they run, against the stream, column after column: how wide and long one is (its picture falls: it is turned over), s from one to the next (`climb` in reelsRush.ts; the quick mode), the share of that it is on its way, how much later on the next column, how strong */
  climb: { w: 190, h: 900, quick: 0.3, way: 0.62, lag: 0.19, a: 1, tints: [0xffd27a, 0xffb45a, 0xffe6a8, 0xffb45a, 0xffd27a], from: 9, to: 20 },
  /** The round of a running drum: dark at its top and its foot and a little at its sides (from the arch down: [place, how dark]; `side`) */
  dusk: { a: 0.88, from: 6, to: 14, color: "3,4,30", stops: [[0, 0.86], [0.12, 0.62], [0.3, 0.14], [0.46, 0], [0.62, 0.1], [0.84, 0.6], [1, 0.9]] as readonly (readonly [number, number])[], side: 0.42 },
  /** the spin on a chance won with the gears: how hot the counter that says it burns, how much more gold rushes by, how brightly the lamps stay lit */
  charged: { heat: 0.5, rush: 2.3, wide: 2.2, lamps: 0.34, /** the arch's lamps run in to the counter from both sides: never darker than `low`, rad a s, rad from lamp to lamp */ arch: { low: 0.55, w: 9, step: 1.1 },
    /** the counter's gold edge: its middle, its size, its line from the soft to the sharp ([width, light]), room round it; light runs once round it as the reels are
     *  thrown (`wait` after the press), then it beats between `low` and `a`, the last time (`outS`) as the fourth reel strikes; the light's length and width, shorter in the bends */
    edge: { x: 584.5, y: 266.5, w: 743, h: 129, line: [[24, 0.12], [13, 0.22], [5, 0.9]], pad: 14, wait: 0.12, runS: 0.5, beat: 0.9, a: 0.6, low: 0.18, outS: 0.55, tail: [0.36, 0.7], bend: 0.4, /** it waits for the spin: so soon after it was won, how often light goes round it, how long that takes, its light between and as it goes round */ vow: { wait: 0.4, every: 2.4, runS: 0.95, low: 0.3, a: 0.75 } },
    /** embers that rise off the two ends of the counter's upper edge while the reels run, clear of the digits and of «WIN»: s between two, from where to where beside its middle, how far over it, how they fly */
    ember: { every: 0.055, x: [225, 345], y: 62, v: 170, up: 330, size: 44, sizeMax: 96, life: 0.75, fade: 1.8, sway: 40 } },
  rushStops: [[0, "rgba(255,255,255,0)"], [0.7, "rgba(255,255,255,.75)"], [0.92, "rgba(255,255,255,1)"], [1, "rgba(255,255,255,0)"]] as Stops,

  /** a blow, one reel after another stronger: the gold that shoots up the paper, the flash along the foot, sparks and dust to the sides */
  blow: {
    power: [0.86, 1, 1.18, 1.4], quick: 0.75, /** the quick mode's four blows are one roll, and its last one a chord: every reel flashes with it, each in the light of the symbol in its middle; so strong; units of the quake */ chord: { k: 1.3, quake: 24, row: 1 }, /** the console gives under it: so much of what a press does for a unit of the quake (reelsQuake.ts: 6 to 16) */ give: 0.075, /** the foot of a reel that was waited for: the eye is on the line, not there */ waited: 0.6,
    wash: { h: 1700, a: 0.5, s: 0.5, /** so long it lights up */ inS: 0.05, from: 0.55, stops: [[0, "rgba(255,170,20,0)"], [0.45, "rgba(255,170,30,.28)"], [0.8, "rgba(255,160,20,.75)"], [1, "rgba(255,236,170,1)"]] as Stops },
    line: { w: 3.4, h: 0.8, heart: [3, 0.16], s: 0.38, a: 1 }, star: { k: 1.3, s: 0.24, a: 0.8, turn: 0.4 },
    /** the whole reel flashes: how bright, how long, its colour; then a bar of light runs up it: how high it is, how bright, how long */
    sheet: { a: 1, s: 0.2, tint: 0xcf9aff, quick: 0.6 }, bar: { h: 170, a: 1, s: 0.26, tint: 0xffd070, late: 0.02 },
    streaks: { n: 12, arts: ["rl_fm_streak"], vMin: 900, vMax: 2300, sizeMin: 110, sizeMax: 290, lifeMin: 0.16, lifeMax: 0.34, fade: 6, g: 2600, drag: 2.2, align: true, /** how far from straight up they fly, rad: along the foot, not over the symbols */ out: [0.75, 1.4], side: 0.4 },
    /** beside them glowing sparks, every other one rose */ embers: { n: 10, vMin: 500, vMax: 1700, sizeMin: 34, sizeMax: 92, lifeMin: 0.3, lifeMax: 0.62, fade: 3, g: 3000, drag: 1.4, out: [0.15, 1.1] },
    dust: { n: 7, size: 150, sizeMax: 290, v: 520, up: 110, life: 0.7, fade: 1.8, drag: 3.4, grow: 0.9, a: 0.42, tint: 0xe8cfa0 },
    jolt: { y: 13, s: 0.05 }, /** the clockwork was wound to the top (its heat went over `from`): the reels strike heavier, with so many more sparks in the violet of its storm */ wound: { from: 1.2, jolt: 1.35, dust: 1.45, sparks: 2, tint: 0xb06cff }, lamps: { a: 1, s: 0.55 },
  },
  /** symbols that may make a line: each in a dark jewel box with a gold edge, gold light in it, rays that turn, a leap */
  hope: {
    most: 10, rays: 0.74, turn: 0.9, rayA: 0.95,
    /** The box: a cell's drawing, its corner, what is left of a cell round it, its gold edge: a line in a dark seat with a thread of light on it, a groove, a thin inner line; on each corner a gold leaf
     *  with a ruby (`rl_col_joint`), a tongue of gold to either side of it. `sym`: how much smaller the symbol stands in it */
    box: { w: 292, /** as tall as the cells of this screen, in such steps: its leaves are not squeezed on a low one */ step: 40, r: 8, pad: 10, k: 0.985, from: 0.82, a: 1, sym: 0.955, /** so far under the counter's middle the ones of the first row begin */ lid: 70, seat: { line: 10, color: "rgba(5,2,26,.8)" }, thread: { line: 1.4, color: "rgba(255,244,200,.9)", up: 1.3 }, groove: { line: 5, color: "#1a0a4a" }, inner: { line: 2.2, color: "#c4852a" },
      leaf: { size: 44, in: 3, tongue: { from: 12, to: 74, wide: 5.6, seat: 2 } }, fill: [[0, "#16043a"], [0.5, "#3a0f7c"], [1, "#16043a"]] as Stops, line: 5.5, /** the velvet is deeper at its edges: how far, in how many strokes, how strong */ rim: { far: 60, n: 10, a: 0.09, color: "12,1,34" }, edge: [[0, "#ffd970"], [0.3, "#e0921c"], [0.7, "#8a4a0a"], [1, "#f4b83c"]] as Stops },
    /** the light (games/reels/ember.ts): how big in a cell, its drawing, how square it is, how much it hides, its colours from the edge to the heart */
    ember: { kx: 0.92, ky: 0.9, w: 72, h: 108, round: 2.1, cover: 0.86, stops: [[0, [0, 0, 0]], [0.2, [40, 14, 12]], [0.42, [150, 74, 14]], [0.62, [246, 158, 34]], [0.82, [255, 212, 96]], [1, [255, 244, 190]]] as readonly (readonly [number, readonly [number, number, number]])[] },
    low: 0.62, high: 1, pair: 0.72, pairS: 0.95, rate: 9, inS: 0.12, outS: 0.28, breath: 0.07,
    /** with every beat of the wait the symbol shines in its own colour: how big, how strong at first and at last */ flush: { k: 2.9, a: [0.16, 0.5] },
    leap: { at: 0.07, s: 0.46, up: 58, upMore: 30, /** one in the top row has the counter over it: it comes down so far instead */ down1: 70, k: 0.16, kMore: 0.08, squash: 0.12, down: 0.72, lag: 0.05 }, glint: { k: 1.1, s: 0.34 },
    /** pulse and spotlight dim while two matching high-value symbols wait for the third reel */
    pairBeat: { hz: 4.2, amp: 1, dim: 0.68, dimS: 0.2, clearS: 0.28 },
    /** glow strength on reels 0–1 as a potential gift line builds */
    build: { one: 0.8, two: 1, plain: 0.5 },
  },
  /** Video-orb 3D multi-spin flip into a live blurred video preview plate (`games/reels/peekTease.ts`): card size as share of cell, fallback clapper scale, 3D flip duration & odd half-turns (`spins: 5` = 2.5 full revolutions), pop peak, beat pulse, 2-orb vs 3-orb focus dimming, deep focus night tint, camera zoom, room darken, 4th-reel step-aside (positive = left, negative = inward from left edge), 3-orb gentle trembling excitement, miss shudder + spin-and-fly-away, flip-back */
  peekTease: {
    sizeK: 0.88, badgeK: 0.82, flipS: 0.72, spins: 5, lag: 0.08, peak: 1.08, pulse: 0.035, swell3: 0.04,
    dim2: 0.76, dim3: 1, dimS: 0.22, clearS: 0.26,
    night: { dusk: 0x160a38, dim: 0x261a48 },
    zoom2: 0.024, zoom3: [0.04, 0.068], room2: 0.34, room3: [0.65, 0.92],
    pushX: [-18, 12, 46],
    sparkFan: { angle: -Math.PI * 0.42, spread: 1.15, drag: 1.8 },
    /** when 3 video preview plates are locked and waiting for reel 4: tight, subtle nervous shiver in stage units & rad */
    shiver: { xy: [1.2, 3.2], rot: [0.004, 0.013], hz: 36, hzY: 45, hzR: 29 },
    backS: 0.26,
    miss: { minShow: 0.42, holdS: 0.14, rock: 0.08, s: 0.74, spins: 3, minX: 0.08, vx: 420, vy: -760, g: 520, turn: 0.38, shrink: 0.32, lag: 0.07, backAt: 0.16, backS: 0.24, sparks: 10, sparkV: [280, 820], sparkSize: [38, 86], sparkLife: [0.28, 0.54], sparkFade: 2.8 },
  },

  /** nothing has come: a breath of the lamps runs down from the arch's crown round to the emerald, which answers. How long it is on its way down one of the
   *  two, how long a lamp glows, the emerald's light */
  sigh: { way: 0.24, s: 0.42, a: 0.8, gem: 0.34, gemS: 0.34, /** the ruby's one beat after it (when: reelsEndings.ts): how far it swells, up, back */ again: { k: 1.1, s: 0.08, backS: 0.4 } },

  /** three alike stand and the last reel still runs */
  tense: {
    /** how dark the other reels go; how soon */
    others: 1, hurry: 2.1, /** a tap has cut the wait short: how long it is still, how soon it comes to that */ hastened: { s: 0.6, rate: 14 }, /** after the third blow the three have the eye for so long, then the frame slams on */ after: { s: 0.12, quick: 0.04 },
    /** from so many cells before its place on what comes is in sight: one step up, so quick; then the breath before the drop: how soon, how low the fire and the lamps go */ near: { at: 2.3, s: 0.12, hushS: 0.05, low: 0.4 },
    dimS: 0.3, spotS: 0.35, lead: { s: 0.5, quick: 0.16 }, veil: { a: 0.22, more: 0.48, inS: 0.28, outS: 0.26 },
    /** the painted frame round the reel: the middles of its sides, how far it stands from the arch and the console, how it slams on. In px of its drawing: from side to
     *  side, the bar; the middle of the top bar and of the foot's one, where the sides begin after them; a piece of a side, with how many leaves, how much two of them overlap */
    frame: {
      x: [876, 1150], /** a wide screen's column hides so much of its right side */ post: 24, top: 56, foot: 92, from: 1.35, inS: 0.2, /** it beats with what stands on the line, harder and harder */ beat: 0.045, wide: 433, /** its gold, px of the drawing: how thick a side is and a bar, how far its outer edge is from its middle */ gold: [55.5, 38], edge: [27.5, 17], up: 48, upTo: 111, low: 90, lowTo: 88, piece: 517, leaves: 8, rows: 6, out: 1.1, outY: 1.03, outS: 0.2,
    },
    /** the fire on it: how far the flames reach (units), how quickly they climb, how it swells to the end; at its lighting, at the blow */
    fire: { pad: 150, inner: 130, reach: 30, low: 0.3, more: 1.5, near: 0.6, beat: 0.3, climb: 2.5, faster: 1.8, inS: 0.16, flare: 0.9, flareS: 0.3, tick: 0.3, tickS: 0.22, winS: 0.32, winK: 0.6, missS: 0.22, pulse: 0.0052, run: 9, bolt: 7 },
    /** The last reel steps out to the player: at once `k` nearer as the frame slams on (s, how it swings), then `more` till the end, faster and faster, a hair more as it hangs; the
     *  frame is so much wider and only a little taller; the shadow it throws on its neighbour. It ends with a blow (`hit` nearer, back in s) or drops back (`miss`). */
    step: { k: 0.065, w: 24, damp: 9, more: 0.05, hang: 0.012, tall: 0.1, /** its symbols keep to the middle of the frame, so much smaller than they come nearer; before a wide screen's column they give way so much of what the frame does */ dx: -10, sym: 0.96, post: 0.5, /** it shivers in it: so far at the end, as it hangs, rad a s */ shiver: 4, edge: 3, hz: 190, hit: 0.075, hitS: 0.26, miss: 0.12, shadow: { w: 150, a: 0.75 } },
    /** What stands on the line steps back from the frame as it grows: each reel so far (units), all of them so much smaller: three boxes of one size, a hair of dark between them and before the frame */
    push: { x: [8, 31, 53, 0], k: 0.068 },
    /** the theatre round it goes dark: at once `at` of it, the rest till the end */ room: { tint: 0x5c5896, at: 0.35, inS: 0.3, outS: 0.3 },
    /** with every beat a light runs through the three into the frame: s of its way, a light of it every so much of the way, how high it leaps between two, how big at first and at last, how the frame flares */
    charge: { s: 0.17, step: 0.035, up: 34, size: [90, 190], life: 0.2, fade: 5, tint: 0xffc873, flare: 0.7, flareS: 0.09 },
    /** what it draws out of the three: motes of their light along the line (threads were scratches), into the frame; s from one to the next at first and at last, how far before the frame it leaves them, how far
     *  from the line at the most, how much quicker it gets, how far it bends to the line */
    inhale: { art: "rl_glow", every: [0.06, 0.018], far: [130, 290], off: 70, s: 0.26, pull: 6, bend: 0.75, size: [26, 62], fade: 14 },
    /** what the last reel turns before: its own violet light, from the arch down */
    bed: { stops: [[0, "#05062a"], [0.2, "#150f58"], [0.42, "#3b23b4"], [0.5, "#4a2ed0"], [0.6, "#3820a8"], [0.82, "#140e54"], [1, "#05062a"]] as Stops, /** its dark over the frame */ lid: 0x05062a, inS: 0.14, outS: 0.24 },
    /** the glove that snaps its fingers over it: how long before the reel is let go it comes and it snaps; where its fingers are (x; units from the arch's foot down, or from the console up
     *  when the winner beside it stands high); how big, how it leans in, how far it draws back; the star of the snap */
    glove: { inAt: 0.62, inS: 0.3, snap: 0.17, /** clear of the frame at rest: its light would lie on the silk with a sharp edge */ x: 736, y: 400, low: 345, k: 1.22, /** in its picture: the wrist it turns about, where its fingers meet */ wrist: [0.6, 0.84], grip: [0.73, 0.17], from: [-150, -520], lean: 0.1, turn: -0.3, back: 0.22, /** it trembles as it is drawn back */ shiver: 0.018, kick: 0.3, kickS: 0.16, outS: 0.2, wait: 0.06, /** it has come: the hand is gone with the blow */ quit: 0.09, /** it stands in the night: the fire of the frame falls on it and does not burn it out; the snap lights it so much */ tint: 0xd2c6f6, flash: 0xe2d6ff, /** the star of the snap: only a breath of it over the hand; its fire flashes behind it: how big, units */ star: { k: 2.6, a: 0.2, s: 0.26, ring: 1.7, ringS: 0.28, ringA: 0.6, core: 980, coreS: 0.2 }, /** the frame's lamps flare as it snaps, so much, for so long */ lit: 1.8, litS: 0.05,
      /** or it knocks on the frame instead: how often it is so, s before the reel is let go, how far it reaches, how long one is on its way there and back, how it nods, how big the star is, the jolt */
      rap: { share: 0.33, at: [0.36, 0.17], way: 62, s: 0.1, backS: 0.05, turn: 0.2, star: 0.6, jolt: 5 },
      spits: 12, spit: { arts: ["rl_twinkle", "rl_glow"], vMin: 380, vMax: 1100, sizeMin: 40, sizeMax: 110, lifeMin: 0.2, lifeMax: 0.42, fade: 4, g: 700, drag: 2.4 } },
    sparks: { every: 0.06, more: 2.4, size: 0.42, sizeMax: 0.95, v: 260, vMax: 720, life: 0.55, sway: 60, drag: 0.7 },
    lamps: { hz: 7, faster: 13 }, /** the heart of the wait: how much it swells, s from beat to beat at first and at last, s up, s down; how much of its swell it has at first */ pulse: 0.12, beat: { from: 0.52, to: 0.24, up: 0.085, down: 0.17, low: 0.62, /** how hard the theatre thumps with it at first and at last */ quake: [1.6, 5] }, tail: 1.6,
    /** it was for nothing: the frame goes grey, drops, is gone */ miss: { tint: 0x9c99c8, greyS: 0.07, vx: [30, 260], up: 240, turn: 1.5, g: 3600, fadeAt: 0.24, fadeS: 0.2, jolt: 7, n: 12, bits: { arts: ["rl_glow"], vMin: 200, vMax: 900, sizeMin: 26, sizeMax: 70, lifeMin: 0.25, lifeMax: 0.5, fade: 4, g: 2400, drag: 1.4 } },
    /** the blow that ends it well: a burst, two rings, light over the field, sparks, coins */
    /** [a small win, the greatest] */ win: { flash: [0.5, 0.7], flashS: 0.26, tint: 0x9c7cff, /** the light of what has come, on it */ own: { a: 0.35, s: 0.06, k: 2.6, tint: 0xffe0a0 }, /** so long it lights up */ flashIn: 0.001, /** over the whole field */ flashK: 16.8, /** the rays start as big as the cell, from behind its symbol */ burst: [1, 2.6, 3.4], burstA: [0.42, 0.75], burstS: 0.55, turn: 0.5, /** the rings stay round the reel: the field is not cut out of them */ ring: [0.7, 3.4, 5], ringS: 0.4, lag: 0.08, jolt: [6, 10], streaks: 40, /** the sparks leave so far from the symbol's middle, units, up and down, rad to either side */ over: 190, fan: 1.1,
      hoop: { r: 220, stops: [[0, "rgba(255,150,30,0)"], [0.55, "rgba(255,130,20,.05)"], [0.8, "rgba(255,160,40,.4)"], [0.9, "rgba(255,240,190,.95)"], [0.94, "rgba(255,190,80,.5)"], [1, "rgba(255,120,20,0)"]] as Stops },
      streak: { arts: ["rl_fm_streak"], vMin: 1100, vMax: 2800, sizeMin: 170, sizeMax: 420, lifeMin: 0.2, lifeMax: 0.42, fade: 5, g: 600, drag: 2.6, align: true }, },
  },

  /** What the lamps play (games/reels/lamps.ts), the garland from the arch's crown down to the ruby. The chase (how fast: `lamps` in reelsRush.ts): so many lit of so many, how dark the others are, how soon it comes
   *  and goes; the wait: how dark between two beats, how soon light comes back; a blaze: how soon it is out; the run of light as the theatre has closed: lamps a s, its tail */
  lamps: { chase: { lit: 3, of: 8, soft: 1, base: 0.3, rate: 14, off: 7 }, wait: { low: 0.35, back: 16, /** the arch's eight, one after another: so many in the time of the wait, how dark one is before, how bright between two beats */ fuse: 8.6, out: 0.02, glow: 0.8 }, flare: { s: 0.2 }, run: { v: 34, tail: 2.2, /** the same way back, up to the crown, in so long; each lamp swells so much as it passes, the others go so dark, till so long after it has come */ riseS: 0.5, grow: 0.9, aside: 0.8, asideS: 0.2 } },
} as const, home.spin);

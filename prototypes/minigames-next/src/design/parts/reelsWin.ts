// The look of an ordinary win on the lines of «Барабаны» (games/reels/win/, line.ts, counter.ts, flock.ts): the beam that strikes the winners
// one after another, how each of the eight symbols lives while the sum counts, the frame of a winning place, what pours into the counter.
// Units of the stage 1170 wide, times in s, turns in rad.
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";
export const winLook = /* @__PURE__ */ skinned({
  colors: { gold: 0xffb43c, warm: 0xffd98a, amber: 0xff8f2a, rose: 0xff9a78, white: 0xffffff },
  /** the light of each symbol's win, and the velvet it stands on in its frame: always another hue than its own, so that it is clear of it */
  hues: {
    seven: { light: 0xff2e4d, velvet: 0xb070ff }, horse: { light: 0xffc04a, velvet: 0x8a6cff }, bird: { light: 0xb45cff, velvet: 0x7a8cff }, gram: { light: 0x35e0ff, velvet: 0x6a7cff },
    fan: { light: 0xffe2b0, velvet: 0xc058ff }, key: { light: 0x4f9cff, velvet: 0x9a68ff }, masks: { light: 0x2be38a, velvet: 0x7a5cff }, rose: { light: 0xff5fae, velvet: 0x7c60ff },
  },
  /** the losers and the drums while the win stands: dimmed, but still jewels; how much of the winner's light the drums take; what is `dark` in a line shown alone; how far apart (a share of the change) the cells
   *  near the winners and the far ones go dark and light up again */
  dusk: { dim: 0xb2aede, ground: 0x8884c0, hue: 0.22, dark: 0x8c86b4, spread: 0.7 },
  /** three steps of an ordinary win: from so many stars on; the blow of all (units of the quake), how much of the room's light, how many coins a winner throws, whether they vanish and come back */
  tiers: [
    { from: 0, quake: 8, room: 0.6, coins: 1, sparks: 4, trick: false }, { from: 21, quake: 14, room: 0.85, coins: 2, sparks: 6, trick: false }, { from: 100, quake: 26, room: 1, coins: 4, sparks: 9, trick: true },
  ],
  /** The room lit by the blow: a light of the winner's colour and gold round the heart of the win, violet over the whole field, rays that turn. `flash`: so bright at once (`inS`), then `rest` (`s`), breathing by `breath`; they open out of
   *  the middle in `openS`; how it goes out: at once, after the show */
  room: {
    /** how much deeper than the winners' own colour it is */ deep: 0.75,
    heart: { w: 1500, h: 1000, a: [1, 0.88], gold: 0.2 }, wide: { w: 2900, h: 3000, a: [1, 0.62], tint: 0x7a2cff, hue: 0.18 },
    /** it begins so far on: the hit-stop holds a lit room */ at: 0.045, inS: 0.033, s: 0.34, openS: 0.24, from: 0.22, breath: 0.12, hz: 5.4, outS: 0.18, sinkS: 0.75, moveS: 0.22,
    rays: { n: 18, turn: 0.32, a: [1, 0.62], len: [900, 1800], w: [40, 150], sway: 0.16, hz: 1.9, from: 60, tint: 0.12, steps: 5 },
    wave: { from: 0.4, to: 15, s: 0.6, a: 0.85 },
    /** how much more the lamps burn while it stands */ lamps: 0.42,
  },
  /** the small pictures of light (games/reels/win/lights.ts): they carry light and hardly any cover, so they are added to the picture in the plain blend, in one call with the symbols. Each: its place on their sheet, px; `cover`: how much of its light hides what is behind it */
  sheet: {
    w: 256, h: 392,
    at: { soft: [0, 0, 128, 128], warm: [0, 264, 128, 128], hoop: [128, 0, 128, 128], card: [0, 128, 96, 128], ray: [96, 128, 32, 128], body: [128, 128, 128, 40], core: [128, 168, 128, 24], comet: [128, 192, 128, 24], blade: [128, 216, 128, 24] },
    /** the soft light once more, but it hides the cloth behind it: gold on navy would be a grey rose */ warm: { cover: 0.95 },
    hoop: { r: 0.86, line: 0.035, glow: 0.2, a: 0.42 }, card: { inner: [0.56, 0.62], round: 0.16, pow: 2.1 }, ray: { pow: 1.6, fall: 1.35, rise: 0.05 },
    /** the ribbon: its light runs in waves along it, `turns` in one picture; how wide its body is in it, how much violet its edge */
    body: { cover: 0.12, pow: 2.3, tube: 0.3, low: 0.62, edge: [0.72, 0.5, 1] }, core: { cover: 0.7, tube: 0.5, low: 0.45 }, comet: { pow: 2.4, head: 0.94, cover: 0.25 },
  },
  /** several lines on a board nobody spins: they stand together so long, then each of them alone, then together again; how quickly the others go into the dark; its winners begin their dance anew, one after another */
  tour: { all: 0.4, each: 1.3, last: 0.7, s: 0.2, lag: 0.06, /** the one that is alone comes nearer */ k: 0.07 },
  /** after a big win the winners come back to stand in their frames, all together and without a blow: when their own small dance begins, s; past which moment of a strike they stand */
  recall: { still: 1.7, past: 1.2 },
  /** how strong a win is: `least` for the smallest, 1 from `full` stars on; a prize that is not stars */
  power: { /** from here on its blow is a heavy one in the hand */ heavy: 0.8, least: 0.45, from: 5, full: 250, prize: 0.8, bend: 1.5 },
  /** when the beam strikes the 1st, 2nd .. symbol, s after the last reel has struck; the lines after the first run beside it, each `next` later; the blow of all of them together after the last strike (a big
   *  win's own show, a quick mode: so much of the time); when the count begins, s after that blow; how soon the light of a win goes out when a spin takes it away */
  beat: { hits: [0.07, 0.15, 0.23, 0.3], next: 0.1, all: 0.12, count: 0.06, big: 0.3, quick: 0.55, offS: 0.16, /** a tap while the beam runs: all are struck now, their blow comes so soon after */ rush: 0.06 },
  /** a struck symbol turns over like a card: it is edge on after `s`, comes back in its frame in `openS`, too wide at first (`over`); how much it leans as it turns; the white edge of light it has then */
  flip: { s: 0.075, openS: 0.21, over: 3, skew: 0.2, blade: { w: 56, h: 600, s: 0.14, a: 1 } },
  /** the trick of a great win: they shrink to nothing, for a breath there is nothing, they fall back from over the player's head, all at once, and give under the blow. The ring and the lights each leaves; how low the lamps go meanwhile */
  trick: { outS: 0.1, back: 2, gapS: 0.13, inS: 0.11, from: 1.5, pow: 2.6, squash: 0.16, damp: 9, hz: 26, tint: 0xb45cff, ring: { from: 0.5, to: 2.7, s: 0.4, a: 1 }, sparks: 6, lamps: 0.9 },
  /** nobody spins on: the light runs out along the line, the cards turn back one after another, the room sinks */
  rest: { lineS: 0.42, wait: 0.16, lag: 0.075, s: 0.26, dawn: 0.8 },
  /** how long the sum counts: the smallest and the full win, its length says how big it is (`bend`: the small ones stay short); how long it stands then */
  count: { least: 0.42, full: 1.1, bend: 1.5, hold: 0.4, /** after a tap */ rush: 0.1, /** it runs up faster and faster to so much of the sum, holds its breath, and the last number falls */ hang: { at: 0.96, s: 0.1 }, /** the quick mode: so much of the count, of the stand */ quick: 0.45, quickHold: 0.25 },
  /** the eye comes a little nearer at the blow of all */
  camera: { k: 0.018, s: 0.6 },
  /** the way of a symbol out to the player: thrown out by the strike, how near it stays; the hop of all of them; the shadow it leaves */
  jump: { /** the ones at the field's edges step in, those under the arch step down */ in: { x: 16, y: 24 }, upS: 0.07, top: 1.42, near: 1.06, hz: 15, damp: 7.5, hop: 30, all: 0.16, allS: 0.42, liveS: 0.35, give: 0.07, giveS: 0.16,
    shadow: { k: 2.3, flat: 0.52, y: 0.4, a: 0.75, tint: 0x0c0220, up: 24 } },
  /** the light round a winner's card, at the strike and then; the turning burst behind it */
  halo: { glow: { w: 1.72, h: 1.5, a: 0.55, hit: 1, hitS: 0.4, breath: 0.16, hz: 5.2 }, burst: { from: 0.35, k: 0.7, over: 0.5, a: 0.72, inS: 0.16, turn: 0.55, breath: 0.06, hz: 6.6, /** how much of its colour is the symbol's light, how much white */ tint: 0.45 } },
  /** a blow: the ring that runs out, the lights that fly */
  hoop: { from: 1, to: 5.4, s: 0.42, a: 0.95 },
  shock: { r: 190, stops: [[0, "rgba(255,190,90,0)"], [0.55, "rgba(255,170,60,.03)"], [0.8, "rgba(255,180,70,.22)"], [0.9, "rgba(255,226,150,.8)"], [0.93, "rgba(255,246,214,.95)"], [0.96, "rgba(255,190,90,.35)"], [1, "rgba(255,150,40,0)"]] as readonly (readonly [number, string])[] },
  streak: { arts: ["rl_fm_streak"], vMin: 800, vMax: 2100, sizeMin: 110, sizeMax: 290, lifeMin: 0.22, lifeMax: 0.46, fade: 5.5, g: 0, drag: 3.2, align: true },
  /** the lights at a number's two ends: how far up and down they spread */
  fan: 0.7,
  streaks: { hit: 9, beat: 3 },
  glint: { size: 34, grow: 5.5, life: 0.4, fade: 4, turn: 3 },
  /** a blow runs through the neighbours: each is thrown away from it and swings back */
  wave: { push: 46, all: 60, turn: 0.0026, speed: 2600, reach: 900, hz: 16, damp: 6.2, most: 6 },
  /** light that runs over a symbol's own picture: strips one in another, the way across; the flash of a strike */
  gleam: { strips: 6, rows: 9, half: 46, lean: 0.42, a: 0.3, s: 0.62, every: 1.55, flash: 0.13, flashS: 0.26 },
  /** the painted frame of a winning place; the lights that run round it, each a comet with a tail, and the rubies that flash as one goes by */
  frame: { w: 0.99, h: 0.985, /** over so many winners each has one comet only */ few: 6, from: 1.22, s: 0.26, over: 2.4, inset: 13, /** in px of its drawing: a ruby with its bar, a crest with its bars */ corner: [128, 170],
    comet: { n: 2, points: 26, tail: 0.3, turns: 0.42, w: 44, a: 1, tint: 0xffe6b0, hit: 1.6 }, ruby: { size: 118, a: 0.85, tint: 0xff4a62, far: 90, star: 1.05, inset: 27 },
    /** the velvet in it: white here, each win dyes it; its edge stays navy */
    panel: { w: 292, h: 443, r: 40, a: 0.98, stops: [[0, "rgba(176,156,232,1)"], [0.3, "rgba(122,96,198,1)"], [0.62, "rgba(58,38,134,1)"], [0.86, "rgba(24,14,72,1)"], [1, "rgba(12,6,46,1)"]] as readonly (readonly [number, string])[] } },
  /** it turns over into what was won: when after the blow of all, the next one's lag */
  prize: { at: 0.1, lag: 0.07, s: 0.42, turns: 3, grow: 0.3, edge: 0.04, beat: 0.035, sway: 0.075, hz: 5.2, liveS: 0.6, streaks: 7, art: { video: "rl_video", sale: "rl_tag" } },
  /** what a symbol that has become a prize leaves in its place: its shape in star dust, `hold` (a share of `s`) whole, then it rises apart; under it a faint light of its picture */
  trace: { s: 1.05, inS: 0.07, hold: 0.45, lag: 0.05, ghost: { tint: 0x9d7dff, a: 0.95, grow: 1.05, off: 0.72 },
    dust: { art: "rl_glow", star: "fx_glint", /** every so many a small star, not a grain */ starEvery: 5, tints: [0xffffff, 0xcdb8ff, 0xffe2a0, 0xb79aff], size: 14, sizeMax: 36, starSize: 26, starMax: 52, vary: 0.618, late: 0.72, out: 0.1, up: 90, sway: 14, turn: 1.6, flash: 0.8, flashS: 0.24, twinkle: 0.45, hz: 2.6 } },
  /** the grid a symbol's picture is bent on */
  grid: { x: 12, y: 14 },
  /** how each symbol lives; `s`: its beat, `at`: where in it the blow falls (a share) */
  acts: {
    /** jumps and slams, its gems glitter */
    seven: { s: 1.2, at: 0.42, up: 0.26, fall: 0.3, hop: 62, lean: -0.15, grow: 0.07, squash: 0.15, damp: 8, hz: 24, jelly: 0.16, foot: 125,
      gems: [[-112, -118], [-60, -128], [10, -122], [78, -128], [122, -118], [104, -70], [60, 10], [28, 80], [14, 126], [-50, 126], [-104, 122], [-84, 60], [-40, -8], [-104, -52]] },
    /** flutters three times about its ruby, then opens wide; the tassel swings */
    fan: { s: 1.45, at: 0.66, beats: 3, shut: 0.36, wide: 0.07, pivot: [-1, 45], soft: 26, ripple: 0.045, rippleK: 7, rippleHz: 11, tilt: 0.12, lift: 12, tassel: 26, tasselHz: 7.5, stretch: 0.05 },
    /** its horn swells with the beat, the box gives under it, sound runs out of it */
    gram: { s: 0.5, at: 0, horn: [-39, -52], r: 84, soft: 0.62, swell: 0.21, weak: 0.55, damp: 5.2, squash: 0.09, floor: 146, tilt: 0.05, twist: 0.1, hoop: { from: 0.3, to: 1.15, s: 0.5, a: 0.8 } },
    /** gallops up and down its pole */
    horse: { s: 0.8, at: 0.75, rise: 29, rock: 0.12, legs: 16, /** the legs part here: nearer to the pole they swing less, so that it does not tear the hoof behind it */ split: 80, legY: 40, tail: 28, tailX: -60, head: 11, pole: 1.5, low: 0.76, hoof: [-20, 150] },
    /** turns about its own shaft like in a lock, clicks, its star flashes */
    key: { s: 1.25, at: 0.62, from: 0.12, axis: [0.617, -0.787], off: -10.7, thin: 0.2, back: 0.14, kick: 0.13, damp: 7, hz: 19, star: [50, -81], bob: 10 },
    /** opens and closes under the glass in its own light, petals of light fall */
    rose: { s: 1.5, at: 0.3, mid: [0, -63], r: 62, soft: 34, swell: 0.17, swirl: 0.17, breath: 0.02, bob: 7, petals: 5 },
    /** the merry one comes forward, then the sad one */
    masks: { s: 1.3, at: 0.12, merry: [-63.7, -10.2], sad: [54, 6], r: 92, soft: 60, grow: 0.24, tilt: 0.16, out: 17, up: 9, ribbon: 8, ribbonK: 0.03, ribbonHz: 7, sway: 0.06 },
    /** sings: the beak trills, the wing beats, the tail keeps time */
    bird: { s: 1.15, at: 0.16, trill: 6, sing: 0.7, beak: 0.58, neck: 0.32, nod: 0.13, wing: -1.25, flaps: 5, tail: -0.3, hop: 62, tilt: 0.14, gears: 1.1, mouth: [-128, -100] },
  },
  petal: { v: 260, up: 210, g: 330, drag: 1.5, size: 34, sizeMax: 58, life: 1.8, fade: 1.6, sway: 90, flip: 2.4, flipMax: 5, tints: [0xffffff, 0xffd9b0, 0xffc8c0] },
  roseGlow: { k: 1.75, a: 0.75 }, keyGlow: { k: 2.2, a: 1, s: 0.34 },
  notes: { n: 2, vx: -330, vy: -520, g: 520, size: 30, sizeMax: 52, life: 0.75 },
  /** the link of a line's winners: one ribbon of light through the middles of their cells, gently bent: a wide glow in their colour, a bright heart, two thin threads wound about it; waves of light run along it */
  line: {
    points: 120, past: 30, /** how far the bend reaches from cell to cell, a share of the way */ bend: 0.5, runOff: 0.1,
    glow: { w: 150, a: 0.95 }, core: { w: 26, tint: 0xfff0d0, a: 1 }, strand: { w: 16, amp: 24, k: 0.17, k2: 0.29, hz: 9, hz2: 7, swell: 0.6 },
    /** it hangs and sways a little */ sway: { y: 7, k: 0.09, hz: 3.2 },
    /** how fast the waves run, pictures a second; so many pictures lie on it */ run: 0.9, tiles: 3.2,
    /** narrower behind a symbol, so that it is clear of it; how far from its middle */ neck: { k: 0.3, from: 70, to: 225 },
    beat: { low: 0.86, amp: 0.14, w: 7 }, swell: { k: 1.1, s: 0.4 }, /** in the breath of the trick it nearly goes out */ calm: 0.06, calmS: 0.04, /** it goes and comes as another line is shown */ hideS: 0.14, head: { k: 2.5, burst: 0.5, spin: 9, offS: 0.2, tail: 0.95, tailH: 1.5 },
    /** the second and the third line's light: so much whiter, so that two of one symbol are told apart */ paler: [0, 0.35, 0.6],
    /** lightning that jumps from a strike */
    fork: { n: 5, points: 9, len: [120, 260], w: 40, s: 0.26, jag: 26, hz: 26, most: 4 },
  },
  /** what flies: out of the winners into the counter while it counts, then to the wallet; the light under each */
  pour: { every: 0.052, least: 8, most: 26, s: 0.52, lift: [120, 260], side: 130, rush: 1.65, k: 0.86, end: 0.3, born: 0.42, thin: 2, spin: 4, flip: 11, coin: 88, /** the size its star is drawn at once, px of the screen */ star: 36, coins: 2, from: 128, /** of the first one's way the count waits so much, the smallest win and the full one */ lead: [0.34, 0.62], tail: 0.9, tailH: 1.3, tailA: 0.9, /** they fall in at the plate's two ends, never over its digits: how far from its middle, how far that varies */ endX: 265, vary: 50, fast: 3, /** they leave over so long at least */ leaveS: 0.12 },
  home: { /** the sum is read first */ wait: 0.1, /** from so many stars won: how many fly, how big, how close one behind another */ by: [[0, 7, 0.95, 0.07], [100, 13, 1.05, 0.058], [500, 17, 1.1, 0.052], [1000, 20, 1.15, 0.048]], s: 0.66, /** they leave at the two ends of the counter's plate, so far from its middle, and sweep down over the field in two arcs that meet in the wallet; where these bend (`edge`, `under`) */ aside: 300, low: 30, edge: [40, 1020], vary: 220, under: [420, 900], bow: 330, k: 1, /** the light behind each */ tail: 1.25, tailH: 1.7, tailA: 0.95, /** they differ in size by so much */ differ: 0.18, end: 0.66, born: 0.12, thin: 2, spread: 26, rush: 1.25, sparks: { n: 3, size: 0.42, v: 380 } },
  flock: { pool: 44 },
  /** the counter: warmer and warmer as it counts, a knock at each star, the last blow */
  counter: {
    /** while the sum stands on the field the counter is empty and its wheels turn so much slower than in a count */ idle: 0.4,
    knock: { k: 0.05, s: 0.13, sparks: { n: 1, size: 0.55, v: 230 } }, heat: { tint: 0xffffff, tile: 0xffd98c, kx: 6.8, ky: 2.7, a: 0.3, low: 0.3, inS: 0.25, outS: 0.7, color: 0xff9a2e },
    last: { /** units of the quake */ quake: 7, /** the ring runs out only of a win as strong as this: it says how big the prize is */ ring: 1, punch: 1.16, /** its coins jump out of the plate's two ends */ side: 270, burst: { a: 0.3, k: 1.9, s: 0.62, turn: 0.5 }, hoop: { /** round the digits, not across them */ from: 1.25, to: 3, s: 0.55 }, streaks: 12, coins: 8, power: 0.62 },
  },
  /** the arch's lamps blaze at the blows and go out softly */
  lamps: { hit: 0.35, all: 0.8, last: 1, fade: 1.9 },
  coin: { /** they jump out from round a symbol, not all out of its middle */ ring: 120, /** a blow throws them up to here at most: the counter's digits stay clear */ ceil: 400, /** out of a number's ends they go almost straight up: clear of the back arrow */ fan: 0.3, spread: 1.35, v: 620, vMax: 1450, g: 2300, drag: 0.4, flip: 7, flipMax: 15, size: 46, sizeMax: 92, life: 1.4, fade: 4 },
  wallet: { glow: { size: 250, grow: 0.9, life: 0.2, fade: 5, alpha: 0.12 }, leap: 0.3, leapS: 0.26 },
} as const, home.win);

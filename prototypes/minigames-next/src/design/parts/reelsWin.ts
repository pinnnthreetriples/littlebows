// The look of an ordinary win on the lines of «Барабаны» (games/reels/win/, line.ts, counter.ts, flock.ts): the beam that strikes the winners
// one after another, how each of the eight symbols lives while the sum counts, the frame of a winning place, what pours into the counter.
// Units of the stage 1170 wide, times in s, turns in rad.
import { skinned } from "../reelsSkin";
import type { Sym } from "./reels";
import { home } from "./reelsHome";
export const winLook = /* @__PURE__ */ skinned({
  colors: { gold: 0xffb43c, warm: 0xffd98a, amber: 0xff8f2a, rose: 0xff9a78, white: 0xffffff },
  /** The light of each symbol's win; the velvet it stands on in its frame: always another hue than its own, so that it is clear of it; what lies nearest to the winners on the cloth (`heart`) and far from them (`far`);
   *  `shine`: the light that runs over the symbol itself: it wakes its stones and leaves its gold as it is;
   *  `gold`: the tone of its frame, quieter than its own gold; `ring`: the light that runs out of a blow, added to a violet cloth */
  hues: {
    seven: { light: 0xfa1a2e, velvet: 0x5c2468, heart: 0xb80a26, far: 0x4a0e52, shine: 0xff2038, gold: 0xdcb092, ring: 0xff6418 }, horse: { light: 0xffb43c, velvet: 0x7a5cff, heart: 0xffffff, far: 0x1e1066, shine: 0xffb450, gold: 0xe2c0a4, ring: 0xffb43c },
    hat: { light: 0xa64cff, velvet: 0x5a78e0, heart: 0x7a1ee0, far: 0x3a1ab0, shine: 0xb070ff, gold: 0xf4dcd0, ring: 0xa64cff }, orb: { light: 0x1fd2ff, velvet: 0x5a50d8, heart: 0x0784b8, far: 0x1c3cb0, shine: 0x40c8ff, gold: 0xf0d8c8, ring: 0x1fd2ff },
    cards: { light: 0xff6a40, velvet: 0x8a2cc8, heart: 0xff5a96, far: 0x1e1066, shine: 0xb07840, gold: 0xe4c4b0, ring: 0xff7a50 }, watch: { light: 0x3f8cff, velvet: 0x7a50e0, heart: 0x1450d0, far: 0x2a28b0, shine: 0x5090ff, gold: 0xf0d8c8, ring: 0x3f8cff },
    jester: { light: 0x1fd67c, velvet: 0x6a48e0, heart: 0x0a8a4c, far: 0x1a4c90, shine: 0x50e090, gold: 0xf0d8c0, ring: 0x1fd67c }, heart: { light: 0xff4a9c, velvet: 0x5a48d8, heart: 0xc01468, far: 0x6a1a9c, shine: 0xff60a8, gold: 0xf0d0c4, ring: 0xff4a9c },
  },
  /** Gold light laid over violet is a grey rose. So these wins are lit by a fire that is gold only in its heart and ruby at its edge, near the winners alone: how much of the light's size, how much of it the drums take, how thin its rays are */
  gilt: { of: ["horse", "cards"] as readonly Sym[], /** from so many stars on every win is lit by it, whatever its symbol is, and the more it brings the greater the fire: at the first of these sums and at the second */ sum: [100, 500], more: [1.2, 1.75], size: 0.9, dusk: 0.03, thin: 1.35, /** how bright a ray of it is: gold only inside */ ray: 1.15, rays: 0.8, /** how small the fire of the smallest win is; when the stars fly; from what is left of it on it goes out */ least: 0.5, aside: 0.72, /** it draws in to so little as it ends */ point: 0.1, fade: 0.25, /** its rays begin where it is red already: on its gold their dark edge would be drawn as with a pen */ from: 260 },
  /** the losers and the drums while the win stands: dimmed, but still jewels; how much of the winner's light the drums take; what is `dark` in a line shown alone; how far apart (a share of the change) the cells
   *  near the winners and the far ones go dark and light up again */
  dusk: { dim: 0x6e60a0, ground: 0x7470b4, hue: 0.16, dark: 0x6e60a0, /** a winner a word stands over steps back so far: so much of its light is left */ under: 0.3, spread: 0.7, /** they step back at once, s */ s: 0.16, /** the blow of the sum lights them all for a moment; the far ones less, so much a unit of the way */ blow: 0xe4dcff, far: 0.0004 },
  /** three steps of an ordinary win: from so many stars on; the blow of all (units of the quake), how much of the room's light, how many coins a winner throws, whether they vanish and come back */
  tiers: [
    { from: 0, quake: 8, room: 0.6, coins: 1, sparks: 4, trick: false }, { from: 21, quake: 14, room: 0.85, coins: 2, sparks: 6, trick: false }, { from: 100, quake: 28, room: 1, coins: 7, sparks: 13, trick: true },
  ],
  /** The room lit by the blow: a light of the winner's colour and gold round the heart of the win, violet over the whole field, rays that turn. `flash`: so bright at once (`inS`), then `rest` (`s`), breathing by `breath`; they open out of
   *  the middle in `openS`; how it goes out: at once, after the show */
  room: {
    /** how much deeper than the winners' own colour it is */ deep: 0.75,
    heart: { w: 1700, h: 1050, a: [1, 0.86] }, wide: { w: 2900, h: 3000, a: [1, 0.7] },
    /** it begins so far on: the hit-stop holds a lit room */ at: 0.045, inS: 0.033, s: 0.34, openS: 0.24, from: 0.22, breath: 0.12, hz: 5.4, outS: 0.18, /** it is gone with the last card that turns back, in the quick mode with all of them at once; under a prize it goes slower */ sinkS: 0.4, quickS: 0.23, handS: 0.75, moveS: 0.22,
    rays: { n: 18, turn: 0.32, a: [1, 0.62], len: [900, 1800], w: [40, 150], sway: 0.16, hz: 1.9, from: 60, tint: 0.12, steps: 5, /** a phone that may have fewer rays than this shows every second one */ full: 3 },
    wave: { from: 0.4, to: 15, s: 0.6, a: 0.85 },
    /** how much more the lamps burn while it stands */ lamps: 0.42, /** the won stars fly: the eye is to follow them. So much of it is left, so soon */ aside: 0.4, asideS: 0.1, /** it goes with the sum so quickly; the blow of the sum throws its rays so much farther */ goS: 0.04, throw: 0.25,
  },
  /** the small pictures of light (games/reels/win/lights.ts): they carry light and hardly any cover, so they are added to the picture in the plain blend, in one call with the symbols. Each: its place on their sheet, px; `cover`: how much of its light hides what is behind it */
  sheet: {
    w: 288, h: 392,
    at: { soft: [0, 0, 128, 128], warm: [0, 264, 128, 128], fire: [128, 264, 128, 128], flame: [256, 0, 32, 128], hoop: [128, 0, 128, 128], card: [0, 128, 96, 128], ray: [96, 128, 32, 128], body: [128, 128, 128, 40], core: [128, 168, 128, 24], comet: [128, 192, 128, 24], blade: [128, 216, 128, 24] },
    /** the soft light once more, but it hides the cloth behind it: gold on navy would be a grey rose */ warm: { cover: 0.95 },
    /** the fire and its ray: how bright a point is: its colour as it lies on the cloth, how much of the cloth it hides */
    ramp: [[0, 0, 0, 0, 0], [0.12, 58, 4, 40, 0.3], [0.3, 142, 16, 44, 0.66], [0.52, 214, 70, 20, 0.9], [0.76, 244, 132, 26, 0.96], [1, 255, 184, 64, 0.98]] as readonly (readonly [number, number, number, number, number])[],
    /** what stands round a winner and the rays hide the cloth too: ruby light on blue would be a pink one */
    hoop: { r: 0.86, line: 0.035, glow: 0.2, a: 0.42 }, card: { inner: [0.56, 0.62], round: 0.16, pow: 2.1, cover: 0.9 }, ray: { pow: 1.6, fall: 1.35, rise: 0.05, cover: 0.6, /** the fire's ray: from so bright on it begins to hide the cloth, from there on it does */ edge: [0.25, 0.8] },
    /** the ribbon: its light runs in waves along it, `turns` in one picture; how wide its body is in it, how much violet its edge */
    body: { cover: 0.8, pow: 2.3, tube: 0.3, low: 0.62, edge: [0.8, 0.55, 0.8] }, core: { cover: 0.7, tube: 0.5, low: 0.45 }, comet: { pow: 2.4, head: 0.94, cover: 0.25 },
  },
  /** several lines on a board nobody spins: they stand together so long, then each of them alone, then together again; how quickly the others go into the dark; its winners begin their dance anew, one after another */
  tour: { all: 0.4, each: 1.45, last: 0.7, s: 0.2, lag: 0.06, /** the one that is alone comes nearer */ k: 0.07 },
  /** after a big win the winners come back to stand in their frames, all together and without a blow: when their own small dance begins, s; past which moment of a strike they stand */
  recall: { still: 1.7, past: 1.2 },
  /** how strong a win is: `least` for the smallest, 1 from `full` stars on; a prize that is not stars */
  power: { /** from here on its blow is a heavy one in the hand */ heavy: 0.8, least: 0.45, from: 5, full: 250, prize: 0.8, bend: 1.5 },
  /** when the beam strikes the 1st, 2nd .. symbol, s after the last reel has struck; the lines after the first run beside it, each `next` later; the blow of all of them together after the last strike (a big
   *  win's own show, a quick mode: so much of the time); when the count begins, s after that blow; how soon the light of a win goes out when a spin takes it away */
  beat: { hits: [0.07, 0.15, 0.23, 0.3], next: 0.1, all: 0.12, count: 0.06, big: 0.3, quick: 0.55, /** and the winners' own acts are so much quicker then: their blow falls before they turn back */ act: 1.7, offS: 0.16, /** a tap while the beam runs: all are struck now, their blow comes so soon after */ rush: 0.06 },
  /** a struck symbol turns over like a card: it is edge on after `s`, comes back in its frame in `openS`, too wide at first (`over`); how much it leans as it turns; the white edge of light it has then */
  flip: { s: 0.075, /** no narrower than this */ edge: 0.14, openS: 0.21, over: 3, skew: 0.2, blade: { w: 56, h: 600, s: 0.14, a: 1 } },
  /** Before a big win's show the line has its moment: one after another from the left (`lag`) the winners rise and hang over the player, the light holds its breath (`hush` s), and all of them slam at once, `slam` s after their first blow; it is seen `after`
   *  s before the lights go out. The first blow, the slam: units of the quake */
  grand: { lag: 0.05, slam: 0.58, fall: 0.11, hush: 0.14, /** hanging they come nearer still and tremble: units, rad a s */ nigh: 0.09, shake: 4, hz: 92, after: 0.2, quake: [15, 27], sparks: 10, lamps: 1 },
  /** the trick of a great win: they shrink to nothing, for a breath there is nothing, they fall back from over the player's head, all at once, and give under the blow. The ring and the lights each leaves; how low the lamps go meanwhile */
  trick: { outS: 0.1, back: 2, gapS: 0.13, inS: 0.11, from: 1.5, pow: 2.6, squash: 0.16, damp: 9, hz: 26, tint: 0xb45cff, ring: { from: 0.5, to: 2.7, s: 0.4, a: 1 }, sparks: 6, lamps: 0.9 },
  /** a good win's crown: they leap together, hang (`top` of the way), and slam: how high, how much nearer, how they give; the quake of it. Two fountains of coins out of the lower corners: how many each, one so much after another; how fast */
  leap: { up: 64, /** so much of it in the top row, under the arch */ low: 0.2, s: 0.36, top: 0.56, k: 0.13, squash: 0.13, damp: 11, hz: 30, /** they set off so long after the word has struck; the word's own blow, then theirs, its echo */ lag: 0.04, word: 18, quake: 11, sparks: 5 },
  fountain: { n: 20, x: 30, under: 70, lag: 0.011, vx: 90, vxMax: 760, v: 1650, vMax: 2700, size: 52, sizeMax: 104, life: 1.7 },
  /** nobody spins on: the light runs out along the line, the cards turn back one after another, the room sinks */
  rest: { lineS: 0.34, wait: 0.02, lag: 0.045, s: 0.2, /** in the quick mode all at once, so soon */ quick: 0.14, dawn: 0.8 },
  /** how long the sum still runs up after a tap, s (its own time: reelsTally.ts) */
  count: { rush: 0.1 },
  /** the eye comes a little nearer at the blow of all */
  camera: { k: 0.018, s: 0.6 },
  /** the way of a symbol out to the player: thrown out by the strike, how near it stays; the hop of all of them; the shadow it leaves */
  jump: { /** the ones at the field's edges step in, those under the arch step down; the console hides so much of the last row: their frames are so much shorter */ in: { x: 6, y: 24, cut: 42, /** and the counter so much of the first one: their frames begin here, units of the stage */ cap: 342, /** where a wide screen's columns stand before the field: the outer frames leave them so much */ post: 24 }, upS: 0.07, top: 1.42, near: 1.06, /** no wider than this, units: its frame stays whole; of so many winners that they stand side by side each leaps so much less */ room: 272, crowd: 0.4, hz: 15, damp: 7.5, hop: 30, all: 0.16, allS: 0.42, give: 0.07, giveS: 0.16,
    shadow: { k: 2.3, flat: 0.52, y: 0.4, a: 0.75, tint: 0x0c0220, up: 24 } },
  /** the light round a winner's card, at the strike and then; the turning burst behind it */
  halo: { glow: { w: 1.72, h: 1.5, a: 0.55, /** many winners stand side by side: their lights run together: so much of each */ crowd: 0.5, /** round a gold win it is red-orange, close and thin: amber on violet is a grey brown */ gilt: { tint: 0xff5a14, w: 1.4, h: 1.28, a: 0.6 }, hit: 1, hitS: 0.4, breath: 0.16, hz: 5.2 }, burst: { from: 0.35, k: 0.7, over: 0.5, a: 0.72, inS: 0.16, turn: 0.55, breath: 0.06, hz: 6.6, /** how much of its colour is the symbol's light, how much white */ tint: 0.45 } },
  /** a blow: the ring that runs out, the lights that fly */
  hoop: { from: 1, to: 5.4, s: 0.42, a: 0.95 },
  shock: { r: 190, stops: [[0, "rgba(255,190,90,0)"], [0.55, "rgba(255,170,60,.03)"], [0.8, "rgba(255,180,70,.22)"], [0.9, "rgba(255,226,150,.8)"], [0.93, "rgba(255,246,214,.95)"], [0.96, "rgba(255,190,90,.35)"], [1, "rgba(255,150,40,0)"]] as readonly (readonly [number, string])[] },
  streak: { arts: ["rl_fm_streak"], vMin: 800, vMax: 2100, sizeMin: 110, sizeMax: 290, lifeMin: 0.22, lifeMax: 0.46, fade: 5.5, g: 0, drag: 3.2, align: true },
  /** the lights at a number's two ends: how far up and down they spread */
  fan: 0.7,
  streaks: { hit: 9, beat: 3, /** they start at the frame's edge and fly away from it, up or down, rad to either side: the figure stays clear */ fan: 1.15, edge: 0.94 },
  glint: { size: 34, grow: 5.5, life: 0.4, fade: 4, turn: 3 },
  /** a blow runs through the neighbours: each is thrown away from it and swings back */
  wave: { push: 46, all: 60, turn: 0.0026, speed: 2600, reach: 900, hz: 16, damp: 6.2, most: 6 },
  /** light that runs over a symbol's own picture: strips one in another, the way across; the flash of a strike */
  gleam: { strips: 6, rows: 9, half: 46, lean: 0.42, a: 0.3, s: 0.62, every: 1.55, flash: 0.13, flashS: 0.26, /** how much of its colour is the symbol's own light: white bleached the gold and left the ruby dull */ own: 0.85 },
  /** the painted frame of a winning place; the lights that run round it, each a comet with a tail, and the rubies that flash as one goes by */
  frame: { w: 0.99, h: 0.985, /** over so many winners each has one comet only */ few: 6, from: 1.22, s: 0.26, over: 2.4, inset: 13, /** in px of its drawing: a ruby with its bar, a crest with its bars */ corner: [128, 170],
    comet: { n: 2, points: 26, tail: 0.3, turns: 0.42, w: 44, a: 1, tint: 0xffe6b0, hit: 1.6 }, ruby: { size: 118, a: 0.75, tint: 0xff2038, far: 90, star: 1.05, inset: 27 },
    /** the velvet in it: white here, each win dyes it; its edge stays navy. `edge`: it ends behind the bars [across, at the top, at the foot]: the crests stand out past them */
    panel: { w: 292, h: 443, r: 16, edge: [5, 20, 17], a: 0.98, stops: [[0, "rgba(176,156,232,1)"], [0.3, "rgba(122,96,198,1)"], [0.62, "rgba(58,38,134,1)"], [0.86, "rgba(24,14,72,1)"], [1, "rgba(12,6,46,1)"]] as readonly (readonly [number, string])[] } },
  /** it turns over into what was won: when after the blow of all, the next one's lag */
  prize: { at: 0.1, lag: 0.07, s: 0.42, turns: 3, grow: 0.3, edge: 0.04, beat: 0.035, sway: 0.075, hz: 5.2, liveS: 0.6, streaks: 7, art: { video: "rl_video", sale: "rl_tag" }, /** how big it stands: a fan is wider than its frame */ k: { video: 1, sale: 0.86 } },
  /** what a symbol that has become a prize leaves in its place: its shape in star dust, `hold` (a share of `s`) whole, then it rises apart; under it a faint light of its picture */
  trace: { s: 1.05, inS: 0.07, hold: 0.45, lag: 0.05, ghost: { tint: 0x9d7dff, a: 0.95, grow: 1.05, off: 0.72 },
    dust: { art: "rl_glow", star: "fx_glint", /** every so many a small star, not a grain */ starEvery: 5, tints: [0xffffff, 0xcdb8ff, 0xffe2a0, 0xb79aff], size: 14, sizeMax: 36, starSize: 26, starMax: 52, vary: 0.618, late: 0.72, out: 0.1, up: 90, sway: 14, turn: 1.6, flash: 0.8, flashS: 0.24, twinkle: 0.45, hz: 2.6 } },
  /** the grid a symbol's picture is bent on */
  grid: { x: 12, y: 14 },
  /** what a symbol's act shines and throws (how it moves: reelsRigs.ts): its own light, where from the middle; the ring that runs out of its blow, the later ones smaller;
   *  the coins of the hat, the lightning of the ball, the tips of the cards, the small hearts and the confetti */
  lamp: { k: 2.1, a: 0.5, at: { hat: [0, -84], seven: [0, 120], cards: [14, 0], orb: [0, -50], horse: [0, 0], watch: [-3, 22], heart: [2, 12], jester: [0, 0] } as Readonly<Record<Sym, readonly [number, number]>> },
  echo: { from: 0.35, to: 1.5, next: 0.85, s: 0.5, a: 0.85, low: 0.4, /** a heart's is its own shape */ heart: { from: 1.1, to: 2.3, next: 1.65 } },
  flies: {
    tips: [[-132, -60], [14, -120], [146, -50]] as readonly (readonly [number, number])[], /** the act's own blow, each later one of the loop: how many of them fly */
    coins: [13, 5], cards: [4, 1], hearts: [14, 5], bits: [26, 7], stones: [9, 4], gears: [5, 2], stars: [7, 3], hours: [12, 4],
    /** the hat pours: the next one so much later, s; how wide, how fast */ pour: { lag: 0.055, spread: 0.42, v: 1050, vMax: 1650, size: 50, sizeMax: 88 },
    pinks: [0xffffff, 0xffc4e0, 0xff9ccc], colours: [0xffcf4a, 0x2be38a, 0xff4668, 0xb45cff, 0xffffff], rubies: [0xff2a48, 0xffd27a, 0xff5a6a], brass: [0xffffff, 0xffe2a0], packs: ["rl_p_cards_star", "rl_p_cards_back"],
    /** what the hooves strike out of the ground */ dust: { n: 9, size: 0.5, v: 620 },
    /** the light that flies from the hours of the watch: from so far, a s, how long */ hour: { r: 116, v: 1150, drag: 4.2, size: 230, life: 0.46, fade: 5, tint: 0xa8d0ff },
  },
  bit: { wide: 40, v: 520, up: 980, g: 1250, drag: 1.3, size: 24, sizeMax: 40, life: 1.5, fade: 2.4, sway: 90, flip: 3, flipMax: 9 },
  /** heavier than paper: cards, gears, stars, stones: how far to the sides, how high */
  lump: { cards: { v: 620, up: 1500, size: 74, sizeMax: 104, flip: 5, flipMax: 11 }, gears: { v: 760, up: 1250, size: 52, sizeMax: 92, flip: 0, flipMax: 0 }, /** edge on a star is a black dash: they only spin */ stars: { v: 620, up: 1000, size: 40, sizeMax: 72, flip: 0, flipMax: 0 }, stones: { v: 900, up: 760, size: 20, sizeMax: 34, flip: 4, flipMax: 12 }, hearts: { v: 520, up: 1120, size: 34, sizeMax: 74, flip: 0, flipMax: 0 }, g: 2300, drag: 0.5, life: 1.25, fade: 4, spin: 7 },
  /** the link of a line's winners: one ribbon of light through the middles of their cells, gently bent: a wide glow in their colour, a bright heart, two thin threads wound about it; waves of light run along it */
  line: {
    points: 120, past: 30, /** how far the bend reaches from cell to cell, a share of the way */ bend: 0.5, runOff: 0.1,
    glow: { w: 150, a: 0.95 }, /** the heart and its threads are gold, not a white hose: so much of the winners' light in it */ core: { w: 18, tint: 0xffdc94, a: 1, hue: 0.12 }, strand: { w: 12, amp: 30, k: 0.17, k2: 0.29, hz: 9, hz2: 7, swell: 0.6 },
    /** it hangs and sways a little */ sway: { y: 7, k: 0.09, hz: 3.2 },
    /** how fast the waves run, pictures a second; so many pictures lie on it */ run: 0.9, tiles: 3.2,
    /** narrower behind a symbol, so that it is clear of it; how far from its middle */ neck: { k: 0.3, from: 70, to: 225 },
    beat: { low: 0.86, amp: 0.14, w: 7 }, swell: { k: 1.1, s: 0.4 }, /** in the breath of the trick it nearly goes out */ calm: 0.06, calmS: 0.04, /** it goes and comes as another line is shown */ hideS: 0.14, head: { k: 2.5, burst: 0.5, spin: 9, offS: 0.2, tail: 0.95, tailH: 1.5 },
    /** the second and the third line's light: so much whiter, so that two of one symbol are told apart */ paler: [0, 0.35, 0.6],
    /** lightning that jumps from a strike */
    fork: { n: 5, points: 9, len: [120, 260], w: 40, s: 0.26, jag: 26, hz: 26, most: 4, /** the ball's: a bolt over the field to the next ball, `most` at once, the threads of each; round the ball itself */ bolt: { most: 6, n: 3, points: 21, w: 74, s: 0.36, jag: 62, tint: 0x9cecff, own: 1.25 } },
  },
  /** what flies: out of the winners into the counter while it counts, then to the wallet; the light under each */
  pour: { every: 0.052, least: 8, most: 26, s: 0.52, lift: [120, 260], side: 130, rush: 1.65, k: 0.86, end: 0.3, born: 0.42, thin: 2, spin: 4, flip: 11, /** a coin is never quite edge on: that would be a line */ edge: 0.35, coin: 88, /** the size its star is drawn at once, px of the screen */ star: 36, coins: 2, from: 128, /** of the first one's way the count waits so much, the smallest win and the full one */ lead: [0.34, 0.62], tail: 0.9, tailH: 1.3, tailA: 0.9, /** they fall in at the plate's two ends, never over its digits: how far from its middle, how far that varies */ endX: 265, vary: 50, fast: 3, /** they leave over so long at least */ leaveS: 0.12 },
  /** To the wallet: from under the counter's left gear they fall down the gap between the first two reels, clear of the symbols, and swing over to it past the last row, faster and faster (`rush`), in volleys, each a blow on the wallet. `by`: from so many stars won: how many volleys, how many in
   *  each, how big, every which of them is a coin (0: none), s between two volleys. `hold`: so much more before the last one; `lag`: between two of one volley; `quick`: the quick mode's s, how much of the pauses is left */
  home: {
    by: [[0, 2, 4, 0.9, 0, 0.105], [21, 3, 5, 0.95, 0, 0.105], [100, 5, 7, 1, 4, 0.13], [500, 7, 8, 1.04, 3, 0.138], [1000, 8, 9, 1.1, 3, 0.146]], hold: 0.1, /** the volleys come quicker and quicker: the pause after the first, before the last, a share of theirs */ hasten: [1.45, 0.55], lag: 0.011, s: 0.44, quick: [0.27, 0.5],
    /** where they start, from the counter's middle, how much wider than on the way; how far from the middle of the way they lie, how they are strewn there, how big they are; the two bends of the way: where (the way cuts them, so they lie on both sides of the gap), how far under the counter and over the wallet */
    /** as they leave the winners' lines are only so bright, how soon (a s) */ dim: { a: 0.4, rate: 14 }, aside: -250, low: 100, spread: 1, wide: 30, scatter: 0.618, /** a comet: its last one, its head, the one behind that a share of the head */ sizes: [0.5, 1.2], next: 0.8, bend: [225, 440], under: 400, over: 520, k: 0.8,
    /** the light behind each */ tail: 1.7, tailH: 2, tailA: 0.95, /** the console's numbers stay clear: past this share of the way it goes out, there it is out, so much narrower */ tailOut: [0.62, 0.9], tailThin: 0.35, /** only the first of a volley draws all of it: more of them on one another are a white bar */ tailRest: 0.3, /** small as it falls into the wallet */ end: 0.35, /** they grow as they leave: no heap under the counter */ born: 0.18, thin: 5, rush: 1.7, coin: 78, sparks: { n: 6, size: 0.26, v: 900 }, /** the last one */ last: { n: 16, size: 0.3, v: 1500 }, /** out of its whole window, not across its number */ ring: { from: 3.2, to: 6, s: 0.28, a: 0.8, tint: 0xffcf70 },
  },
  flock: { pool: 72 },
  /** The gold of the feast in the air goes before the payout, of the same gold, comes: so many s it still has as the sum sets off for the counter, as the first stars leave it, and what jumps out of the counter then */
  air: { go: 0.3, pay: 0.18, last: 0.5 },
  /** the counter: warmer and warmer as it counts, a knock at each star, the last blow */
  counter: {
    /** while the sum stands on the field the counter is empty and its wheels turn so much slower than in a count */ idle: 0.4, /** a big win's sum runs on the field: here its digits are of this gold, on plates a little deeper than at rest */ echo: 0xffe6b8, echoTile: 0xb8a8e8,
    knock: { k: 0.05, s: 0.13, sparks: { n: 1, size: 0.55, v: 230 } }, heat: { tint: 0xffffff, tile: 0xfff0ff, kx: 6.8, ky: 2.7, a: 0.3, low: 0.3, inS: 0.25, outS: 0.7, color: 0xff9a2e },
    last: { /** units of the quake */ quake: 7, /** the ring runs out only of a win as strong as this: it says how big the prize is */ ring: 1, punch: 1.16, /** its coins jump out of the plate's two ends */ side: 270, burst: { a: 0.3, k: 1.9, s: 0.62, turn: 0.5 }, hoop: { /** round the digits, not across them */ from: 1.25, to: 3, s: 0.55 }, streaks: 12, coins: 8, power: 0.62 },
  },
  /** the arch's lamps blaze at the blows and go out softly */
  lamps: { hit: 0.35, all: 0.8, last: 1, fade: 1.9, /** after a great win's last star they go out and blaze so many times: how long each takes, how dark they are */ wink: { n: 2, s: 0.22, dark: 0.92 } },
  coin: { /** they jump out from round a symbol, not all out of its middle */ ring: 120, /** a blow throws them up to here at most: the counter's digits stay clear */ ceil: 400, /** out of a number's ends they go almost straight up: clear of the back arrow */ fan: 0.3, spread: 1.35, v: 620, vMax: 1450, g: 2300, drag: 0.4, flip: 7, flipMax: 15, size: 46, sizeMax: 92, life: 1.4, fade: 4 },
  /** The wallet as a volley strikes it, and as the last one does. `leap`: how far its number and its star leap (`k`, s), the number no wider than its window; `tall`: how much higher the number stands then, from its foot: it is up, begins to sink and is
   *  down so soon, s (`tallS`); `lit`: the light in the window, how bright, s, as wide and high as `window` (of a glow); the light on its star; units of the quake */
  wallet: {
    k: 0.3, s: 0.26, tallS: [0.034, 0.08, 0.2], window: [5.6, 2.7],
    hit: { leap: 0.47, tall: 0.16, lit: 0.8, litS: 0.13, glow: { size: 250, grow: 0.9, life: 0.2, fade: 5, alpha: 0.12 } },
    last: { leap: 1.17, tall: 0.35, lit: 1, litS: 0.34, glow: { size: 400, grow: 0.8, life: 0.36, fade: 4, alpha: 0.28 }, quake: 9 },
  },
} as const, home.win);

// The look of a won discount in «Барабаны» (games/reels/saleReveal.ts, sale.ts, saleLight.ts, curtain.ts, chest.ts): three fans gather into
// a great one that opens blade by blade, «−25 %» is struck before it, the velvet closes behind them, the fan shuts and the sum flies up into the sign; then the stage of chests: how they land, knock and
// glitter, how the price is cut, what a purchase looks like. Units of the stage 1170 wide, times in s, turns in rad.
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";
type P2 = readonly (readonly [number, number])[];

export const prizeLook = /* @__PURE__ */ skinned({
  /** Lights over honey cloth: there is blue in them, or red and green burn out first and the light turns lemon. */
  colors: { gold: 0xffd6a4, warm: 0xffe8cc, amber: 0xffc896, cream: 0xfff4e8 },

  /** the cards of a great fan (saleFan.ts), from its middle one outwards, over and over */
  cards: ["rl_cf_star", "rl_cf_back", "rl_cf_moon", "rl_cf_back", "rl_cf_gear", "rl_cf_back"],

  /** The velvet: its net (points across and down a tile, tiles on the height); the share of the picture that is the braid and how wide it is hung;
   *  the picture's repeated rows; the links of the chain it hangs by: [pull, drag]; the ripple of the folds; how the halves strike */
  curtain: {
    over: 22, /** on a wide screen it is not seen at the pillar until so much of its braid is out: no thin line over the capital */ least: 46, net: [26, 8], tiles: 2, braid: 0.118, braidW: 68, wrap: 0.0034, half: 0.96,
    links: [[210, 15], [120, 9.5], [80, 7]] as P2, bounce: 0.34, press: 3, pressMost: 0.3,
    folds: 21, slant: 3.2, hz: 5.5, waveMost: 40, wave: 13, waveTop: 0.18, idle: 4, edge: 0.55, scallop: 14, lift: 30, liftMost: 90, tick: 0.008, most: 0.05, gone: 0.004,
    shade: { a: 0.75, w: 240, h: 1.5 }, dusk: { tint: 0x1c0a02, a: 0.95, w: 1.7, h: [760, 520] },
    dust: { rows: 9, n: 2, wide: 40, lag: 0.028 },
    /** the hem has come to rest after the rail; so long the fan and its sum stand on the shut velvet, to be read */
    settleS: 0.16, throwS: 0.03,
  },

  /** a tap anywhere on the way in: it runs so much quicker, comes to that softly, a s */
  hurry: { k: 2.3, ease: 14 },

  /** three become one */
  unite: {
    /** where: a share of the height between the arch and the foot */
    y: 0.43,
    /** s from the first move to the blow; how late each one starts; it draws back first (share of the way, s), then they wind into the middle */
    s: 0.74, lag: 0.05, back: 0.07, backS: 0.2, turns: 0.8, pow: 2.5, swell: 0.42, end: 0.62, spin: 5.2, squeeze: 0.18,
    /** its tail: how far apart its lights are */
    tail: { step: 26, v: 240, size: 330, life: 0.24, fade: 4.5, a: 0.8, dust: { n: 1, size: 0.55, v: 120, r: 30 } },
    /** the light that gathers where they meet: how big, how it shines at the last */
    core: { k: 5.5, a: 0.9, burst: 0.9, hz: 26, /** before the blow it draws in to so much and holds its breath: s before the blow */ breath: [0.12, 0.045], least: 0.22 },
    pull: { every: 0.055, r: 560, life: 0.32, size: 190, fade: 6 },
  },
  /** the blow and the tag it leaves */
  born: {
    /** the light of the blow comes out of the point: a round light and a star of it, both gone before the edges */
    flash: { a: 0.24, s: 0.24, from: 3, k: 17 }, flare: { from: 0.5, k: 4.4, s: 0.42, turn: 0.7, /** its heart is white already: all of it would burn out to a yellow disc */ a: 0.5 }, burst: { /** how much bigger it is in the blow, how quickly that goes, a s */ pop: 0.3, popOut: 5.5, from: 0.5, k: 2.35, inS: 0.26, turn: 0.55, breath: 0.07, hz: 6.2, a: 0.42 }, rays: { from: 0.4, k: 1.9, a: 0.55, turn: -0.2, s: 0.4 }, glow: { k: 13, a: 0.28 }, /** the reels go down behind it */ dusk: { tint: 0x1a0903, a: 0.82, kx: 15, ky: 13, inS: 0.18 },
    hoops: [[0, 0.5, 4.8, 0.6], [0.1, 0.4, 3.3, 0.6], [0.93, 0.9, 4.3, 0.5]] as readonly (readonly [number, number, number, number])[], hoopA: 0.85, hoopTurn: 0.5,
    streaks: 26, shake: { y: 15, s: 0.4 }, camera: { k: 0.05, s: 0.55 },
    /** The great fan (saleFan.ts): its blades; the pivot in a blade's picture (a share), under the middle of the sum (units); how far the outermost stand, rad;
     *  shut it leaps out of the blow (from, s, over), then opens from the middle outwards: when, how much later each next pair, how long one takes, how far it
     *  goes over; edge on it is so narrow and so short */
    fan: {
      n: 11, pivot: 1.5, y: 34, k: 0.91, spread: 1.27, born: { from: 0.25, s: 0.2, over: 2.4, turn: -0.5 }, open: { at: 0.07, lag: 0.035, s: 0.34, over: 2.1, thin: 0.3, short: 0.72 },
      /** the blades are springs, each tied to its neighbours: [pull, drag, tie]: a blow runs through them as a wave. `turn`: aside, `long`: outwards */
      turn: [260, 9, 420], long: [420, 13, 300], most: 0.16,
      /** what a sign that strikes gives the blades over it (aside, outwards; how wide it is felt), the opening's click, the velvet */
      strike: { turn: 0.9, long: -1.9, wide: 0.42 }, click: 1.1, velvet: { turn: 1.5, long: 2.2 },
      /** it breathes: how far, how quick, how much later each blade */
      breath: { a: 0.022, hz: 3.1, lag: 0.55, all: 0.02 },
      /** a light runs over it; the blade's flash as it opens */
      /** a blade's colour at rest, in the light */ tints: [0xc4bee6, 0xffffff], gleam: { every: 1.05, s: 0.7, a: 1, wide: 1.3, thin: 0.3, open: 1, fadeS: 0.3 },
      /** the click of a blade: sparks at its stone */
      tip: 478, sparks: 2,
      /** it shuts as the sum leaves, the outer ones first, and bursts into sparks; in how many s it is gone, how small, over which share it goes out, its light */
      shut: { s: 0.16, lag: 0.008, all: 0.2, end: 0.42, gone: [0.55, 0.85], sparks: 14 },
      /** the soft dark under the sum, so that the gold is read on the white */
      shade: { kx: 9.4, ky: 3.5, a: 0.62, tint: 0x2a1203 },
    },
    /** «−25 %»: when after the blow the first one strikes, the next one's lag; the middles' advance; how it comes down; what the velvet does to it */
    sum: { at: 0.5, lag: 0.1, s: 0.13, from: 1.75, inU: 0.2, side: 0.7, k: 1.3, y: 150, /** it comes nearer and nearer while the velvet closes, so much, in so many s */ near: 0.04, nearS: 0.75, jolt: 0.02, /** the minus and «%» with the air round them, between two digits */ w: { minus: 127, gap: 14, pct: 278 }, over: 0.16, overS: 0.3, damp: 6.5, hz: 13, streaks: 6, hot: 0.42, breath: 0.022, breathHz: 5, gleam: { every: 0.62, s: 0.5, a: 0.8, wide: 1.6 }, last: 14 },
    /** it stands so long before the velvet starts */
    hold: 0,
    twinkle: { every: 0.07, x: 430, y: 170 },
  },
  /** up into the sign: it crouches, stretches, flies; what the sign does as it takes it */
  rise: { s: 0.34, crouch: 0.2, /** the minus is left behind on its way, from this share of it to that */ minus: [0.3, 0.8], down: 60, arc: 150, pow: 2, lightS: 0.22,
    /** its light goes with it: the glow and the star behind it (how big they get, how bright), a comet's tail that grows with its speed, sparks along the way */
    glow: { k: 5.6, a: 0.5 }, star: 0.7, tail: { ax: 0.93, long: 3.3, wide: 7, a: 0.6 },
    stretch: 0.1, hit: { streaks: 22, k: 0.16, s: 0.5, glow: { size: 900, grow: 0.8, life: 0.4, fade: 3 } } },

  /** light of the stage: the ramp at the foot, the light that pours out between the halves */
  ramp: { n: 6, k: [4.4, 6.4], a: 0.22, y: 30, tint: 0xffe0b8, breath: 0.22, hz: 1.7, shut: 0.6, /** over the open stage it is low: the buttons stand in it */ open: 0.2, few: 0.01 },
  slit: { w: 5.2, a: 0.55, most: 700, tint: 0xffead0, h: 1.25 },

  /** The stage. How the podium gives under a blow: units, how it rings out; the way each chest falls, how it stretches as it falls and is flattened */
  stage: {
    dip: { most: 34, damp: 7, hz: 21, chest: 16, mid: 24, /** a chest at a side leans it, rad */ lean: 0.006 },
    fall: { from: 1150, s: 0.34, gap: 0.09, stretch: 0.16, wide: 1.2, flat: 0.72, settleS: 0.75, tilt: 0.05 },
    /** what a landing throws up: dust to both sides, sparks along the foot, a ring of light on the podium, the lamps */
    dust: { n: 9, v: 420, up: 90, size: 170, sizeMax: 330, grow: 1.2, life: 0.95, fade: 1.7, drag: 2.6, a: 0.55, tint: 0xffe6bc, wide: 150 },
    streaks: 14, ring: { from: 0.6, to: 3.6, flat: 0.18, s: 0.6, a: 1, y: -16 }, lamps: 0.35, /** the lamps of the sign and the podium burn at so much */ bulbs: 0.6,
    /** what shines behind the chests */
    light: { a: 0.18, tint: 0xffdcae, k: 11, ky: 7, y: 330 }, rays: { k: 2.6, y: 340, a: 0.12, turn: 0.07, tint: 0xffe8c8 },
    /** the light that lies on the floor before the podium; the mist that creeps over it; embers that rise from it */
    pool: { kx: 9, ky: 2, y: 350, a: 0.18, tint: 0xffdcb0 },
    mist: { n: 5, size: 5.2, more: 2.4, y: 250, high: 260, v: 34, a: 0.06, tint: 0xfff0dc, breath: 0.5 },
    embers: { every: 0.32, size: 26, more: 34, v: 210, up: 420, life: 2.6, fade: 1.5, sway: 40, tint: 0xffd49a }, beams: { a: 0.16, w: 5.2 },
  },
  /** The hall (saleHall.ts): behind the chests the great fan of cards opens as the velvet parts: its numbers are the ones of born.fan, its pivot is `y` over the
   *  chests' feet. The two silk drapes at the sides swing after the velvet and after every blow: [pull, drag], how far at most; the wind of the velvet,
   *  a blow, their own breath */
  hall: {
    fan: {
      n: 11, pivot: 1.5, y: 60, k: 1.24, spread: 1.2, /** at rest it stands back in the shade; so long after its last blade it goes there, in so many s; behind a purchase and the open videos all of it is dyed so */
      tints: [0x8f86c8, 0xf4f0ff], calm: { at: 0.3, s: 0.5 }, dusk: 0xaca191, born: { from: 0.4, s: 0.3 }, open: { at: 0.05, lag: 0.07, s: 0.5, over: 1.7, thin: 0.3, short: 0.6 },
      turn: [190, 6.5, 420], long: [320, 10, 300], most: 0.12, click: 0.7,
      breath: { a: 0.012, hz: 1.7, lag: 0.5, all: 0.012 }, gleam: { every: 3.2, s: 1.3, a: 0.6, wide: 1.4, thin: 0.22, open: 0.55, fadeS: 0.4 },
      shut: { s: 0.4, lag: 0.02 }, fire: { far: 84, upS: 0.07, s: 0.35, over: 1.8, lag: 0.018 },
    },
    /** the blow of a purchase: so much more light behind the chests and on the floor, how soon it is over, s */ fire: { more: 0.55, s: 1.1 },
    /** The warm light behind each chest: it leaps to `hit` as the chest lands, comes to its rest so quickly, a s; the ones at the sides are smaller; `open`: a chest that gives its video away */
    warm: { tint: 0xffb85a, a: 0.5, k: 7.2, flat: 0.8, side: 0.8, y: 330, hit: 2.4, open: 1.8, ease: 5, breath: 0.14, hz: 2.1, few: 0.01 },
    /** how much of the dark beside the stage lies over the fan's ends; the soft dark on the stage's sides there */ wing: 620, edge: { w: 190, h: 1.7, a: 0.95 },
    /** a chest that falls, a kick from inside, a purchase: how hard the blades feel it, aside and outwards; how wide */
    blow: { turn: 0.55, long: -1.1, wide: 0.45 }, joy: { turn: 0.8, long: 1.7, wide: 2 },
    /** what stands behind a purchase goes darker, by so much of it; the fan in its full light again, s */ dusk: 0xcabfb0, duskS: 0.4, bought: 0.45, /** in its full colours so long after the blow, s */ standS: 0.7, gladS: 0.3,
    drape: { spring: [34, 3.2], most: 0.09, wind: 0.5, blow: 0.12, breath: 0.006, hz: 0.9 },
  },
  /** At rest: a chest breathes; one after another something in them knocks on the lid (`thumps`: when, how hard), light leaks out under it; the gold glitters */
  chest: {
    breath: 0.011, breathHz: 2.1, first: 0.9, every: 1.15, thumps: [[0, 0.75], [0.17, 0.55], [0.34, 1.1]] as P2, thumpS: 0.15, lid: 74, tilt: 0.055, hop: 20, squash: 0.045, lock: 0.3, lockHz: 34,
    /** Every second time, so each chest in its turn, something else happens: the lid flies back, the clapper that is in it leaps up, looks about and is shut in again. s up, how long it is out, s down; where it stands, from where; how it leans; the light round it; the wait after it */
    peep: { every: 2, inS: 0.3, stay: 0.62, outS: 0.18, /** it is in the chest so much sooner than the lid shuts */ dive: 2.2, y: -520, from: -330, k: 1.55, small: 0.7, lean: 0.09, hz: 13, damp: 4, glow: 0.3, over: 2, /** its arm: how far up, when it snaps, s */ open: -0.5, snapAt: 0.46, /** the big clapper's picture as big as a sign */ clap: 0.5, wait: 2.1, press: 14 },
    leak: { y: -292, kx: 5, ky: 1.25, a: 1, out: 0.3 }, sparks: { n: 3, size: 0.75, v: 420 }, sparkY: -300, sparkW: 420,
    /** one that has given its video stands back in the shade */ spent: 0x7a72a8,
    twinkle: { every: 0.24, at: [[-250, -400], [248, -400], [0, -440], [-180, -250], [190, -250], [0, -150], [-270, -90], [270, -90], [-300, -300], [300, -300]] as P2 },
  },
  /** the discount burns: embers fly up from the words of the sign and from the price */
  scorch: { /** what was written goes brown as it burns, then it is gone: s from the first spark, how long */ char: 0xa8622e, goneAt: 0.2, goneS: 0.26, n: 30, signW: 620, priceW: 460, up: 340, more: 520, vx: 130, g: -260, size: 60, sizeMax: 170, life: 0.8, fade: 2.6, tint: 0xffb878, sway: 26 },
  /** The capsule under the podium (till.ts), units: as high as the home's counters with their rim, `least` as wide, `pad` round what stands in it. Its width is a spring: [pull,
   *  drag]; under a blow it goes down (units a second: the blade, the new price, a new count, each paid ticket) and gives; `rise`: the way in, s, from how small */
  till: {
    h: 168, least: 300, pad: 76, spring: [620, 31], dip: { pull: 1250, drag: 17, most: 30, squash: 0.85 }, blows: { cut: 240, strike: 900, short: 330, fold: 420, paid: -170 }, rise: { at: 0.1, s: 0.42, from: 0.5 },
    /** the paid tickets: so many are seen at most, each one attempt while they are not more; the biggest one on the screen, px; its size in the counter, at the top of its way (a share of it) and as it falls in; how it turns; one after another */
    fare: { most: 12, px: 48, k: 0.42, grow: 1.4, top: 0.4, end: 0.75, lean: 0.35, turns: 1, g: 5600, at: 0.2, every: 0.055, s: 0.5, /** one video alone goes quicker */ one: { at: 0.12, every: 0.05, s: 0.34 }, streaks: 5 },
  },
  /** The price in it, px of the main screen. The counters' figures, so many times bigger, the ticket after them. The old one is cut through with a blow and falls aside, small; the
   *  new one is struck in beside it */
  price: {
    most: 3, zoom: 1.9, between: 0.5, dy: -0.5, gap: 9, keepK: 0.7, keepGap: 12, keepY: 0, dull: 0xd8c4a4,
    /** the line through the old one: how thick (times the app's own) */ line: { k: 1.35, y: 1.4 },
    /** its picture; its biggest place on the screen, px; how wide it is without the clear air; `turns`: how often it turns over as the blow throws it in, `fly`: from how high; then it rocks */
    ticket: { k: 0.196, px: 47, wide: 43.4, y: 0.6, back: 0x8f9fd0, outS: 0.1, inS: 0.62, turns: 1.5, fly: 13, rock: 0.045, hz: 2.6 },
    /** the blade: s through the price, how far to each side of it, aslant */ blade: { s: 0.1, reach: 1.25, rise: 0.3, turn: -0.29, long: 0.34, h: 0.42, goS: 0.12, tint: 0xfff4e0 },
    jolt: 0.22, asideAt: 0.26, asideS: 0.22, hop: 9, tilt: 0.3, restS: 0.4, /** the old one comes down aside as the new one strikes */ nowAt: 0.36, slamS: 0.12, from: 2.3, great: 1.34, greatS: 0.16, nowS: 0.26, wide: 1.2, flat: 0.78, streaks: 14, cutStreaks: 9, backS: 0.3,
    /** the light of the blow, of a new count: units, how it grows and goes */ glow: { size: 620, grow: 0.9, life: 0.34, fade: 4.2, alpha: 0.95 }, spark: { size: 380, grow: 0.7, life: 0.24, fade: 5, alpha: 0.6 },
    /** other chests are taken: the figures snap in from so flat, the ticket turns, sparks */ short: { wide: 1.24, flat: 0.2, s: 0.3, lag: 0.05, flipS: 0.4, sparks: 6 },
    pulse: { first: 3, every: 1.7, s: 0.42, k: 0.07 } },
  /** Too few attempts: the price folds away, the capsule grows, in it a tube fills with gold as far as the attempts go and stops short with a knock; what is missing is
   *  said over it as it sets off. How wide it all is; where the line and the tube stand; the gold's inside of the tube: from, to; how long it runs; how it knocks back (a share of
   *  the tube, a s); the ticket at its head, the dull one that waits at the end; when more have come: the wait for the sheet to go, the run, the stand */
  lack: {
    wide: 880, line: { y: -25, k: 0.47, room: 850, /** it grows as the capsule does */ from: 0.55, s: 0.3 }, tube: { y: 33, k: 1, from: 0.7, s: 0.3 }, fill: [22, 738], foldS: 0.1, runAt: 0.07, runS: [0.24, 0.42],
    knock: { k: 0.05, damp: 7, hz: 19, s: 0.8 }, head: { k: 0.4, px: 30, glow: 2.1, a: 0.9, turn: 3, breath: 0.12, hz: 3.4 }, goal: { x: 354, k: 0.36, dull: 0x8a6a44, pop: 1.7, popS: 0.5 }, spark: { every: 0.03, art: { n: 1, size: 0.6, v: 160, r: 12 } }, streaks: 9, least: 0.03, dim: 0.5,
    back: { waitS: 0.45, s: 0.8, standS: 0.35, streaks: 24 },
  },
  /** «Закрыть?»: all but the question and its buttons goes so much darker */
  asks: { dark: 0.5, s: 0.22 },
  /** the payment takes longer: the button goes dim, s after the tap */
  button: { wait: 0.25 },
  /** the blurred pieces of the videos on the stage are in its warm light */
  film: 0xffd2a4,
  /** a purchase: a column of light out of each chest; the blow where the videos meet. Coins are for stars that are won: none here */
  joy: {
    /** the light the videos fly into */
    core: { from: 2, k: 9, streaks: 12 },
    column: { kx: 4.4, ky: 3.6, s: 1.25, a: 0.55, inS: 0.12, /** it goes with its chest, a s */ follow: 16, tint: 0xffe6c6 }, streaks: 14,
    /** `pop`: how much bigger the star of light is at each blow, how quickly that goes, a s */
    rays: { pop: 0.6, popOut: 5, tint: 0xffecd4, k: 3.3, /** the warm ones within */ k2: 2.3, a: 0.46, /** after the blow: so bright, till then, gone back in so many s */ hot: 0.78, hotTill: 0.9, hotOut: 0.6, a2: 0.3, turn: 0.17, turn2: -0.11, breath: 0.05, hz: 3.1, warm: 0xffa63a }, meet: { streaks: 30 },
    /** The clapper never stands still: its arm goes up, snaps, all of it gives under the blow. In the pictures' units: the middle of the body under the middle of the whole, the rivet
     *  the arm turns on (from the middle; its place in the arm's picture, shares); as the videos meet it is open and snaps after `first` s; then every so often. `power`: how much weaker these blows are */
    clap: { body: 60, x: -198, y: -112.6, ax: 0.114, ay: 0.782, open: -0.72, upS: 0.2, snapS: 0.06, first: 0.2, every: 1.5, squash: 0.06, squashS: 0.3, streaks: 12, press: 16, power: 0.5, tip: [250, -150] },
    /** «×3» strikes on it */
    slam: { streaks: 18, press: 30 },
    /** The blow: the theatre jumps; paper of the great shows and a few small cards fly up from behind the clapper and fall behind the podium; the lamps of the sign and the podium run round
     *  so often in so many s, how long the light is */
    blast: {
      quake: 28, lamps: { laps: 2, s: 0.5, long: 0.16 }, dx: 300, dy: -120, lean: 0.62, up: 1500, more: 900, g: 2600, drag: 0.35, life: 1.9, fade: 3, flip: 9, spin: 3,
      paper: { n: 40, size: 46, more: 40, arts: ["c0", "c2", "c3", "c5"] }, cards: { n: 12, size: 92, more: 44, arts: ["rl_cd_star", "rl_cd_back"] },
    },
    hoops: { from: 0.5, to: 4.8, s: 0.65, a: 0.9 },
  },
} as const, home.prize);

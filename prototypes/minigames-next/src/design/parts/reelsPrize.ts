// The look of a won discount in «Барабаны» (games/reels/saleReveal.ts, sale.ts, saleLight.ts, curtain.ts, chest.ts): three tags gather into
// one, «−25 %» is born on it, the velvet closes behind it, it flies up into the sign; then the stage of chests: how they land, knock and
// glitter, how the price is cut, what a purchase looks like. Units of the stage 1170 wide, times in s, turns in rad.
type P2 = readonly (readonly [number, number])[];

export const prizeLook = {
  colors: { gold: 0xffb84a, warm: 0xffdc96, amber: 0xff9a34 },

  /** The velvet: its net (points across and down a tile, tiles on the height); the share of the picture that is the braid and how wide it is hung;
   *  the picture's repeated rows; the links of the chain it hangs by: [pull, drag]; the ripple of the folds; how the halves strike */
  curtain: {
    over: 22, net: [26, 8], tiles: 2, braid: 0.118, braidW: 68, wrap: 0.0034, half: 0.96,
    links: [[210, 15], [120, 9.5], [80, 7]] as P2, bounce: 0.34, press: 3, pressMost: 0.3,
    folds: 21, slant: 3.2, hz: 5.5, waveMost: 40, wave: 13, waveTop: 0.18, idle: 4, edge: 0.55, scallop: 14, lift: 30, liftMost: 90, tick: 0.008, most: 0.05, gone: 0.004,
    shade: { a: 0.75, w: 240, h: 1.5 }, dusk: { tint: 0x14002c, a: 0.95, w: 1.7, h: [760, 520] },
    dust: { rows: 9, n: 2, wide: 40, lag: 0.028 },
    /** the hem has come to rest after the rail; the sum springs up from the blow of the halves */
    settleS: 0.2, throwS: 0.05,
  },

  /** three become one */
  unite: {
    /** where: a share of the height between the arch and the foot */
    y: 0.43,
    /** s from the first move to the blow; how late each one starts; it draws back first (share of the way, s), then they wind into the middle */
    s: 0.74, lag: 0.05, back: 0.07, backS: 0.2, turns: 0.8, pow: 2.5, swell: 0.42, end: 0.62, spin: 5.2, squeeze: 0.18,
    /** its tail: how far apart its lights are */
    tail: { step: 26, v: 240, size: 330, life: 0.24, fade: 4.5, a: 0.8, dust: { n: 1, size: 0.55, v: 120, r: 30 } },
    /** the light that gathers where they meet: how big, how it shines at the last */
    core: { k: 5.5, a: 0.9, burst: 0.9, hz: 26 },
    pull: { every: 0.055, r: 560, life: 0.32, size: 190, fade: 6 },
  },
  /** the blow and the tag it leaves */
  born: {
    /** the light of the blow comes out of the point: a round light and a star of it, both gone before the edges */
    flash: { a: 0.95, s: 0.36, from: 4, k: 17 }, flare: { from: 0.8, k: 4.4, s: 0.42, turn: 0.7 }, burst: { /** how much bigger it is in the blow, how quickly that goes, a s */ pop: 0.75, popOut: 5.5, from: 0.5, k: 2.35, inS: 0.26, turn: 0.55, breath: 0.07, hz: 6.2, a: 0.95 }, rays: { from: 0.4, k: 1.9, a: 0.55, turn: -0.2, s: 0.4 }, glow: { k: 13, a: 0.75 },
    hoops: [[0, 0.5, 4.8, 0.6], [0.1, 0.4, 3.3, 0.6], [0.685, 0.9, 4.3, 0.5]] as readonly (readonly [number, number, number, number])[], hoopA: 0.85, hoopTurn: 0.5,
    streaks: 26, coins: 18, shake: { y: 15, s: 0.4 }, camera: { k: 0.05, s: 0.55 },
    tag: { k: 0.92, from: 0.5, y: -500, turns: 3, s: 0.62, hz: 13, damp: 6.5, amp: 0.2, sway: 0.05, swayHz: 3.4, bob: 9, edge: 0.05 },
    /** The painted tag hangs by its ring: where the ring is in each part's picture (shares of it), the tassel's knob from the ring. Springs: the tag's own
     *  swing, the cord's, the tassel's: [pull, drag]; what a strike and the velvet's blow give them, rad a s; how much of the turning before it each is dragged */
    hang: { ring: [0.5108, 0.0688], cord: [0.0622, 0.4538], knob: [0.414, 0.01], at: [330.5, 192], swing: [[90, 5], [70, 4.5], [46, 2.6]] as P2, strike: [0.5, -1.1, 2.6], velvet: [1.5, 2.6, -5], born: [2.2, -3.4, 7], drag: 0.6, most: 0.9 },
    /** «−25 %»: when after the blow the first one strikes, the next one's lag; the middles' advance; how it comes down; what each strike does to the tag */
    sum: { at: 0.3, lag: 0.1, s: 0.13, from: 1.75, inU: 0.2, side: 0.7, k: 1.2, y: 150, /** it comes nearer and nearer while the velvet closes, so much, in so many s */ near: 0.04, nearS: 0.75, jolt: 0.02, w: { minus: 124, digit: 172, pct: 250 }, over: 0.16, overS: 0.3, knock: 0.05, streaks: 6, hot: 0.42, breath: 0.022, breathHz: 5, gleam: { every: 0.62, s: 0.5, a: 0.8, wide: 1.6 }, last: 14 },
    /** it stands so long before the velvet starts */
    hold: 0.06,
    twinkle: { every: 0.07, x: 430, y: 170 },
  },
  /** up into the sign: it crouches, stretches, flies; what the sign does as it takes it */
  rise: { s: 0.36, crouch: 0.12, down: 60, end: 0.42, arc: 150, pow: 2, tagS: 0.22,
    /** its light goes with it: the glow and the star behind it (how big they get, how bright), a comet's tail that grows with its speed, sparks along the way */
    glow: { k: 5.6, a: 0.85 }, star: 0.7, tail: { ax: 0.93, long: 3.3, wide: 7, a: 0.95 },
    tagDrop: 260, stretch: 0.1, hit: { streaks: 22, coins: 8, k: 0.16, s: 0.5, glow: { size: 900, grow: 0.8, life: 0.4, fade: 3 } } },

  /** light of the stage: the ramp at the foot, the light that pours out between the halves */
  ramp: { n: 6, k: [4.4, 6.4], a: 0.5, y: 30, tint: 0xffa040, breath: 0.22, hz: 1.7, shut: 0.75, few: 0.01 },
  slit: { w: 5.2, a: 0.95, most: 700, tint: 0xffc46a, h: 1.25 },

  /** The stage. How the podium gives under a blow: units, how it rings out; the way each chest falls, how it stretches as it falls and is flattened */
  stage: {
    dip: { most: 34, damp: 7, hz: 21, chest: 16, mid: 24 },
    fall: { from: 1150, s: 0.36, gap: 0.2, stretch: 0.16, wide: 1.2, flat: 0.72, settleS: 0.75, tilt: 0.05 },
    /** what a landing throws up: dust to both sides, sparks along the foot, a ring of light on the podium, the lamps */
    dust: { n: 9, v: 420, up: 90, size: 170, sizeMax: 330, grow: 1.2, life: 0.95, fade: 1.7, drag: 2.6, a: 0.55, tint: 0xe0c0ff, wide: 150 },
    streaks: 14, ring: { from: 0.6, to: 3.6, flat: 0.24, s: 0.6, a: 1, y: -16 }, lamps: 0.7,
    /** the wheel and what shines behind it */
    wheel: 0x544c90, light: { a: 0.42, tint: 0xffa21e, k: 11, ky: 7, y: 330 }, rays: { k: 2.6, y: 340, a: 0.3, turn: 0.07, tint: 0xffb83c },
    /** the light that lies on the floor before the podium; the mist that creeps over it; embers that rise from it */
    pool: { kx: 9, ky: 2, y: 470, a: 0.42, tint: 0xffa040 },
    mist: { n: 5, size: 5.2, more: 2.4, y: 250, high: 260, v: 34, a: 0.13, tint: 0xb070ff, breath: 0.5 },
    embers: { every: 0.13, size: 26, more: 34, v: 210, up: 420, life: 2.6, fade: 1.5, sway: 40, tint: 0xffa23a }, beams: { a: 0.3, w: 5.2 },
  },
  /** At rest: a chest breathes; one after another something in them knocks on the lid (`thumps`: when, how hard), light leaks out under it; the gold glitters */
  chest: {
    breath: 0.011, breathHz: 2.1, first: 0.9, every: 1.15, thumps: [[0, 0.75], [0.17, 0.55], [0.34, 1.1]] as P2, thumpS: 0.15, lid: 74, tilt: 0.055, hop: 20, squash: 0.045, lock: 0.3, lockHz: 34,
    leak: { y: -292, kx: 5, ky: 1.25, a: 1, out: 0.3 }, sparks: { n: 3, size: 0.75, v: 420 }, sparkY: -300, sparkW: 420,
    poofY: 120,
    twinkle: { every: 0.24, at: [[-250, -400], [248, -400], [0, -440], [-180, -250], [190, -250], [0, -150], [-270, -90], [270, -90], [-300, -300], [300, -300]] as P2 },
  },
  /** the discount burns: embers fly up from the words of the sign and from the price */
  scorch: { n: 30, signW: 620, priceW: 460, up: 340, more: 520, vx: 130, g: -260, size: 60, sizeMax: 170, life: 0.8, fade: 2.6, tint: 0xff8a2a, sway: 26 },
  /** the price: the old one is cut through with a blow, falls aside; the new one is struck in gold */
  price: { cutS: 0.09, cutK: 1.18, cutW: 30, jolt: 0.13, joltS: 0.4, asideAt: 0.34, nowAt: 0.4, slamS: 0.13, from: 1.95, great: 1.45, wide: 1.16, flat: 0.82, greatS: 0.36, nowS: 0.3, nowK: 0.86, oldK: 0.86, keepK: 0.63, keepGap: 40, keepY: 4, streaks: 12, cutStreaks: 9,
    /** the new one's digits, its star, the old one's colour */
    digits: { most: 5, between: 14, star: 1.5, gap: 22 }, dull: 0xe0d2f6,
    glow: { k: 5.4, ky: 2.1, a: 0.8 }, pulse: { first: 3, every: 1.7, s: 0.42, k: 0.09 }, hoop: { k: 3.4 } },
  /** Too few stars: the price folds away, in its window a tube fills with gold as far as the stars go, stops short with a knock, and what is missing is
   *  struck over it. Where the line and the tube stand in the window; the gold's inside of the tube: from, to; how long it runs; how it knocks back (a share of
   *  the tube, a s); the star at its head, the dull one that waits at the end; when a top-up has come: the wait for the sheet to go, the run, the stand */
  lack: {
    line: { y: -40, k: 0.86, room: 780, at: 0.03, from: 1.6, s: 0.3 }, tube: { y: 66, k: 1.02, from: 0.7, s: 0.34 }, fill: [22, 738], foldS: 0.14, runAt: 0.12, runS: [0.3, 0.6],
    knock: { k: 0.05, damp: 7, hz: 19, s: 0.8 }, head: { k: 0.56, glow: 2.1, a: 0.9, turn: 3, breath: 0.12, hz: 3.4 }, goal: { x: 354, k: 0.5, dull: 0x6a5a98, pop: 1.7, popS: 0.5 }, spark: { every: 0.03, art: { n: 1, size: 0.6, v: 160, r: 12 } }, streaks: 9, least: 0.03, dim: 0.5,
    back: { waitS: 0.45, s: 0.8, standS: 0.35, streaks: 24 },
  },
  /** the button and the plate breathe, a light runs over them */
  button: { breath: 0.016, breathHz: 3.4, halo: { kx: 9.6, ky: 3, a: 0.6 }, sheen: { every: 1.9, s: 0.85, a: 0.5 } },
  plate: { line: { k: 0.94, room: 740, grown: 1.2 }, swing: 0.022, swingHz: 2.3, sheen: { every: 2.3, s: 0.8, a: 0.7 }, twinkle: { every: 0.5, x: 372, y: 30 } },
  /** the blurred pieces of the videos on the stage are in its warm light */
  film: 0xffd2a4,
  /** a purchase: a column of light and a fountain of coins out of each chest; the blow where the videos meet; coins go on falling */
  joy: {
    /** the light the videos fly into */
    core: { from: 2, k: 9, streaks: 12 },
    /** the paid stars leap off the podium's rim, `lift` over the window (the balance in it is read all the time), each into one of the chests, one after another */
    paid: { lift: 205, n: 18, every: 0.028, s: 0.5, g: 5200, wide: 520, size: 74, more: 50, flip: 9 },
    column: { kx: 4.4, ky: 3.6, s: 1.25, a: 1, inS: 0.12, tint: 0xffcf80 }, coins: 9, streaks: 14,
    /** `pop`: how much bigger the star of light is at each blow, how quickly that goes, a s */
    rays: { pop: 0.6, popOut: 5, tint: 0xffc85a, k: 2.7, k2: 3.5, a: 0.75, a2: 0.95, turn: 0.17, turn2: -0.11, breath: 0.05, hz: 3.1 }, meet: { streaks: 30, coins: 26 },
    /** «×3» strikes on it; then coins are thrown up from both ends of the podium, twice */
    slam: { streaks: 18, press: 30 }, wells: { at: [0.42, 0.8], x: 430, y: 470, coins: 12, streaks: 6 },
    rain: { every: 0.12, s: 3.2, coins: { v: 260, size: 60, sizeMax: 120, g: 900, life: 2.3 } }, hoops: { from: 0.5, to: 4.8, s: 0.65, a: 0.9 },
  },
} as const;

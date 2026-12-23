// The look of a won discount in «Барабаны» (games/reels/saleReveal.ts, sale.ts, saleLight.ts, curtain.ts, chest.ts): three tags gather into
// one, «−25 %» is born on it, the velvet closes behind it, it flies up into the sign; then the stage of chests: how they land, knock and
// glitter, how the price is cut, what a purchase looks like. Units of the stage 1170 wide, times in s, turns in rad.
type P2 = readonly (readonly [number, number])[];

export const prizeLook = {
  colors: { gold: 0xffb84a, warm: 0xffdc96, amber: 0xff9a34, white: 0xffffff, violet: 0x9a5cff },

  /** The velvet: its net (points across and down a tile, tiles on the height); the share of the picture that is the braid and how wide it is hung;
   *  the picture's repeated rows; the links of the chain it hangs by: [pull, drag]; the ripple of the folds; how the halves strike */
  curtain: {
    over: 22, net: [26, 8], tiles: 2, braid: 0.118, braidW: 68, wrap: 0.0034, half: 0.96,
    links: [[210, 15], [120, 9.5], [80, 7]] as P2, bounce: 0.34, press: 3, pressMost: 0.3,
    folds: 21, slant: 3.2, hz: 5.5, waveMost: 40, wave: 13, waveTop: 0.18, idle: 4, edge: 0.55, scallop: 14, lift: 30, liftMost: 90, tick: 0.008, most: 0.05, gone: 0.004,
    shade: { a: 0.75, w: 240, h: 1.5 }, dusk: { tint: 0x14002c, a: 0.95, w: 1.7, h: [760, 520] },
    dust: { rows: 9, n: 2, wide: 40, lag: 0.028 },
    /** the hem has come to rest after the rail */
    settleS: 0.24,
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
    haptic: 1, flash: { a: 0.5, s: 0.26 }, burst: { from: 0.5, k: 2.35, inS: 0.26, turn: 0.32, breath: 0.05, hz: 4.6, a: 0.95 }, rays: { from: 0.4, k: 1.9, a: 0.55, turn: -0.2, s: 0.4 }, glow: { k: 13, a: 0.75 },
    hoops: [[0, 0.4, 3.9, 0.55], [0.09, 0.3, 2.7, 0.6]] as readonly (readonly [number, number, number, number])[], hoopA: 0.95,
    streaks: 26, coins: 18, shake: { y: 15, s: 0.4 }, camera: { k: 0.05, s: 0.55 },
    tag: { k: 3.05, from: 0.55, y: -215, turns: 3, s: 0.62, hz: 13, damp: 6.5, amp: 0.2, sway: 0.05, swayHz: 2.4, bob: 9, edge: 0.05 },
    /** «−25 %»: when after the blow the first one strikes, the next one's lag; the middles' advance; how it comes down; what each strike does to the tag */
    sum: { at: 0.3, lag: 0.085, s: 0.13, from: 3.1, k: 1.5, y: 150, w: { minus: 146, digit: 166, pct: 250 }, over: 0.16, overS: 0.3, knock: 0.05, streaks: 6, hot: 0.42, breath: 0.022, breathHz: 5, gleam: { every: 1, s: 0.55, a: 0.75, wide: 1.6 }, last: 14 },
    /** it stands so long before the velvet starts */
    hold: 0.3,
    twinkle: { every: 0.13, x: 430, y: 170 },
  },
  /** up into the sign: it crouches, stretches, flies; what the sign does as it takes it */
  rise: { s: 0.46, crouch: 0.16, down: 60, end: 0.42, arc: 150, pow: 2, tagS: 0.26, tagDrop: 260, stretch: 0.16, hit: { streaks: 22, coins: 8, k: 0.16, s: 0.5, hz: 17, damp: 8, glow: { size: 900, grow: 0.8, life: 0.4, fade: 3 } } },

  /** light of the stage: the ramp at the foot, the light that pours out between the halves */
  ramp: { n: 6, k: [4.4, 6.4], a: 0.5, y: 30, tint: 0xffa040, breath: 0.22, hz: 1.7, shut: 0.75, few: 0.01 },
  slit: { w: 5.2, a: 0.95, most: 700, tint: 0xffc46a, h: 1.25 },

  /** The stage. How the podium gives under a blow: units, how it rings out; the way each chest falls, how it stretches as it falls and is flattened */
  stage: {
    dip: { most: 34, damp: 7, hz: 21, chest: 16, mid: 24, hit: 30 },
    fall: { from: 1150, s: 0.36, gap: 0.2, stretch: 0.16, wide: 1.2, flat: 0.72, settleS: 0.75, tilt: 0.05 },
    /** what a landing throws up: dust to both sides, sparks along the foot, a ring of light on the podium, the lamps */
    dust: { n: 9, v: 420, up: 90, size: 170, sizeMax: 330, grow: 1.2, life: 0.95, fade: 1.7, drag: 2.6, a: 0.55, tint: 0xe0c0ff, wide: 150 },
    streaks: 14, ring: { from: 0.6, to: 3.6, flat: 0.24, s: 0.6, a: 1, y: -16 }, lamps: 0.7,
    /** the wheel and what shines behind it */
    wheel: 0x9f86d6, light: { a: 0.85, tint: 0xff9a50, k: 10 }, beams: { a: 0.3, w: 5.2 },
  },
  /** At rest: a chest breathes; one after another something in them knocks on the lid (`thumps`: when, how hard), light leaks out under it; the gold glitters */
  chest: {
    breath: 0.011, breathHz: 2.1, first: 0.9, every: 1.15, thumps: [[0, 0.75], [0.17, 0.55], [0.34, 1.1]] as P2, thumpS: 0.15, lid: 74, tilt: 0.055, hop: 20, squash: 0.045, lock: 0.3, lockHz: 34,
    leak: { y: -292, kx: 5, ky: 1.25, a: 1, out: 0.3 }, sparks: { n: 3, size: 0.75, v: 420 }, sparkY: -300, sparkW: 420,
    poofY: 120,
    twinkle: { every: 0.24, at: [[-250, -400], [248, -400], [0, -440], [-180, -250], [190, -250], [0, -150], [-270, -90], [270, -90], [-300, -300], [300, -300]] as P2 },
  },
  /** the price: the old one is cut through with a blow, falls aside; the new one is struck in gold */
  price: { cutS: 0.09, cutK: 1.16, cutW: 62, jolt: 0.13, joltS: 0.4, joltHz: 34, asideAt: 0.34, nowAt: 0.4, slamS: 0.13, from: 5, great: 2.55, wide: 1.16, flat: 0.82, greatS: 0.42, nowS: 0.34, nowK: 1.42, keepK: 0.62, keepGap: 26, keepY: -14, streaks: 12, cutStreaks: 9,
    glow: { k: 3.6, ky: 1.35, a: 0.95 }, pulse: { first: 3, every: 1.7, s: 0.42, k: 0.09 }, hoop: { k: 3.4 } },
  /** the button and the plate breathe, a light runs over them */
  button: { breath: 0.016, breathHz: 3.4, halo: { kx: 9.6, ky: 3, a: 0.6 }, sheen: { every: 1.9, s: 0.85, a: 0.5 } },
  plate: { line: { k: 0.9, room: 760 }, swing: 0.022, swingHz: 2.3, sheen: { every: 2.3, s: 0.8, a: 0.7 }, twinkle: { every: 0.5, x: 262, y: 26 } },
  /** a purchase: a column of light and a fountain of coins out of each chest; the blow where the videos meet; coins go on falling */
  joy: {
    /** the light the videos fly into */
    core: { k: 5.5 },
    column: { kx: 4.4, ky: 3.6, s: 1.25, a: 1, inS: 0.12, tint: 0xffcf80 }, coins: 9, streaks: 14, lift: 900,
    rays: { k: 2.7, k2: 3.5, a: 0.75, a2: 0.95, turn: 0.17, turn2: -0.11, breath: 0.05, hz: 3.1 }, meet: { streaks: 30, coins: 26 },
    rain: { every: 0.12, s: 3.2, coins: { v: 260, size: 60, sizeMax: 120, g: 900, life: 2.3 } }, hoops: { from: 0.4, to: 4, s: 0.6, a: 0.95 },
  },
} as const;

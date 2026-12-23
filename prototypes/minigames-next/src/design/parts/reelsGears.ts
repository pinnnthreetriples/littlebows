// The look of «Лови шестерёнки» (games/reels/catch.ts, games/reels/gears/): the clockwork bursts out of the emerald, eight jewelled gears fly
// about, a fuse burns round a great ring, each catch is a blow, the sum of the percents stands in light. And the plates and the glove of
// «Завод» (wind.ts, windFx.ts). Units of the stage 1170 wide, times in s, turns in rad.
type Pair = readonly [number, number];

export const gearsLook = {
  colors: { gold: 0xffb43c, warm: 0xffd98a, white: 0xffffff, ember: 0xff8a2a, night: 0x1c0440, lilac: 0xc79bff },
  few: 0.01,
  /** when a gear leaves the emerald, s from the start: in three volleys */
  out: [0, 0.09, 0.18, 0.5, 0.6, 0.7, 1.1, 1.2],
  /** where it is thrown first: how far from the middle (-1 to 1), how high (0 the ground, 1 the roof), its gait */
  lanes: [[-0.62, 0.86, 0], [0.1, 0.97, 1], [0.78, 0.76, 0], [-0.9, 0.5, 2], [0.42, 0.62, 1], [-0.28, 0.66, 2], [0.92, 0.42, 3], [-0.66, 0.36, 3]] as readonly (readonly [number, number, number])[],
  /** how the gears fly (units a second): each its own gait, light ones hang long, heavy ones spring; how near an edge they turn */
  run: {
    wall: 150, vary: 0.12, turnBack: 0.9, settle: 1.1, roofK: 0.25, rise: 1620, most: 900,
    lob: { g: 1500, v: 330, high: [800, 1400] as Pair }, toss: { g: 1750, v: 400, high: [700, 1250] as Pair },
    skip: { g: 1900, v: 470, high: [380, 760] as Pair }, float: { g: 1000, v: 380, high: [620, 1150] as Pair },
    /** two that come nearer than `apart` push each other away; under `core` they cannot get */
    apart: 460, push: 11000, core: 310, coreK: 14, young: 0.35,
  },
  /** a gear: the pictures, its size (the near ones are bigger), how it sways about an axis that turns, how thick it is */
  gear: {
    art: ["rl_ct_gear0", "rl_ct_gear1"] as const, royalEvery: 4, far: 0.96, near: 1.2, /** on a short field they are smaller */ short: { tall: 1500, least: 0.8 }, grow: { from: 0.2, s: 0.32, over: 1.9 }, touch: 235,
    tilt: 0.85, tiltHz: [2.1, 3.1] as Pair, axisHz: 0.45, spin: 1.7, flips: 1, flipS: 0.85, flat: 0.2, run: 700,
    /** its side: the plain edge laid so many times through its depth, a little darker at the back */
    rim: { n: 6, depth: 40, tint: 0xffffff, dark: 0xc08a78 },
    /** the crowned ones: the middle of their wheel in the picture, how they rock and lean the way they fly */
    royal: { ax: 0.5007, ay: 0.5586, near: 1.12, rock: 0.2, hz: 4.2, lean: 0.16 },
    /** the lamp up on the left: the face as it looks away from it and at it; the flash on the way */
    light: { x: -0.6, y: -0.8, dark: 0x8a5a6e, full: 0xffffff, rest: 0.72, amp: 0.62, at: 0.52, w: 0.13, a: 0.7 },
    halo: { k: 3.9, a: 0.62, amp: 0.2, hz: 7, tints: [0xffa52c, 0xb46bff] },
    tail: { ax: 0.93, k: 0.95, wide: 2.3, from: 420, full: 1300, a: 0.85 },
    /** «tap me»: a swell and a ring that runs out of it, one after another */
    call: { every: 0.95, s: 0.62, from: 0.55, to: 1.22, a: 0.75, swell: 0.07 },
    born: { streaks: 7, flash: 0.75 }, bounce: { streaks: 4 },
  },
  /** the dark over the reels; the ring with its fuse; the numbers in it */
  night: { a: 0.86, inS: 0.38, outS: 0.32 },
  ring: {
    art: "rl_ct_ring", d: 1130, y: 0.5, from: 0.35, inS: 0.5, over: 1.2, turnIn: -1.6, tint: 0x8f74b4, bright: 0xffffff, a: 0.9,
    lights: { n: 48, r: 0.428, k: 0.8, a: 1, off: 0.05, blow: 5, waveHz: 6, step: 0.5, hotK: 0.75 },
    head: { k: 0.46, beat: 0.18, hz: 23, glow: 2.4, every: 0.045 }, end: { s: 0.4 }, beat: { k: 0.07, s: 0.24 },
    count: { k: 1.55, from: 2.1, inS: 0.2, a: 0.8, rest: 0.18, /** while a «+5 %» is read: what is left of it, how fast */ under: 0.12, underRate: 18, fadeS: 0.7, tint: 0xf0d8ff, hot: 0xffffff },
  },
  fuse: { arts: ["rl_glow", "rl_fm_streak"], vMin: 120, vMax: 620, sizeMin: 34, sizeMax: 110, lifeMin: 0.18, lifeMax: 0.42, fade: 5, g: 700, drag: 1.5, align: true },
  /** the last second: everything runs quicker, the heart beats */
  hot: { at: 2, pace: 1.38, beats: [2, 2.34, 2.6, 2.8], blow: { punch: 0.55, lamps: 0.6 } },
  camera: { run: 0.035, hot: 0.03, punch: 0.035, damp: 6, ease: 7 },

  /** the way in: light is drawn into the emerald, the plate slams, flies to the arch, the emerald bursts */
  start: { charge: { n: 5, r: 620, near: 0.5, life: 0.34, size: 150, sizeMax: 290, fade: 6 }, gem: { glow: 5.4, star: 1.15, tint: 0x9e6d2b, turn: 3 }, turn: 9, shiver: 5, shiverHz: 60, flash: 3, streaks: 42, coins: 22, small: 16, shake: 16, spread: 1.25 },
  plate: {
    art: "rl_ct_plate", y: 0.45, k: 1.03, title: { w: 640, k: 1.48, one: 2.2, oneY: 8, grown: 2, y: [-41, 50] as Pair },
    /** the ribbon with the rule: it drops out from under the plate */
    rule: { y: 196, wordY: 8, face: 0.84, w: 760, at: 0.05, s: 0.24, over: 1.7 },
    hitAt: 0.32, fallS: 0.2, from: 1.7, turn: -0.09, squash: 0.09, damp: 9, hz: 24, streaks: 18, flash: 0.8,
    leaveAt: 1.1, backS: 0.12, back: 0.06, flyS: 0.26, end: 0.08, spin: 0.35,
    cogs: { x: 392, y: -96, k: 0.94, spin: 1.5 },
    /** a light runs round its gold rim and through the two rubies */
    lamps: { at: [[0, -127], [130, -127], [260, -126], [372, -108], [451, -5], [372, 108], [260, 126], [130, 127], [0, 127], [-130, 127], [-260, 126], [-372, 108], [-451, -5], [-372, -108], [-260, -126], [-130, -127]] as readonly Pair[],
      k: 0.42, halo: 1.25, haloA: 0.7, hz: 9, step: 0.785, pow: 6, dim: 0 },
  },
  /** a caught one: it swells white, bursts, its light flies to the counter */
  take: {
    swellS: 0.1, swell: 1.45, /** a finger that finds nothing: a small spark */ miss: { streaks: 3, flash: 0.2 }, flash: [1.2, 2] as Pair, hoop: [1.8, 3.3] as Pair, streaks: [14, 26] as Pair, coins: [7, 14] as Pair, small: [5, 9] as Pair, wave: [0.35, 0.9] as Pair, lamps: [0.35, 1] as Pair,
    /** it goes up along the near edge and turns in at the top: past the number, not over it; the farther the longer */
    comet: { s: [0.24, 0.36] as Pair, far: 1700, edge: 40, bow: 0.2, pow: 1.45, head: 0.42, headEnd: 0.24, long: 1.25, wide: 2.6, spark: 0.022 },
    land: { flash: 0.42, streaks: 6, coins: 3, k: 0.7 },
  },
  /** «+5 %» that leaps up from it: the later the bigger */
  score: { gap: -34, plus: 0.8, pct: 0.78, k: [0.62, 0.88] as Pair, from: 0.3, inS: 0.16, over: 2.6, up: 110, aside: 150, rise: 90, s: 0.8, fade: 0.2, last: 0.1, edge: 215, tilt: 0.07, roof: 130,
    /** one that stands where a new one leaps up is pushed over it (how near they may come, how fast it goes) or, under the roof, goes out */
    w: 360, h: 206, push: 16, most: 3 },
  comet: { arts: ["rl_glow"], vMin: 0, vMax: 90, sizeMin: 60, sizeMax: 130, lifeMin: 0.16, lifeMax: 0.3, fade: 4, g: 0, drag: 0 },
  streak: { arts: ["rl_fm_streak"], vMin: 700, vMax: 2300, sizeMin: 120, sizeMax: 330, lifeMin: 0.2, lifeMax: 0.46, fade: 5.5, g: 0, drag: 3, align: true },
  coin: { v: 520, vMax: 1500, g: 2400, drag: 0.5, flip: 7, flipMax: 16, size: 48, sizeMax: 100, life: 1.25, fade: 4 },
  small: { arts: ["rl_gear_g", "rl_star", "rl_gear_c"], v: 520, vMax: 1500, g: 2600, drag: 0.6, spin: 14, size: 40, sizeMax: 84, life: 0.95, fade: 4 },
  /** a blow: the burst, the hoop, the soft light under them */
  blow: { n: 6, s: 0.5, turn: 0.7, from: 0.35, hoopS: 0.46, hoopFrom: 0.3, hoopA: 0.95, glow: 4.6, glowA: 0.85 },
  wave: { push: 58, turn: 0.0028, speed: 2600, hz: 15, damp: 5.6, s: 1.1 },

  /** the end. Caught: the sum strikes tick by tick on the plate, rays behind it; then all of it dives into the emerald */
  fall: { hopS: 0.16, hop: 60, g: 5200, vx: 150, fadeY: 260 },
  last: {
    at: 0.36, all: 0.36, stay: 1.7, allStay: 2.45, awayS: 0.42, y: 0.46, from: 1.45, inS: 0.2,
    digits: { y: 0, k: 0.92, step: 160, plus: 160, pct: 215, land: 0.42, landS: 0.4, lit: 0.5, breath: 0.02, hz: 5 },
    /** all eight: «+40 %» stands, trembles hotter and hotter, and leaps to «100 %», here and on the arch at once */
    leap: { at: 0.56, from: 0.22, shiver: 7, hz: 70, swell: 0.1, hot: 0.55 },
    ribbon: { art: "rl_sc_btn2", y: 236, k: 0.92, w: 850, line1: -29, line2: 36, grown: [1.1, 1.2] as Pair, at: 0.3, s: 0.32, from: 0.3, over: 1.6 },
    rays: { k: 2.5, a: 0.8, turn: 0.28, inS: 0.07 }, glow: { k: 11, a: 0.6 }, burst: { k: 1.7, a: 0.7, turn: 0.4 },
    /** a blow on it: all its light bursts out from behind the plate, so much bigger, and settles (a s); before it only the hoop. The sum stays clean: sparks and coins fly from the plate's two ends */
    blow: { pop: 1.15, out: 6.5, hoop: 4, side: 470 },
    crown: { y: -212, k: 0.95, from: -760, at: 0.66, s: 0.24, ring: 0.1, ringHz: 26, ringDamp: 8 },
    twinkle: { every: 0.11, w: 520, h: 230, size: 60, sizeMax: 130, life: 0.45, fade: 4, turn: 2.4 },
    streaks: 28, coins: 20, rain: 1.6, fire: { every: 0.24, x: 430, y: 620, k: 0.95, hoop: 1.5, streaks: 8 }, dive: { back: 0.1, spin: 0.5, end: 0.06 }, gem: { flash: 1.7, streaks: 16, turn: 6 },
  },
  /** the glove: where its finger tip is in the picture; a poke lasts `every` s and its shares: it hangs, drops, presses, lifts off */
  hand: { k: 1, ax: 0.012, ay: 0.985, every: 0.7, from: 0.26, hit: 0.44, deep: 0.5, lift: 0.6, free: 0.74, dx: 118, dy: -132, sink: 12, swing: 0.1, bend: 0.08, near: 0.14, squash: 0.06, over: 1.5, inS: 0.14, outS: 0.1,
    shadow: { color: 0x14032c, dx: 52, dy: 70, least: 0.14, a: 0.55, far: 0.25 },
    /** «Лови шестерёнки»: nobody has caught any so long after the burst: it shows how; how quickly it follows its gear */
    late: 0.7, follow: 22, home: [0.5, 0.55] as Pair, turn: 0.52 },
  /** nobody caught any: a small plate that sinks a little with a sigh, the last gear rolls away along the console */
  sigh: { at: 0.16, stay: 1.26, art: "rl_sc_btn2", k: 1.04, w: 860, y: 0.5, drop: 40, inS: 0.3, outS: 0.24, 
    /** it falls like the others, a little smaller, strikes the console's rim, springs off it and rolls to the farther side, `s` for the width of the stage */
    roll: { s: 0.86, y: -92, bow: 78, k: 0.72, smallS: 0.4, hop: 74, hops: 3, damp: 0.75, slow: 0.4, r: 96, calmS: 0.25, flash: 0.35, streaks: 7 } },

  /** «Завод»: its words on violet enamel, the glove, what a tap does (windFx.ts) */
  wind: {
    art: "rl_sc_btn2",
    /** where the glove points, from the middle of the field */
    point: { x: 40, y: 40 },
    /** a plate: how big, how far from the middle of the field it stands (a share of its height and units), the room for the word */
    plates: { hint: { k: 0.72, y: 0.25, dy: 0 }, more: { k: 0.54, y: 0.29, dy: 0 }, go: { k: 0.62, y: 0.29, dy: 0 }, peak: { k: 1, y: -0.04, dy: 0 }, lasts: { k: 0.86, y: -0.04, dy: 236, w: 800, grown: 1.12 } },
    /** in a row the ribbon drops out from under the plate once it has landed, s */
    lastsAt: 0.26, lastsFrom: 0.82,
    /** under the finger: a jewelled gear bites a tooth further, a flash, a hoop, small gears and stars thrown, lights with tails */
    stamp: { n: 5, s: 0.42, k: [0.74, 0.86, 1] as readonly number[], small: 0.42, from: 0.55, over: 1.2, inS: 0.09, bite: 0.62, biteS: 0.17, biteOver: 2.6, shadow: 0x14032c, shadowA: 0.55, shadowDy: 20, shadowK: 1.04, out: 0.4,
      flash: 0.62, hoop: 1.05, streaks: 5, flashSmall: 0.32 },
    shard: { arts: ["rl_star", "rl_gear_g", "rl_star", "rl_gear_c"], n: 4, vMin: 480, vMax: 1050, sizeMin: 46, sizeMax: 84, lifeMin: 0.34, lifeMax: 0.6, g: 2500, drag: 1.4, spin: 9, fade: 4, lift: 320 },
    /** a light flies from the finger to each of the two lamps the tap lights: its bow, its tail; the lamp bursts when it lands */
    fly: { n: 8, s: 0.26, arc: 260, k: 0.24, spin: 9, trail: 0.62, wide: 1.9, a: 1, tint: 0xffe0a0 },
    pop: { n: 8, s: 0.34, glow: 2.6, star: 0.42, tint: 0xffc445 },
    /** light runs up the bars between the reels: at a tap, at a stage, at the full wind */
    run: { x: [8, 291, 586, 876, 1162], s: 0.4, lag: 0.035, long: 1.5, wide: 1.5, a: [0.55, 0.8, 1] as readonly number[], grow: [0.75, 1.15, 1.35] as readonly number[] },
    /** the crown round the emerald: a jewel a tap, gold, then amber, then ruby; the 4th, 8th and 12th are bigger (console units) */
    crown: { r: 322, from: 194, to: 346, size: 68, big: 1.32, pop: 1.1, popS: 0.3, rate: 10, beat: 0.1, beatHz: 3.2, rim: "#6b3306", gold: "#ffd873",
      off: ["#4a1c22", "#22070d"], on: [["#fffbd0", "#ffcc22", "#c77a00"], ["#fff0c0", "#ff8a1e", "#b43c00"], ["#ffd9d0", "#ff2f4e", "#8a0420"]] },
    /** two pairs of jewelled wheels rise from behind the console, higher and faster with each stage (none, a tap, 4, 8, full), and sink as the reels brake */
    cogs: { rise: [-240, 20, 80, 135, 190], /** so deep they are behind the console and are not drawn (beside a narrow stage they would be seen) */ under: -200, speed: [0.6, 1.4, 2.4, 3.8, 9], x: 72, y: 84, k: 1.06, smallX: 262, smallY: 118, smallK: 0.62, kick: 7, damp: 4.5, stiff: 210, ease: 16, shadow: 0x14032c, shadowA: 0.6, dx: 10, dy: 16 },
    /** the climax: the reels sink into the night while the theatre draws breath, then the emerald bursts, the plate slams, the key turns over it */
    veil: { color: 0x1c0440, a: 0.62, inS: 0.2, outS: 0.24, stay: 0.3 },
    blast: { k: 3.8, hoop: 7, streaks: 30, coins: 16, bits: 12, spread: 1.15 },
    peak: { at: 0.06, from: 2.4, fallS: 0.15, outS: 0.16, away: 0.7, flash: 0.8, hoop: 4.2, streaks: 24, coins: 14, keyY: -246, keyK: 1.6, twist: 7, rays: 2.5, raysTint: 0xffc04a, raysA: 0.95, raysTurn: 0.5, raysS: 0.22 },
  },
} as const;

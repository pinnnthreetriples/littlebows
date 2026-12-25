// The discount's stage of «Барабаны», what it is built of: the sign on two ropes, the capsule under it, the podium's lamps, the cloth round it. The pictures are made by
// tools/make-marquee.py (its numbers are the same as here) and tools/make-discount.py; the code is games/reels/saleSign.ts, bulbs.ts, saleHall.ts.
type At = readonly (readonly [number, number, number])[];

/** how big each picture stands, units */
export const marqueeSize = {
  rl_sc_sign: [1080, 624], rl_sc_podium: [1140, 268], rl_sc_cap: [930, 176], rl_sc_crest: [174, 215.7], rl_sc_gem: [73, 102.4], rl_sc_tassel: [92, 188.2], rl_sc_star: [66, 62.3],
  rl_sc_swag: [460, 147.7], rl_sc_tie: [130, 146], rl_sc_rope: [44, 900], rl_sc_back: [820, 1500], rl_sc_floor: [964, 325], rl_sl_drape: [290, 1300],
} as const;

/** the lamps of one side, from below up or from the middle out: the other side is their mirror. x, y, how narrow the drum's turn makes one */
const SIDE: At = [[471, 575.3, 1], [471, 478.3, 1], [470.8, 380.9, 1], [427.4, 298.1, 1], [337.6, 261.4, 1], [244, 235.9, 1], [148.2, 218.3, 1]];
const DRUM: At = [[512.9, 120.2, 0.29], [485.8, 127.6, 0.423], [448.9, 134.5, 0.547], [403, 140.8, 0.659], [349, 146.4, 0.759], [288, 151.1, 0.843], [221.2, 154.9, 0.911], [150, 157.7, 0.96], [75.7, 159.4, 0.99]];
const both = (side: At, middle: At = []): At => [...side.map(([x, y, w]) => [-x, y, w] as const), ...middle, ...[...side].reverse()];

export const marqueeLook = {
  /** The sign, units from its middle line and from the stage's top. It swings about a point so high over that; on a screen that is higher it hangs so much of the rest lower */
  over: 700, lower: 0.3,
  rope: { x: 372, foot: 270 },
  frame: { y: 462 }, /** its lower edge: where the blow of its fall throws sparks; how tall all of it is, with its tassels */ foot: 760, tall: 900,
  /** a lamp: its lit glass, its light; what it burns with at the least, how much the running light adds; the flare of a blow, s */
  lamps: { at: both(SIDE), size: 52.6, glow: 1.25, base: 0.74, more: 0.8, flareS: 0.7 },
  /** the crest sits on the band with its ruby; the ruby has a play of its own in its setting */
  crest: { y: 149, gem: { y: -5.4 }, hop: 0.1 },
  /** a scroll at each side of it, painted for the left: its volute's middle in the picture and on the sign; how it is turned, how big; it breathes about the volute */
  scroll: { ax: 0.206, ay: 0.56, x: 237, y: 171, k: 0.92, turn: -0.33, breath: 0.02, hz: 1.3 },
  /** each hangs from its loop */ tassel: { x: 468, y: 676, k: 0.84 },
  star: { x: 382, y: 520, k: 0.98, turn: 0.13, hz: 1.1, breath: 0.07 },
  title: { y: 353, k: 0.9, room: 600 },
  /** the percent: in the great sum's figures; between two of them, how much of its box «%» fills */ sum: { y: 521, k: 1, gap: 12, pct: 278, room: 640 },
  /** after a purchase the word stands higher, three stars in a row under it: the middle one is the greatest */
  sold: { y: 408, k: 1.12, room: 700, stars: { y: 548, dx: 128, k: [1, 1.36, 1], lag: 0.07, s: 0.42, turn: 1.2 } },
  /** The capsule hangs on two hooks at the frame's lower edge. It comes up on the one, `open` rad down, and is clapped onto the other; its glass lies higher than its picture's middle; `turnS`: it
   *  turns over with another line, out and in, s */
  cap: { y: 707, dy: 10, hook: 392, k: 0.64, room: 640, open: 0.62, inS: 0.26, from: 0.72, slip: 0.95, slipS: 0.34, outS: 0.12, turnS: [0.09, 0.34] },
  /** What hangs swings after the sign: how quickly, how it dies away, how much of the sign's turn and of its fall it takes, how far it may go, rad; at rest it sways a little by itself */
  late: {
    tassel: { w: 7.5, damp: 1.7, swing: 2.1, fall: 0.0011, most: 0.75, idle: 0.028, hz: 1.35 },
    cap: { w: 11, damp: 3.2, swing: 0.55, fall: 0.00012, most: 0.12, idle: 0.004, hz: 0.9 },
    gem: { w: 23, damp: 4.5, swing: 1.6, fall: 0.0005, most: 0.2, idle: 0, hz: 1 },
  },
  /** the whole on its ropes: they give (a spring, units) and swing (rad); a slow sway at rest; it stretches under a blow */
  hang: { hz: 15, damp: 5.2, most: 60, w: 5.4, slow: 1.5, sway: 0.0042, swayHz: 0.85, stretch: 0.0011 },
  /** what a blow does, units a second and rad a second: the fall's end, the percent that slams in, the capsule's hook, a purchase, the words that burn */
  blows: { land: [820, 0.11], slam: [420, -0.05], clack: [190, 0.035], turn: [320, 0.05], burn: [260, 0.09] },
  /** the percent slams in: from how big, s; how flat it is struck, how it springs back; the word over it leaps */
  slam: { from: 1.34, s: 0.1, wide: 1.1, flat: 0.82, backS: 0.55, hop: 16, hopS: 0.09, homeS: 0.4 },
  /** now and then something on it glitters: every so many s, where */
  glint: { every: 0.9, at: [[-22, 118], [16, 172], [-382, 513], [382, 513], [-237, 166], [237, 166], [-468, 744], [468, 744], [-402, 700], [402, 700]] },
  /** the podium's lamps, from its left end to its right one, from the middle of the picture and from its top */
  drum: { at: both(DRUM, [[0, 159.9, 1]]), size: 48.5, glow: 1.05, base: 0.74, more: 0.8, flareS: 0.7, /** how much a chest that lands flares them */ land: 0.6 },
  /** The cloth behind the stage: a net of so many points; its folds ripple, the lower the more: units, waves across, how they lean, rad a s; a blow stirs it */
  cloth: { net: [15, 7], a: 3.4, folds: 15, slant: 4, hz: 0.75, lift: 1.6, stir: 20, calm: 1.6, most: 14 },
  /** the side curtains: how wide, how much of one hangs beside the stage, how far under the floor's edge the hem is; the clasp and its tassel, from the stage's edge and in the share of the height */
  drape: { w: 244, off: 30, /** so much of that stays out as they swing in: the picture's own soft edge */ spare: 10, /** so much farther in beside the pillars of a wide screen */ beside: 40, low: 100, knot: 0.505, tie: { x: 32, k: 0.96 }, tassel: { x: 32, dy: 44, k: 1.2 } },
  /** the swags in the upper corners: their middle from the stage's edge, how far over the screen's top, how big; how they sway */
  swag: { x: 66, up: 14, k: 1.22, turn: 0.012, hz: 0.8 },
} as const;

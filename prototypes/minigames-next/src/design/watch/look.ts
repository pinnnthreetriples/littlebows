// The watch of «Тапай, заводи»: its measures, its pieces, its materials. The solid is built from them in shape.ts, painted by shader.ts.
/** what turns by itself: a matrix of its own each */
export const PIECE = { body: 0, bezel: 1, marks: 2, hour: 3, minute: 4, crown: 5, gearA: 6, gearB: 7, gearC: 8, up: 9, down: 10 } as const;
export const PIECES = 11;
export const MAT = { gold: 0, rim: 1, dial: 2, lamp: 3, wall: 4, well: 5, steel: 6, hand: 7, ruby: 8, strap: 9, glass: 10 } as const;

export const watchLook = {
  /** two faces that meet flatter than this are one round face (the cosine between them) */ crease: 0.72,
  sides: 96,
  /** a stone of the bezel for each tap */ lamps: 12,
  dial: { z: 0.1 },
  bezel: { flutes: 60, stoneR: 0.878, stone: 0.052 },
  numeral: { r: [0.545, 0.555] as const, h: 0.2, high: 0.03, thick: 0.075, thin: 0.03 },
  gears: [
    { teeth: 26, r: 0.44, tooth: 0.05, z: -0.1, piece: PIECE.gearA, steel: false, x: 0.1, y: -0.04 },
    { teeth: 14, r: 0.23, tooth: 0.045, z: -0.03, piece: PIECE.gearB, steel: true, x: -0.36, y: 0.32 },
    { teeth: 12, r: 0.19, tooth: 0.045, z: -0.02, piece: PIECE.gearC, steel: false, x: -0.34, y: -0.4 },
  ],
  crown: { r: 0.19, stem: 0.05, long: 0.2, flutes: 18 },
  lug: { x: 0.5, r: 0.12 },
  strap: { wide: [0.4, 0.33] as const, thick: 0.075, tip: 0.78, steps: 30, /** how long a half is; where it leaves the case */ long: 1.8, y: 1.02, z: -0.1 },
  glass: { r: 0.79, z: 0.3, high: 0.13, angle: 0.8 },
} as const;

type Pair = readonly [number, number];
const TURN = Math.PI * 2;
/** How it moves. Times in s, turns in rad, places in units of the stage (1170 wide). */
export const watchMoves = {
  /** the case's radius on the stage; how strong the perspective is */ r: 318, eye: 0.19,
  /** the picture it is drawn into: so many radii wide and high, px a radius for each px the page draws */ target: { w: 3.1, h: 4.6, px: 130 },
  /** it floats: how it is turned at rest, how far it sways, how quickly */ rest: { x: 0.16, y: -0.3, swayX: 0.05, swayY: 0.09, hz: [0.31, 0.23] as Pair },
  /** it flies up out of the ruby, turning over */ enter: { s: 0.42, from: 0.08, x: 1.5, y: -TURN * 1.25, z: -1.1, over: 1.9 },
  /** A tap: the side under the finger goes down (rad a s: unwound, wound; never past `most`), it is pressed (its size), rolls a little; the crown and the hands are thrown on, the bezel clicks round by a stone; the strap cracks */
  tap: { tilt: [8.5, 14] as Pair, most: 0.95, press: [1.5, 2.6] as Pair, roll: [1.8, 3.4] as Pair, crown: 2.6, hands: TURN * 0.62, bezel: TURN / 12, whip: 0.16, flash: 1 },
  tilt: { stiff: 250, damp: 11 }, size: { stiff: 560, damp: 17 }, turn: { stiff: 210, damp: 10 }, bezel: { stiff: 900, damp: 34 }, crownRate: 26, handRate: 11, whipOut: 3.4, whipHz: 21,
  /** wound it stands bigger, trembles */ grow: 0.1, tremble: 0.022, trembleHz: 53,
  /** the two stages: it is thrown right over, round its upright and then round its level */ flip: { s: 0.46, over: 1.15, lift: 0.1, /** the strap is drawn in */ curl: 1.6 },
  /** it holds its breath: small, turned away, its hands run back */ breath: { k: 0.74, rate: 13, x: -0.35, y: 0.55, hands: -26, curl: 0.5 },
  strap: { curl: 1.75, wound: 0.35, in: 3 },
  /** a tap flashes for so long; how much lighter the hint's glove is; how near the middle a finger still tips it */ flashS: 0.2, glove: 0.6, near: 0.45,
  /** the hour hand is so much slower than the minute one, starts so far from it; the train's share of their turn, its small wheel's tooth in the gap */ hour: { slow: 4, from: 1 }, train: { k: 0.7, gap: 0.2 }, crownX: 1.04, /** the well's own clock */ whirl: 0.4,
  /** Wound to the top it is let go. `spin`: it whirls round its upright quicker and quicker, comes nearer. `swallow`: it faces the eye, its dial opens, the whole screen is wound up and goes in. `fold`: it goes into itself. `hush`: a point of light. `nova`: it bursts, the reels are back */
  storm: {
    spin: { s: 0.64, turns: 3, pow: 2.3, k: 1.14, hands: 95, crown: 60, whip: 0.42, curl: 0.7, x: 0.42, nods: 1.5, slow: 4, bezel: 14 },
    swallow: { s: 0.88, k: 1.5, open: 0.3, turns: 1.5, pow: 2.4, curl: 4.4, reel: 0.2, reelHz: 15, pull: 1.15, face: 0.3, tight: 0.7 },
    fold: { s: 0.17, turns: 1.1, to: 0.02 }, hush: 0.075, nova: 0.46, /** the point of light: in its heart, alone, as it bursts */ star: { heart: 0.35, point: 1.35, blast: 2.2 }, /** its word comes so long after it */ word: 0.12,
    /** a tap while it runs: a push, a flash */ push: 2.2,
  },
  /** not wound to the top it only goes into itself */ out: { s: 0.3, turns: 0.9, lift: 0.16, open: 0.6 },
  /** the coloured light on its edges: unwound, wound */ glow: { color: [0.62, 0.22, 1] as const, a: [0.35, 0.8] as Pair },
  /** hands quicker than this (rad a s) are drawn as a fan */ blur: 46,
  /** what flies out of the burst: stones, stars, small wheels */
  nova: { n: 34, arts: ["rl_gear_g", "rl_p_cards_back", "rl_wd_stone", "rl_gear_g", "rl_p_cards_star", "rl_wd_stone"] as const, v: [900, 3300] as Pair, size: [50, 150] as Pair, life: [0.55, 1.15] as Pair, g: 1500, drag: 1.7, spin: 14, fade: 3 },
} as const;
/** The mouth: what is on the screen goes into the watch. Shares of the screen's height */
export const mawLook = { /** the picture of the screen: px of it a px of the page */ sharp: 1.25, twist: 8.5, nova: 1.35 } as const;

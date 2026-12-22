// The four shows of a won video in «Барабаны» (games/reels/video/): the reels that make the picture themselves, the carousel, the conjurer's
// cards, the jewelled egg. Units of the stage 1170 wide, times in s, turns in rad. What they share with each other is in `film` of reels.ts.
const TAU = Math.PI * 2;

export const videoLook = {
  /** the eye's distance from the picture's plane; the field's height everything is laid out for; the wait before a touch counts */
  eye: 2400, tall: 1500, ready: 0.3,
  /** a tap makes the way in so much quicker */
  quick: 2.4,
  title: { w: 900, k: 1.5, s: 0.26, from: 2.4, over: 2, breath: 0.03, hz: 7 },
  dial: { digit: 1.6, hotAt: 2, hotTint: 0xff8a7a, tick: 1.12, hot: 1.3, tickS: 0.3 },
  /** the two signs of the choice: the clapper, the key */
  sign: { icon: 0.74, key: 1.02, keyTurn: -0.6, glow: 3.4, low: 0.55, hit: 130, sway: 26, hz: 4.4, near: 0.5, away: 0.75 },
  /** the key: leaps out, hangs in the light, whirls up to the counter */
  key: { k: 2.2, bornS: 0.36, over: 2.6, tilt: -2.4, sway: 0.09, swayHz: 9, hold: 0.66, flyS: 0.42, toX: 583, toY: 280, arc: 170, end: 0.25, whirl: TAU,
    trail: { n: 2, size: 0.8, v: 130, r: 24 }, land: { n: 18, size: 0.9, v: 380 } },
  /** 1. the reels are three-sided pillars: paper, sapphire, ruby, pieces of the video; they whirl and stop one after another into one big picture */
  mosaic: {
    back: 0x050a26, dark: 0.42, side: 1.35, dimTo: 0.72,
    /** each reel: when it starts, how many sides go by, when it stands; the share of the way it speeds up and slows down */
    start: 0.18, lag: 0.07, sides: [9, 12, 15, 18], stands: [1.25, 1.6, 1.95, 2.35], up: 0.22, down: 0.34, bounce: 0.13, freq: 20, damp: 7,
    /** the last one hangs on the edge of the video, shivers, falls into it */
    hang: 0.42, hangS: 0.55, fallS: 0.14, shiver: 0.012, shiverHz: 60,
    thud: { y: 20, s: 0.28, sparks: { n: 14, size: 0.9, v: 460, r: 130 }, glow: 0.8, glowS: 0.35 },
    rods: { over: 90, thin: 0.8, from: 2100, s: 0.34, lag: 0.03, out: 0.4 }, lamps: { n: 24, k: 0.44, first: 0.0761, step: 0.03686, off: 0.1, on: 0.5, a: 0.95, hot: 0xff7a5a, tint: 0xbfe6ff },
    beam: { k: 14, w: 1.1, a: 0.8 }, flash: 0.35,
    title: { y: -0.27, at: 0.12, out: 1.1, outS: 0.22 }, hero: 1.3, stars: 40, sparks: { n: 40, size: 1.1, v: 1100 },
    icon: 560, dial: { y: 0.4, k: 0.5, s: 0.35 }, signs: { x: 455, y: 0.4, s: 0.4 },
    /** the finger: how far it turns them, how quickly each follows (the nearest first), the breath while they wait */
    turn: 0.0062, most: 1.25, soft: 0.6, rate: 26, rateLag: 5, breath: 0.035, breathHz: 2.4, wave: 0.7,
    /** chosen: they fall into the colour one after another; it shines; they roll back into paper */
    go: { s: 0.34, lag: 0.06, power: 0.7, hold: 0.62, stars: 18, back: 0.42, backLag: 0.07, stay: 0.1 },
    fly: { popK: 0.25, s: 0.45, pull: 120, x: -420, up: 260, k: 0.55, trail: { n: 3, size: 0.9, v: 160, r: 40 } }, keyAt: 0.06, keyStay: 0.3,
    /** nobody chose: the lamps are out, the pillars turn their backs one by one, each with a puff */
    lost: { lag: 0.14, s: 0.4, dim: 0.35, smoke: 5, y: [-0.24, 0.16, -0.05, 0.26], hold: 0.35, back: 0.45 },
  },
  /** 2. the carousel: a canopy comes down, a platform up, the frames and the horses whirl; the one with the video steps out */
  carousel: {
    pitch: 0.12, veil: 0.8, n: 6, r: 410, y: 40, panel: 430, horse: 390, horseTint: 0xffffff, bob: 34, bobHz: 5, dark: 0.3,
    roof: { w: 1150, sink: 100, from: 900, at: 0.12, s: 0.5 }, base: { w: 1130, lift: 120, from: 700, at: 0.2, s: 0.5 }, pole: { w: 300, n: 4, step: 0.93, dim: 0.8 },
    in: { at: 0.45, s: 0.6, from: 1700, lag: 0.03 }, run: { at: 0.45, s: 2.0, turns: 3, up: 0.12, down: 0.5 }, thud: { y: 22, s: 0.3 },
    /** the canopy's sockets, shares of it from its middle */
    lamps: { n: 12, y: 0.3734, xs: [-0.4496, -0.3807, -0.3125, -0.2442, -0.1766, -0.1077, 0.1117, 0.1806, 0.2495, 0.3164, 0.3847, 0.4490], k: 0.95, blink: 14, tint: 0xffd27a, hot: 0xff7a5a }, dial: { y: 0.3435, k: 0.44 },
    /** it steps out: waits, comes nearer, stands */
    out: { wait: 0.14, s: 0.36, dip: 0.1 }, big: { w: 940, open: 0.846, down: 0.0376, y: 70 }, title: { y: 690, at: 0.14, out: 1.05, outS: 0.22 }, hero: 1.25, stars: 38, sparks: { n: 40, size: 1.1, v: 1050 },
    /** while the choice stands: the big frames lie on a ring of their own */
    arc: { r: 980, sep: 1.02, turn: 0.0036, soft: 0.5, dim: 0.45, sway: 0.03, swayHz: 2.2 }, idle: 0.35, icon: 1.9, signs: { x: 440, y: 0.29 },
    go: { s: 0.36, power: 0.7, hold: 0.55, stars: 18, awayS: 0.5, spin: 9, stay: 0.1 }, fly: { s: 0.5, x: -1000, up: 420, z: -500, turns: 1, pull: 0.12, trail: { n: 3, size: 0.9, v: 160, r: 60 } }, keyAt: 0.2,
    lost: { backS: 0.4, spinS: 1.0, spin: 26, tight: 0.12, smoke: 20, power: 0.6, stay: 0.55 },
  },
  /** 3. the conjurer: every place of the field turns into a card, they whirl up, fold into a deck, one flies out and opens */
  cards: {
    veil: 0.84, n: 16, w: 250, h: 350, flip: { at: 0.08, lag: 0.045, s: 0.3 }, dark: 0.32,
    whirl: { at: 0.85, s: 1.0, turns: 2.6, r: 470, tall: 760, squash: 0.55, tumble: 1, tilt: 0.35, big: 1.25 }, fold: { at: 1.72, s: 0.34, dx: 1.6, jitter: 0.1 },
    hero: { at: 2.12, s: 0.52, w: 700, h: 980, turns: 2, from: 0.36, y: -10, jump: 260, open: [0.83, 0.86], thud: 20 }, title: { y: -640, at: 0.12, out: 1.05, outS: 0.22 }, hold: 1.2, stars: 40, sparks: { n: 40, size: 1.1, v: 1100 },
    fan: { n: 12, w: 330, h: 462, y: 560, r: 1030, a: 0.56, s: 0.45, lag: 0.02, shake: 0.02, hz: 2.2, near: 0.14, grow: 0.12, fold: 0.35, icon: 0.6, iconY: -110 },
    /** the clock: every half a second one of the fan's cards falls */
    fall: { s: 0.7, down: 1500, side: 260, turn: 2.4 },
    dial: { y: 500, k: 0.46, s: 0.3 }, signs: { x: 440, y: 400 }, lean: { x: 0.9, turn: 0.0035, most: 0.7, roll: 0.0009, sway: 0.05, swayHz: 1.9, soft: 0.6 }, sheen: { w: 0.9, h: 11, a: 0.5 }, wash: { k: 9, a: 0.5 },
    deal: { gatherS: 0.4, s: 0.32, back: 0.18, x: -1300, spin: 7, power: 0.6, stars: 14, stay: 0.15, deckK: 0.5, trail: { n: 4, size: 1, v: 200, r: 60 } },
    melt: { s: 0.72, turns: 4, power: 2.2, k: 0.4, scatter: 1100, stay: 0.4 },
    lost: { backS: 0.34, s: 0.62, turns: 3, k: 0.1, smoke: 22, power: 0.6, stay: 0.7, down: 1300, side: 700 },
  },
  /** 4. the jewelled egg: it falls onto the field, light beats inside, its doors fly open; the choice rocks it */
  egg: {
    veil: 0.84, w: 716, h: 1066, y: -10, open: { w: 0.85, h: 0.82, y: -0.004 }, stand: { w: 680, sink: 66 }, crown: { w: 230, y: -0.535 },
    drop: { at: 0.16, s: 0.42, from: 2300, squash: 0.12, freq: 17, damp: 5.5, shake: 46, rock: 0.13, rockHz: 9, rockDamp: 2.6, dust: 9 },
    /** three beats of the light: when, how wide the doors give */
    beats: [0.98, 1.36, 1.68], beat: { s: 0.34, gap: 0.16, seam: [0.35, 11], grow: 0.35, shiver: 7, shiverHz: 62, sparks: { n: 9, size: 0.8, v: 520, r: 60 } },
    burst: { at: 2.08, s: 0.42, over: 2.4, wide: 2.05 }, title: { y: -700, at: 0.16, out: 1.1, outS: 0.22 }, hold: 1.3, stars: 42, sparks: { n: 44, size: 1.1, v: 1100 },
    /** the rim's sockets clockwise from the top, shares of the egg from its middle */
    lamps: { n: 12, at: [[0.0016, -0.4133], [0.2514, -0.3332], [0.3638, -0.1985], [0.4297, -0.0368], [0.4254, 0.1307], [0.3346, 0.2822], [0.0016, 0.4060], [-0.3324, 0.2822], [-0.4243, 0.1307], [-0.4308, -0.0368], [-0.3649, -0.1985], [-0.2503, -0.3332]] as readonly (readonly [number, number])[], k: 0.85, tint: 0xffd27a, hot: 0xff7a5a }, dial: { y: 0.532, k: 0.42, s: 0.3 },
    signs: { x: 0.62, y: 0.03 }, rock: { turn: 0.0016, most: 0.24, sway: 0.018, swayHz: 2.1, door: 0.5, doorIn: 0.35, wash: 0.6, washK: 8 }, breath: 0.006,
    shut: { s: 0.2, power: 0.6 }, keep: { hold: 0.3, crouch: 0.12, s: 0.5, x: -1100, up: 700, turn: -1.4, stars: 14, stay: 0.15, trail: { n: 4, size: 1, v: 200, r: 90 } },
    sell: { windS: 0.6, turns: 3, shake: 9, sinkAt: 0.35, sinkS: 0.45, sink: 1900 }, lost: { s: 0.75, shake: 16, k: 0.55, dim: 0x3a4a86, smoke: 24, power: 0.6, stay: 0.7 },
  },
} as const;

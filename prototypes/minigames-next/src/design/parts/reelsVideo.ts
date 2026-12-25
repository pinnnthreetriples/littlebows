// The show of a won video in «Барабаны» (games/reels/video/): the clappers of the line whirl into the middle one, which turns over at its place on the reels into a little window
// in the ruby frame with a piece of the video; that leaps out before the velvet; its words, the six seconds, the three ways out. Units of the stage 1170 wide, times in s, turns in rad, shares
// of the window 0..1. The window and its dial are laid out big and shown `place.k` of that.
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";
type Stops = readonly (readonly [number, string])[];

export const videoLook = /* @__PURE__ */ skinned({
  /** the eye's distance from the picture's plane; s to choose; how what flies to the counter gathers speed, how close the lights of its tail lie; how much quicker a tap makes the way in;
   *  how quickly the light, the dark and the red come to where they are told to go, a s; under what they are not seen */
  eye: 2400, think: 6, rush: 2.1, tailStep: 36, quick: 1.8, ease: 15, few: 0.004,
  colors: { gold: 0xffb84a, ember: 0xff8a2a, glass: 0x35105e, lilac: 0xd9b8ff, white: 0xffffff },
  /** how small the window is at its place on the reels, how big it is shown in the middle; how near that first place may be to the field's edges; how high all of it stands over the window's
   *  middle and under it (on a shorter field, under `tall`, all of it is so much smaller, `least` at the least) */
  place: { from: 0.48, k: 0.8, edge: 350, up: 690, down: 770, tall: 1545, least: 0.72, /** in a lower field the window is a little smaller still than all the rest: it sways clear of the medals */ low: 1.6,
    /** its leap to the middle: the blow of its pictures as they stop lets the velvet go (`drape` s after it), then it draws back and springs out (`at`); it leans back on the way; then it stands */
    drape: 0.04, at: 0.16, leap: { back: 0.06, backT: 0.1, freq: 15, damp: 0.62 }, tilt: 0.3, tiltS: 0.42, restS: 1 },
  /** the dark over the reels: while the window is born among the symbols, deeper in the breath before the clap; before the velvet there is none, but as the time runs out; under `few` it is not drawn */
  veil: { color: 0x14043c, reels: 0.34, hush: 0.6, a: 0, hot: 0.34, few: 0.01 },
  /** the lamps hold their breath with the clapper: how far they go out, how quickly, how quickly they come back, a s */
  gloom: { a: 0.85, out: 26, back: 40 },
  /** the console's half-dark while the video stands: its lamps burn */ desk: 0.35,
  /** the theatre's velvet: its colour under the window's; it shuts in `inS` out of the clap, opens in `outS`; the blow and the dust of its seam as the halves meet, `rows` handfuls */
  velvet: { tint: 0xb4a8f0, /** it hangs down behind the console's low sides, so far under the field's floor; the lights on it too */ under: 90, inS: 0.27, /** its hem has come to rest: nothing is seen under it */ sealS: 1.1, outS: 0.42, quake: 10, lamps: 0.6, rows: 7, dust: { n: 3, size: 0.6, v: 420, r: 30 } },
  /** Two rays from the arch's corners cross on the window before the velvet (they come from over the field's top): they sway, in the last seconds they beat, over the prize they are brighter and swing out */
  spots: { n: 2, up: 70, color: 0xe8dcff, stage: { x: 470, wide: 620, past: 1.5, a: 0.3, prize: 0.42, inS: 0.35, sway: 0.05, hz: 1.1, swing: 0.16 },
    /** its picture: soft at its sides (`soft` layers), bright at its source */ art: { w: 96, h: 192, top: 0.16, soft: 9, stops: [[0, "rgba(255,255,255,.9)"], [0.5, "rgba(255,255,255,.62)"], [0.8, "rgba(255,255,255,.42)"], [1, "rgba(255,255,255,0)"]] as Stops } },
  /** its words: «ВИДЕО!» over the window, what it has become under it. From how big they fall, how long, how they are pressed and ring, how they breathe, how they go */
  words: { y: -575, k: 1.02, from: 1.34, s: 0.13, pow: 3, press: 0.09, hz: 34, damp: 9, breath: 0.012, breathHz: 3.4, outS: 0.12, out: 0.35, /** «ПРИДЁТ В ЧАТ» on its ribbon under «ТВОЁ ВИДЕО!», `at` s after it; the letters: how big, over the picture's middle */ chat: { y: 560, k: 0.68, /** on a lower field it grows smaller by this power only: it is read there too; its half height that needs the room */ low: 0.35, half: 67, word: 0.86, room: 790, line: -18, at: 0.35, from: 1.15, s: 0.14, over: 1.6 }, power: 0.35, quake: 18, /** under the clapper, under the key: when after the blow it strikes */ yours: { y: 400, k: 0.94, /** wide as it is, it falls from nearer */ from: 1.12, at: 0.12, quake: 16, power: 0.3 },
    /** «НЕ УСПЕЛ!» in the smoke: when after the puff, how long it stands; then it breaks between its letters, in `outS`: where each piece ends (a share of the word), which way it flies, how far it turns; how they fall */
    lost: { y: -10, k: 1.02, from: 1.14, at: 0.2, quake: 14, stayS: 0.74, outS: 0.42, grow: 0.12, fall: 260, dust: 16,
      bits: [[0.1301, -190, -210, -0.7], [0.2748, -130, 60, 0.5], [0.4195, -110, -260, -0.35], [0.557, -30, 110, 0.6], [0.6864, 40, -300, 0.4], [0.8018, 90, 70, -0.5], [0.9462, 150, -230, 0.6], [1, 230, -60, 1.1]] as readonly (readonly [number, number, number, number])[] } },
  edge: { from: 0.78, to: 1.36, stops: [[0, "rgba(255,120,20,0)"], [0.45, "rgba(255,120,20,.07)"], [1, "rgba(255,120,20,.42)"]] as Stops },
  back: { a: 0.75, k: 18, /** the prize: how much wider and brighter it is */ prize: { k: 1.35, a: 0.72 }, /** the wheel of light behind the prize: two of them turn against each other, rad a s */ wheel: { k: [2.7, 2.1], a: 0.6, turn: [0.55, -0.8], from: 0.3, s: 0.34, over: 1.4, color: 0xa86cff, heart: 0xffb04a }, rays: { r: 640, a: 0.26, turn: 0.35 }, beams: { k: 3.1, a: 0.85, turn: 0.22, breath: 0.07, hz: 5 } },
  /** a blow: the round light out of its point, the flare, the rings, how the reels jump */
  blow: { flash: { a: 0.8, s: 0.3, from: 4, k: 11 }, flare: { from: 0.6, to: 3.4, s: 0.6, turn: 0.6 }, hoop: { from: 0.3, to: 7, s: 0.6, lag: 0.1, a: 0.75 }, shake: { y: 16, s: 0.5 }, streaks: 20 },
  /** what a blow does to the symbols round it: a wave runs through them, each is thrown away from it and swings back */
  wave: { push: 62, turn: 0.0028, speed: 2600, hz: 15, damp: 5.2 },
  /** the eye comes nearer to the reels while the pictures run and starts at a blow */
  camera: { run: 0.06, hold: 0.025, /** the last seconds: how much nearer yet, by the end and at each knock */ tense: 0.1, knock: 0.05, punch: 0.055, s: 0.5 },
  /** lights that fly out of a blow with a tail, and those that are drawn into what is about to happen */
  streak: { arts: ["rl_fm_streak"], vMin: 1300, vMax: 3000, sizeMin: 190, sizeMax: 460, lifeMin: 0.28, lifeMax: 0.55, fade: 5, g: 0, drag: 2.6, align: true },
  /** the streaks of the prize's blow leave the words under it free: so far from straight down, rad */ clear: 0.9,
  gather: { r: 620, near: 0.55, life: 0.42, size: 150, sizeMax: 280, fade: 6 },
  /** the gold catches the light, now here, now there */
  twinkle: { every: 0.24, size: 16, grow: 8, life: 0.55, fade: 3.2, turn: 2.4 },
  dust: { arts: ["rl_star", "rl_gear_g", "rl_star", "rl_star"], tints: [0xffffff, 0xffffff, 0xffe2a0, 0xffffff], /** out of the window, not over it: they begin so far from its middle */ from: 340, v: 1000, up: 380, g: 560, drag: 1.7, flip: 5, flipMax: 13, sway: 60, size: 26, sizeMax: 60, life: 1.1, fade: 2 },
  /** the arch's counter */
  counter: { x: 583, y: 280, sparks: { n: 14, size: 0.6, v: 900, r: 190 }, quake: 14, streaks: 12, wave: 0.7, glow: { size: 360, grow: 1.4, life: 0.42, fade: 3.4, a: 0.2 }, star: { size: 240, grow: 1.2, life: 0.34, fade: 3.4, turn: 2, a: 0.32 } },

  /** the clappers of the line whirl into the middle one, it lifts its arm higher with each, snaps it (`at`) */
  clap: {
    most: 4, k0: 0.372, k: 0.64,
    /** each leaps where it stands, one after another: how much later, how much bigger, how long */ wake: { lag: 0.05, pop: 0.24, s: 0.26 },
    /** Then they set off one after another: each draws back from the middle, so far, and flies there in a bow (a share of its way), all bows the same way round, quicker and quicker by `pow`; it turns, it is so big as it strikes */
    fly: { at: 0.06, lag: 0.08, drawS: 0.1, r: 64, s: 0.26, pow: 2.2, bow: 0.34, turn: 1, ghost: 0.86, trail: { n: 2, size: 0.5, v: 170, r: 55 } },
    /** at each blow it is so much bigger at once: how soon, how far past; how long it is pressed by it; the lights that fly, the blow, the lamps */ growS: 0.16, over: 2.6, gotS: 0.24, strike: { streaks: 7, quake: 7, lamps: 0.45 },
    /** it holds its breath with the lamps, and snaps */ hush: 0.56, snap: 0.64, at: 0.74, power: 0.95, quake: 16, lamps: 1, dust: 14,
    lean: -0.12, squash: 0.07, charge: [0.1, 0.3, 0.48], pull: 9, shiver: 0.035, shiverHz: 62, arm: { ax: 0.126, ay: 0.644, x: -206, y: -155, body: 70, open: -0.3, up: -0.72 },
    /** the places they have left do not gape: their symbols come back in so much light, when after the clap, how long */ faint: { a: 0.7, at: 0.3, s: 0.5 },
  },
  /** the pictures: `frame` one of them tall; `open`: how far from the middle the window shows them; how they smear as they run; the gold rule between them */
  strip: { frame: 732, open: 366, rows: 4, stride: 7, stretch: 0.35, rule: { h: 8, color: 0xffc64d, a: 0.6 },
    /** the lamp of a cinema in them: warm; the picture once more as light, how strong, how much less of it under what lies on the glass */ film: 0xffecd8, echo: 0.34, echoLess: 0.75 },
  spare: { n: 5, fps: 0.9, /** each stands so much of its time */ stand: 0.62, /** how much of the lamp they need */ dim: 0.2, zoom: 0.07 },
  /** the clapper turns over in `turnS` into the window at its place on the reels; `frames` pictures run by in it for `s` s from the clap, slower and slower by `pow`. They stop with a blow; then it leaps out (`place`), so long after the
   *  stop its word strikes (`word`) and its medals come (`signs`), and `end` s after the clap the choice begins */
  run: {
    turnS: 0.95, turns: 1.5, soft: 1.35, out: 2.6, thin: 0.03, hop: 90, small: 0.62, near: 0.42, swell: 0.14, back: 0.35, pop: 0.2, popS: 0.55, dustV: 0.8, s: 1.4, frames: 13, pow: 1.7, fast: 14, feel: 10, glow: 0.8, word: 0.54, signs: 0.5, end: 2.42, /** a medal was pressed before: the choice begins so long after the stop */ wishS: 0.58,
    /** a picture that comes by strikes the frame, the slower they run the more it is felt: how far it gives, how it nods, how the light and the lamps answer, how long */
    tick: { y: 34, nod: 0.16, glow: 0.6, lamps: 0.35, s: 0.16 }, /** the lamps as the pictures stop */ lamps: 0.8,
    /** it sways a little as it hangs there: rad, how quickly */
    sway: 0.2, swayHold: 0.07, swayHz: 2.6, nod: 0.6, blinks: 3, blinkS: 0.2,
  },
  /** the window: the ruby frame of the videos over the chests, round a square (tools/make-video-frame.py) */
  gate: {
    grid: 6, power: 0.7, dust: 14, art: { w: 880, h: 960, x: 0, y: 0 },
    /** The lamp behind the pictures, added to them: a dark one is never an empty square. A soft light and the same one so much wider: its colours, how strong; warmer and stronger as the time runs out */
    lamp: { heart: { tint: 0x7a50ff, a: 0.36, cut: 0.94 }, wide: { tint: 0x5a34d8, a: 0.46, cut: 0.5 }, /** a piece so bright (0..255) needs all of it, so bright `least` of it */ dark: [40, 120], least: 0.25, hot: 0xff3e6c, hotA: 0.5 },
    flood: { a: 0.45, from: 0.2, to: 0.95, stops: [[0, "rgba(255,255,255,.4)"], [1, "rgba(255,255,255,.95)"]] as Stops },
    shade: { from: 0.55, to: 1.35, stops: [[0, "rgba(20,4,50,0)"], [0.6, "rgba(20,4,50,.18)"], [1, "rgba(20,4,50,.6)"]] as Stops },
    glint: { w: 190, lean: 220, a: 0.5, s: 0.9, /** while the choice stands it comes again, s */ every: 2.2, stops: [[0, "rgba(255,255,255,0)"], [0.5, "rgba(255,250,235,.9)"], [1, "rgba(255,255,255,0)"]] as Stops },
    /** the line of the time in the frame's enamel: the middle of its bars (half across, half down), how wide its light and its heart are; it runs under the rubies (their middles, so near none of it is seen, how softly
     *  it goes in) and the scrolls; the spark at its end comes up in `sparkIn` of the time; the comet: a share of the way long, rounds a s */
    line: { x: 392, y: 400, points: 128, halo: 84, haloA: 1.1, core: 22, gem: { x: 385, y: 397, r: 50, soft: 36, /** its light while its share of the time lasts; as the spark goes by */ glow: 1.7, a: 0.5, beat: 0.35, flash: 1.6, wide: 0.035, tint: 0xff3a6c }, scroll: { x: 196, soft: 30 }, white: 0xffdf8c, dye: 0.6, spark: 1.1, sparkIn: 0.02, beat: 0.35, calm: 0xffb648, warm: 0xff9a3a, hot: 0xff6a1e,
      stops: [[0, "rgba(255,255,255,0)"], [0.25, "rgba(255,255,255,.12)"], [0.42, "rgba(255,255,255,.7)"], [0.5, "rgba(255,255,255,1)"], [0.58, "rgba(255,255,255,.7)"], [0.75, "rgba(255,255,255,.12)"], [1, "rgba(255,255,255,0)"]] as Stops,
      comet: { long: 0.4, wide: 60, dim: 0.25, hz: 1.1 } },
    stamp: { from: 0.15, clap: 0.78, key: 0.68, small: 0.7, ding: 0.1, clapTilt: -0.08, keyTilt: -0.6 },
  },
  /** the round on the crest of the frame: `y` over its middle; its light, the number */
  clock: { k: 0.92, y: 424, /** it goes in the moment of the choice, s */ outS: 0.18, glow: 3.2, glowA: 0.22, calm: 0xffc24a, hot: 0xff7a1e, cream: 0xfff3cf, hotDigit: 0xffe2b0, digit: 1.5, strike: 1.25, dim: 0.35, strikeS: 0.3 },
  /** the medals under the window, what each does under it (capitals `cap` high) */
  sign: { x: 292, y: 532, /** in a lower field they come nearer to one another by this power only: their words stay clear of the console's arc; for that they stand higher too, units */ apart: 0.35, rise: 80, /** they come out from under the frame, never over its glass */ from: 0.66, over: 2, k: 0.98, label: { y: 164, k: 0.4, /** in a lower field they stay as big as they are: so much lower for each time they are bigger than the medal */ drop: 4 }, s: 0.55, outS: 0.32, glow: 3.4, hit: 150, sway: 7, hz: 4.2, near: 0.13, ding: 0.1, beat: 0.08, shrink: 0.12, away: 0.25, low: 0.7,
    /** «ЗАБРАТЬ» leads: how much bigger each is, the colour of the light behind it and how strong it is */ lead: [1.12, 0.98], halo: [0x3cff9e, 0xff5a7c], haloA: [0.5, 0.26],
    /** while the choice stands each calls in its turn: when, how much later the other one, how often, how long; how much bigger it and its light grow */ call: { at: 0, lag: 0.45, every: 2.2, s: 0.42, k: 0.1, glow: 0.3 },
    /** under the finger: how much smaller, how quickly, a s */ dip: 0.16, dipRate: 45 },
  /** The last seconds strike over the window: a number so high (units), from how big it falls, how long, how it goes; the blow, the lamps for 3, 2, 1; less of it over a choice that is being made */
  count: { from: 3, h: 430, fall: 1.7, s: 0.12, pow: 4, a: 0.9, stay: 0.1, outS: 0.3, out: 0.86, /** the last one stays: how much of it is seen between two knocks, how it leaps with each; it goes with the choice in `goS` */ rest: 0.62, kick: 0.13, goS: 0.1, quake: [12, 8, 5], lamps: [1, 0.75, 0.55], hoop: 0.4, less: 0.75, y: 0 },


  /** while the choice stands. It grows warm from `warmAt` of the time; it trembles from `shiverAt`, from nothing to `shiver` units at the very end */
  hold: {
    follow: 1.05, shiver: 15, shiverAt: 0.42, shiverPow: 1.6, hz: 27, upright: 0.7, shiverTurn: 0.0011, breath: 7, breathHz: 2.1, lift: 18, near: 0.1, pulse: 0.05, yaw: 0.0026, lean: 0.0011,
    warmAt: 0.3, beatS: 0.7,
    /** The heart of the last seconds, for 1, 2, 3: when in the second it knocks (first as the number lands), how hard; how quickly it rises and falls, s; the blow and the lamps of a knock without a number */
    heart: { at: [[0.12, 0.38, 0.61, 0.81], [0.12, 0.58], [0.12]], k: [1, 0.85, 0.65], up: 0.035, down: 0.3, quake: 6, lamps: 0.8 }, dial: 0.1, redLow: 0.6, /** the light behind the window: under the finger, at a knock; so much more of it as the time runs out */ bright: 1.7, burn: 0.35, fan: 0.8, /** no further: it stays whole on the stage */ most: 140, fullS: 0.3,
  },
  /** A medal is chosen (the green one, the red one): in the same frame a light of its colour leaps out under it, with a ring and streaks; it swells to `pop` and flies into the window in `s`, gathering speed by `pow`, down to `k`;
   *  the other one drops. The window gives way to it (`brace`), and it strikes it: `knock`: how it swells under the blow, `flood`: the glass in the medal's colour; the sign is stamped on it in `stampS`. `light`, `hue`: the light behind the window
   *  meanwhile, how much of the medal's colour is in it */
  pick: { color: [0x5cffb0, 0xff6a84], s: 0.2, pow: 3, pop: 1.12, k: 0.6, wordS: 0.1, streaks: 10, quake: 8, lamps: 0.6, /** a light over the medal, for a moment */ flash: { size: 520, grow: 1.2, a: 0.8, life: 0.15, fade: 9 }, glow: { size: 1050, from: 0.7, a: 1, s: 0.26 }, hoop: { from: 0.7, to: 2.1, a: 1, s: 0.28 }, drop: { y: 260, s: 0.18 },
    brace: 0.05, knock: 0.12, knockS: 0.24, flood: 0.55, stampS: 0.05, power: 0.75, light: 1.2, hue: 0.6 },
  /** chosen: it turns like a coin, quicker and quicker, and on its edge it is the clapper or the key; that hangs in the light and flies to the counter,
   *  where it goes out from `outAt` of the way */
  trade: {
    homeS: 0.2, /** the medal strikes it */ spinAt: 0.2, at: 0.6, lift: 110, small: 0.8, turns: 1, pow: 1.25, /** the light behind it as it turns; how far the wheel has opened by the blow */ light: 0.8, wheel: 0.6, goldAt: 0.6, /** the gold on its glass at most; how much brighter its rim is; how much the thing on it grows meanwhile, in the swells of `ding` */ flood: 0.15, rim: 1.2, grow: 3.5, power: 1.5, dust: 24, pull: 14, pullAt: 0.24, quake: 24,
    bornS: 0.36, bornK: 0.5, over: 2.8, windS: 0.36, flyS: 0.6, /** its light flies with it and goes out over these shares of the way; the velvet begins to open so many s before it strikes the counter */ lightFrom: 0.45, lightOut: 1, partS: 0.22, end: 0.3, /** it is whole till it is behind the arch */ outAt: 0.96, sway: 0.05, breath: 5, breathHz: 4, wind: 60, trail: { n: 3, size: 0.45, v: 200, r: 40 }, comet: { arts: ["rl_glow"], vMin: 0, vMax: 60, sizeMin: 130, sizeMax: 200, lifeMin: 0.26, lifeMax: 0.36, fade: 3, g: 0, drag: 0 }, restS: 0.45,
    /** its feast: a fountain from behind it at the blow, handfuls out of both lower corners as the words strike and once more, `again` s later; for the key fewer; the lamps blaze */
    feast: { /** `lean`: how far from straight up, rad, `a`: more or less by so much; `wide`: from how wide a place; `lag`: not all at once, s; the words stay clear */ up: { n: 30, y: 170, lean: 0.62, a: 0.42, v: 1500, vMax: 2700, wide: 190, lag: 0.12 }, side: { n: 15, x: 40, lean: 0.02, a: 0.07, v: 1900, vMax: 3500, wide: 60, lag: 0.3 }, again: 0.42, /** it leaps with that */ thump: 0.14, thumpS: 0.26, key: 0.6, g: 3000, size: 58, sizeMax: 104, life: 1.7, fade: 3, flip: 7, flipMax: 15, arts: ["rl_bw_c0", "rl_star", "rl_bw_c0", "rl_cd_star", "rl_bw_c0", "rl_cd_back"], lamps: 1, laps: 2, lapS: 0.24 },
    /** what it turns into; `hold`: how long it hangs there before it winds up to fly: «ПРИДЁТ В ЧАТ» has to be read, the key goes out of its last leap */
    video: { hold: 1.2, k: 1.02, rest: -0.08, arc: -190, back: 200 }, key: { hold: 0.68, k: 0.92, rest: -0.5, arc: 190, back: 190 },
  },
  /** nobody chose: the lamps go out, the window gasps and is wrung smaller and smaller, then smoke; a puff: x, y, size, how much later, which way it turns */
  gone: {
    at: 0.44, homeS: 0.26, shake: 20, gasp: 0.07, nip: 0.3, swell: 0.4, fadeS: 0.36, paleA: 0.5, dark: 0.5, darkAt: 0.5, power: 0.7, pull: 16, pullAt: 0.02, dust: 20, dustV: 0.7, end: 1.02,
    life: 1.02, inS: 0.2, a: 1, thin: 1.5, from: 0.74, grow: 0.45, up: 560, spread: 0.4, swirl: 0.25, start: 1.6, roll: 0.9, tints: [0xffffff, 0xe2ccff, 0xf4e8ff, 0xcaa8f0],
    puffs: [[-335, -326, 2.0, 0.07, -0.92], [-93, -365, 1.63, 0.01, 0.73], [95, -341, 1.89, 0.0, -0.7], [320, -316, 1.79, 0.05, -0.57], [-336, -145, 1.6, 0.06, -0.89], [-78, -142, 1.68, 0.02, -0.77], [129, -139, 2.07, 0.05, 0.65], [334, -142, 1.67, 0.0, 0.91], [-338, 123, 1.95, 0.0, 0.91], [-117, 100, 1.84, 0.05, -0.63], [150, 151, 1.78, 0.03, 0.68], [351, 76, 1.62, 0.01, -0.56], [-365, 371, 1.83, 0.04, 0.89], [-146, 365, 2.0, 0.06, -0.72], [153, 322, 1.86, 0.03, -0.67], [379, 349, 1.76, 0.02, -0.9], [0, 0, 2.28, 0.13, 0.9], [-180, 120, 2.0, 0.06, 0.42], [200, -140, 2.34, 0.09, 0.63], [120, 240, 2.15, 0.06, -0.8], [-220, -200, 2.1, 0.07, -0.72], [20, -260, 2.37, 0.06, 0.59]] as readonly (readonly [number, number, number, number, number])[],
  },
} as const, home.video);

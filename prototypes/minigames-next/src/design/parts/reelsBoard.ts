// How the board of «Барабаны» moves (games/reels/states/boardMoves.ts; what it looks like: reelsStates.ts). Each face comes in its own way: a video claps like a clapperboard, the discount's
// lid is thrown open, the gears' turns in by teeth, the withdrawal's opens like shutters, «the prizes are over» falls and lies. All of it stands before the board hears a finger (`statesLook.deafS`),
// and its way out belongs to what comes next. Tracks of its clock, s; px of the main screen, shares of its size, rad.
import type { Track } from "./reelsRigs";

/** what the theatre feels of it: units of the quake, how bright all the lamps flare (`run`: and a light runs down them), how hard the console and the arch are shaken (below 0 the arch folds), how high the symbols hop */
export interface Blow { readonly at: number; readonly quake: number; readonly flare: number; readonly run?: true; readonly shake: number; readonly hop: number; readonly haptic: "land" | "tick" | "press" }
/** the way of the whole board. `about`: the point it turns and is stretched about, half-sizes from its middle; `far`: shares of the way to the counter (below 0) or to the console */
export interface Way { readonly s: number; readonly about: readonly [number, number]; readonly x?: Track; readonly y?: Track; readonly far?: Track; readonly kx?: Track; readonly ky?: Track; readonly turn?: Track }
/** how one of its parts comes, 0..1 of `s`; the last letter `spread` later than the first one, the second button too */
interface Part { readonly at: number; readonly s: number; readonly spread: number; readonly y: Track; readonly kx: Track; readonly ky: Track }
export interface Entry extends Way { readonly title: Part; readonly line: Part; readonly btn: Part; readonly blows: readonly Blow[]; /** the board that stood there is seen until then */ readonly swap?: number }

const POP = { s: 0.15, y: [[0, 9], [0.5, -4, "out"], [1, 0]], kx: [[0, 0], [0.45, 0.94, "out"], [0.72, 1.07], [1, 1]], ky: [[0, 0], [0.45, 1.26, "out"], [0.74, 0.9], [1, 1]] } satisfies Partial<Part>;
const ROLL = { s: 0.15, spread: 0, y: [[0, -8], [0.6, 1.5, "out"], [1, 0]], kx: [[0, 0.72], [0.6, 1.03, "out"], [1, 1]], ky: [[0, 0], [0.55, 1.14, "out"], [1, 1]] } satisfies Partial<Part>;
/** the button is pressed into the panel */
const KNOB = { s: 0.17, y: [[0, 12], [0.4, -3, "out"], [0.7, 1.5], [1, 0]], kx: [[0, 0.3], [0.4, 1.12, "out"], [0.68, 1.03], [1, 1]], ky: [[0, 0], [0.4, 1.18, "out"], [0.68, 0.9], [1, 1]] } satisfies Partial<Part>;
const WORDS = { title: { ...POP, at: 0.12, spread: 0.15 }, line: { ...ROLL, at: 0.21 }, btn: { ...KNOB, at: 0.23, spread: 0.035 } } as const;
/** heavy letters: they drop on their line and lie */
const LEAD = { s: 0.13, y: [[0, -12], [0.62, 0, "hit"], [0.78, -1.5, "out"], [1, 0, "in"]], kx: [[0, 0.7], [0.3, 0.92], [0.7, 1.08, "out"], [1, 1]], ky: [[0, 0], [0.3, 1.08], [0.62, 1.04], [0.72, 0.84, "out"], [1, 1]] } satisfies Partial<Part>;

const ways = {
  /** a clapperboard, its hinge at the lower left corner: it is drawn up, and claps */
  clap: {
    s: 0.44, about: [-1, 1], ...WORDS,
    kx: [[0, 0.3], [0.1, 0.97, "out"], [0.19, 1.02], [0.225, 1.035, "out"], [0.29, 0.985], [0.37, 1.004], [0.44, 1]], ky: [[0, 0.12], [0.1, 0.98, "out"], [0.19, 1.05], [0.222, 0.87, "out"], [0.285, 1.05], [0.36, 0.987], [0.44, 1]],
    turn: [[0, -0.08], [0.11, -0.3, "out"], [0.19, 0.012, "hit"], [0.25, -0.03, "out"], [0.32, 0.007, "in"], [0.38, -0.003], [0.44, 0]],
    blows: [{ at: 0.19, quake: 12, flare: 0.9, run: true, shake: 0.35, hop: 20, haptic: "land" }],
  },
  /** a chest's lid: a line of gold on its lower edge, thrown open upwards */
  lid: {
    s: 0.44, about: [0, 1], ...WORDS,
    kx: [[0, 0.22], [0.075, 1.05, "out"], [0.18, 0.955], [0.25, 1.02], [0.34, 0.995], [0.44, 1]], ky: [[0, 0.06], [0.08, 0.045], [0.18, 1.15, "out"], [0.24, 0.93], [0.31, 1.035], [0.38, 0.99], [0.44, 1]],
    y: [[0, 0], [0.08, 9], [0.19, -11, "out"], [0.27, 3, "in"], [0.35, -1], [0.44, 0]],
    blows: [{ at: 0.17, quake: 12, flare: 1, run: true, shake: 0.4, hop: 24, haptic: "land" }],
  },
  /** a wheel of the clockwork: tooth, tooth, home */
  cog: {
    s: 0.44, about: [0, 0], ...WORDS,
    kx: [[0, 0.12], [0.055, 0.5, "out"], [0.085, 0.48], [0.14, 0.8, "out"], [0.165, 0.78], [0.225, 1.06, "out"], [0.29, 0.98], [0.37, 1.005], [0.44, 1]], ky: [[0, 0.12], [0.055, 0.52, "out"], [0.085, 0.49], [0.14, 0.84, "out"], [0.165, 0.79], [0.225, 1.08, "out"], [0.29, 0.965], [0.37, 1.01], [0.44, 1]],
    turn: [[0, -1.1], [0.055, -0.74, "out"], [0.085, -0.78], [0.14, -0.35, "out"], [0.165, -0.38], [0.225, 0.05, "out"], [0.28, -0.022], [0.35, 0.007], [0.44, 0]],
    blows: [{ at: 0.05, quake: 3, flare: 0, shake: 0.05, hop: 0, haptic: "tick" }, { at: 0.13, quake: 5, flare: 0, shake: 0.15, hop: 0, haptic: "tick" }, { at: 0.21, quake: 12, flare: 0.9, run: true, shake: 0.5, hop: 18, haptic: "land" }],
  },
  /** two shutters thrown open from the middle: it is a window */
  shutters: {
    s: 0.44, about: [0, 0], ...WORDS,
    kx: [[0, 0.02], [0.07, 0.035], [0.18, 1.075, "out"], [0.25, 0.965], [0.32, 1.015], [0.39, 0.997], [0.44, 1]], ky: [[0, 0.25], [0.07, 1.08, "out"], [0.18, 0.95], [0.25, 1.03], [0.33, 0.99], [0.44, 1]],
    blows: [{ at: 0.17, quake: 9, flare: 0.8, run: true, shake: 0.25, hop: 14, haptic: "land" }],
  },
  /** A lead weight: it comes down askew on one corner, falls flat and lies. Nothing of the lamps greets it, the arch folds. */
  lead: {
    s: 0.44, about: [-1, 1],
    kx: [[0, 0.5], [0.06, 0.96, "out"], [0.17, 0.97], [0.21, 1.03, "out"], [0.25, 1.01], [0.29, 1.03, "out"], [0.44, 1]], ky: [[0, 0.1], [0.06, 1.04, "out"], [0.17, 1.06], [0.205, 0.9, "out"], [0.25, 0.98], [0.285, 0.9, "out"], [0.37, 1.012], [0.44, 1]],
    y: [[0, -100], [0.05, -105, "out"], [0.17, 0, "hit"], [0.21, 5, "out"], [0.29, 7], [0.44, 0]], turn: [[0, -0.02], [0.17, -0.1], [0.26, 0.004, "hit"], [0.32, -0.006, "out"], [0.38, 0, "in"], [0.44, 0]],
    title: { ...LEAD, at: 0.2, spread: 0.11 }, line: { ...ROLL, at: 0.27 }, btn: { ...KNOB, at: 0.26, spread: 0 },
    blows: [{ at: 0.165, quake: 11, flare: 0, shake: 0, hop: 0, haptic: "land" }, { at: 0.255, quake: 17, flare: 0, shake: -1, hop: 16, haptic: "land" }],
  },
  /** a poster let down from its upper edge: it unrolls, and swings a little */
  poster: {
    s: 0.44, about: [0, -1], ...WORDS,
    kx: [[0, 0.3], [0.07, 1.04, "out"], [0.18, 0.98], [0.3, 1.01], [0.44, 1]], ky: [[0, 0.06], [0.07, 0.08], [0.19, 1.16, "in"], [0.26, 0.93, "out"], [0.34, 1.03], [0.44, 1]], y: [[0, -10], [0.07, -16, "out"], [0.19, 4, "in"], [0.3, -1], [0.44, 0]],
    blows: [{ at: 0.18, quake: 6, flare: 0.5, shake: 0.12, hop: 10, haptic: "land" }],
  },
  /** what was waited for is here: the board that said so turns over, and the prize is on its back */
  flip: {
    s: 0.44, about: [0, 0], swap: 0.1, ...WORDS,
    kx: [[0, 1], [0.1, 1.06], [0.19, 0.97, "out"], [0.27, 1.02], [0.44, 1]], ky: [[0, 1], [0.035, 1.05, "out"], [0.1, 0.02, "in"], [0.19, 1.16, "out"], [0.25, 0.92], [0.32, 1.035], [0.38, 0.99], [0.44, 1]], y: [[0, 0], [0.1, -18, "out"], [0.19, 5, "in"], [0.27, -2], [0.44, 0]],
    blows: [{ at: 0.18, quake: 13, flare: 1, run: true, shake: 0.4, hop: 22, haptic: "land" }],
  },
} as const satisfies Record<string, Entry>;

/** Its ways out. The first twentieth of a second is the finger's: the button goes in, and the panel gives under it. */
const outs = {
  /** the clapper claps, shuts into a slit of light, and the slit is gone: the video opens */
  cut: {
    s: 0.32, about: [-1, 1], turn: [[0, 0], [0.03, 0.01], [0.1, -0.2, "out"], [0.165, 0, "hit"], [0.32, 0]],
    ky: [[0, 1], [0.04, 0.95], [0.1, 1.03], [0.165, 1.04], [0.215, 0.1, "in"], [0.25, 0.09], [0.32, 0.03, "in"]], kx: [[0, 1], [0.165, 1], [0.23, 1.1, "out"], [0.32, 0.02, "in"]], y: [[0, 0], [0.165, 0], [0.215, -66, "in"], [0.32, -72]], x: [[0, 0], [0.165, 0], [0.23, -15, "out"], [0.32, 153, "in"]],
  },
  /** the lid falls shut, and what is left of it goes down after the console */
  shut: {
    s: 0.33, about: [0, 1], ky: [[0, 1], [0.04, 0.95], [0.09, 1.07, "out"], [0.165, 0.11, "hit"], [0.2, 0.15, "out"], [0.32, 0.1]], kx: [[0, 1], [0.09, 0.98], [0.17, 1.06, "in"], [0.33, 0.34, "in"]], y: [[0, 0], [0.165, 0], [0.205, -12, "out"], [0.33, -12]], far: [[0, 0], [0.2, 0], [0.33, 1.1, "in"]],
  },
  /** it is turned away, tooth by tooth, smaller and smaller */
  unwind: {
    s: 0.32, about: [0, 0], turn: [[0, 0], [0.05, -0.09, "out"], [0.13, 0.5, "in"], [0.15, 0.46], [0.22, 1.15, "in"], [0.235, 1.1], [0.32, 2.2, "in"]],
    kx: [[0, 1], [0.05, 1.03, "out"], [0.13, 0.82], [0.15, 0.84], [0.22, 0.46], [0.235, 0.48], [0.32, 0.02, "in"]], ky: [[0, 1], [0.05, 0.96, "out"], [0.13, 0.82], [0.15, 0.84], [0.22, 0.46], [0.235, 0.48], [0.32, 0.02, "in"]],
  },
  /** all of them to the chat: it is sent off to the left, where its button stands */
  sent: {
    s: 0.3, about: [0, 0], x: [[0, 0], [0.05, 3], [0.12, 22, "out"], [0.3, -196, "in"]], turn: [[0, 0], [0.12, 0.05, "out"], [0.3, -0.24, "in"]],
    kx: [[0, 1], [0.05, 0.98], [0.12, 0.94], [0.2, 0.9], [0.3, 0.03, "in"]], ky: [[0, 1], [0.05, 0.95], [0.12, 1.05], [0.2, 0.72], [0.3, 0.02, "in"]],
  },
  /** all of them for keys: it is drawn up into the counter, which counts them */
  paid: {
    s: 0.32, about: [0, 0], y: [[0, 0], [0.05, 3], [0.12, 16, "out"], [0.2, 0], [0.32, 0]], far: [[0, 0], [0.12, 0], [0.32, -1, "in"]],
    kx: [[0, 1], [0.05, 0.98], [0.12, 1.05], [0.22, 0.62], [0.32, 0.04, "in"]], ky: [[0, 1], [0.05, 0.95], [0.12, 0.88, "out"], [0.22, 0.86], [0.32, 0.04, "in"]],
  },
  /** the shutters are shut */
  closed: {
    s: 0.24, about: [0, 0], kx: [[0, 1], [0.08, 1.05, "out"], [0.18, 0.025, "in"], [0.24, 0.02]], ky: [[0, 1], [0.04, 0.96], [0.08, 0.97], [0.17, 1.06], [0.24, 0.02, "in"]],
  },
  /** it is over: the board tips and drops behind the console */
  drop: {
    s: 0.32, about: [-1, 1], turn: [[0, 0], [0.05, 0.01], [0.32, 0.34, "in"]], ky: [[0, 1], [0.05, 0.94], [0.1, 1.02, "out"], [0.24, 0.8], [0.32, 0.03, "in"]], kx: [[0, 1], [0.05, 1.01], [0.24, 0.7, "in"], [0.32, 0.03, "in"]], far: [[0, 0], [0.09, 0], [0.32, 1, "in"]],
  },
  /** it is not needed any more: rolled up to its upper edge */
  rolled: {
    s: 0.24, about: [0, -1], ky: [[0, 1], [0.07, 1.08, "out"], [0.18, 0.05, "in"], [0.24, 0.02]], kx: [[0, 1], [0.07, 0.98], [0.17, 1.04], [0.24, 0.02, "in"]], y: [[0, 0], [0.07, 4, "out"], [0.18, -9], [0.24, -12]],
  },
} as const satisfies Record<string, Way>;

export const boardLook = {
  ways, outs,
  /** how each face comes; where it goes as it is answered by its first button and by its second one; `none`: nobody has answered it */
  faces: {
    video: { in: "clap", main: "cut", other: "cut", none: "rolled" }, sale: { in: "lid", main: "shut", other: "shut", none: "rolled" }, gears: { in: "cog", main: "unwind", other: "unwind", none: "rolled" },
    coming: { in: "poster", main: "rolled", other: "rolled", none: "rolled" }, many: { in: "clap", main: "sent", other: "paid", none: "rolled" }, over: { in: "lead", main: "drop", other: "drop", none: "rolled" },
    saved: { in: "lead", main: "drop", other: "drop", none: "rolled" }, window: { in: "shutters", main: "closed", other: "closed", none: "closed" },
  } as const satisfies Record<string, { in: keyof typeof ways; main: keyof typeof outs; other: keyof typeof outs; none: keyof typeof outs }>,
  /** two buttons are struck in from the sides, px */
  aside: 34,
  /** the button that was pressed: how big, how deep, s */
  struck: { k: [[0, 1], [0.045, 0.82, "out"], [0.12, 1.12, "out"], [0.18, 0.97], [0.24, 1]] as Track, y: [[0, 0], [0.045, 5, "out"], [0.12, -2], [0.24, 0]] as Track, quake: 5 },
  /** While it waits. The light that runs over its button (`statesLook.board.light`) sets the beat: the button takes a breath with it, a wave goes through the title, px up. The first few times each light, then every other one. */
  waits: {
    often: 3, btn: [[0, 1], [0.1, 0.965], [0.26, 1.055, "out"], [0.42, 0.985], [0.56, 1]] as Track, wave: [[0, 0], [0.18, 1], [0.48, -4.5, "out"], [0.8, 1, "in"], [1, 0]] as Track, s: 0.34, lag: 0.026,
    /** «the prizes are over» sighs: its letters sink a little, one after another */
    sigh: [[0, 0], [0.4, 2.6], [1, 0]] as Track, sighS: 0.9,
  },
  /** its pictures are on their way: how often a wave goes through the title and a draught swings the board, from when; how it swings about its upper edge */
  soon: { at: 0.7, every: 2.4, turn: 0.016, hz: 6.5, damp: 1.9 },
  /** a blow goes out through the reels from the middle: so much later from one to the next, one row after another; how long a hop is */
  hop: { lag: 0.035, row: 0.02, s: 0.26 },
} as const;

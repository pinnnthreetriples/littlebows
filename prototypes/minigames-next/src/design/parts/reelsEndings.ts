// How a spin that brings nothing ends (games/reels/endings.ts): the symbols take it lightly, each time in another way, and the board calls for the next spin. Nobody
// waits for it: a press cuts it short. A track goes from 0 to 1 of `s`; lengths are units of the stage 1170 wide, times s, turns rad.
import type { Track } from "./reelsRigs";

export interface Manner {
  /** how long one symbol is at it; one row later than the one over it by so much (below 0: the lowest is the first) */
  readonly s: number; readonly lag: number;
  /** when each reel begins, s after the last blow; the last one still rings for a third of a second */
  readonly wait: readonly [number, number, number, number];
  /** which way it leans: by turns, all of them one way, to the middle where the ruby is */
  readonly side: "turns" | "one" | "ruby";
  /** how far under its middle it stands: what leans, leans about its foot; 0: about its middle */
  readonly foot: number;
  /** how far it goes aside (to its side) and down; how far it leans; how flat it is pressed */
  readonly x?: Track; readonly y?: Track; readonly turn?: Track; readonly press?: Track;
  /** how many times it has turned round like a coin */
  readonly face?: Track;
  /** how much of its light it loses on the way */
  readonly dim: number;
  /** a bar of light runs up each reel with it */
  readonly light?: true;
  /** a column comes down with a thud: at this share of `s`, units of the quake */
  readonly land?: readonly [number, number];
}

/** the shrug: it drops its shoulders and leans, now to one side, now to the other, and springs up past its place */
const shrug: Manner = {
  s: 0.36, lag: 0.035, wait: [0.12, 0.165, 0.21, 0.32], side: "turns", foot: 0, dim: 0.1, light: true,
  y: [[0, 0], [0.25, 46], [0.5, 0, "in"], [0.73, -52, "out"], [1, 0, "in"]], turn: [[0, 0], [0.22, 0.24], [0.5, 0], [0.74, -0.08], [1, 0]], press: [[0, 0], [0.25, 0.09], [0.5, 0], [0.7, -0.09], [0.94, 0.05], [1, 0]],
};
/** The last blow goes on through the others like through a row of books: each is pushed over by the one beside it, stands up again and goes a little past; the last one is pushed back. */
const books: Manner = {
  s: 0.5, lag: -0.018, wait: [0.17, 0.1, 0.03, 0.34], side: "one", foot: 118, dim: 0,
  x: [[0, 0], [0.2, 16, "out"], [0.6, -4], [1, 0]], turn: [[0, 0], [0.24, 0.32, "out"], [0.52, -0.13], [0.76, 0.05], [1, 0]], press: [[0, 0], [0.2, 0.05], [0.5, -0.03], [0.62, 0.06], [1, 0]], land: [0.5, 2],
};
/** column after column they turn round like coins, with a small hop: «once more» */
const coins: Manner = {
  s: 0.44, lag: 0.03, wait: [0.08, 0.15, 0.22, 0.32], side: "turns", foot: 0, dim: 0,
  y: [[0, 0], [0.14, 10], [0.45, -44, "out"], [0.82, 0, "in"], [1, 0]], face: [[0, 0], [0.12, -0.04], [0.8, 1.04, "out"], [1, 1]], press: [[0, 0], [0.14, 0.07], [0.4, -0.05], [0.84, 0.1], [1, 0]], light: true,
};
/** All of them look at the ruby and lean to it, what is near it first, and let go: «again?» */
const gaze: Manner = {
  s: 0.62, lag: -0.045, wait: [0.14, 0.07, 0.07, 0.32], side: "ruby", foot: 60, dim: 0,
  x: [[0, 0], [0.12, -6], [0.36, 17, "out"], [0.6, 15], [0.82, -7], [1, 0]], y: [[0, 0], [0.12, -8], [0.36, 22, "out"], [0.6, 20], [0.8, -22, "out"], [1, 0, "in"]], turn: [[0, 0], [0.12, -0.05], [0.36, 0.17, "out"], [0.6, 0.15], [0.82, -0.05], [1, 0]], press: [[0, 0], [0.36, 0.04], [0.6, 0.07], [0.78, -0.07], [0.94, 0.03], [1, 0]],
};
/** Column after column they are thrown up a hand's breadth and come down again, the lowest first and the others on it: the whole weight of the drum. */
const stamp: Manner = {
  s: 0.42, lag: -0.03, wait: [0.06, 0.13, 0.2, 0.32], side: "turns", foot: 120, dim: 0,
  y: [[0, 0], [0.1, 8], [0.36, -58, "out"], [0.62, 0, "hit"], [1, 0]], turn: [[0, 0], [0.36, 0.06, "out"], [0.62, 0], [0.76, -0.03], [1, 0]], press: [[0, 0], [0.1, 0.05], [0.3, -0.07], [0.6, -0.03, "in"], [0.68, 0.17, "out"], [0.84, -0.04], [1, 0]], land: [0.62, 3.2],
};
/** those a line lacked only one of: up they jump, «here, here!» */
const here: Manner = {
  s: 0.5, lag: 0, wait: [0.1, 0.17, 0.24, 0.32], side: "turns", foot: 60, dim: 0,
  y: [[0, 0], [0.14, 14], [0.4, -56, "out"], [0.68, 0, "in"], [0.82, -12, "out"], [1, 0, "in"]], turn: [[0, 0], [0.3, -0.1], [0.62, 0.08], [1, 0]], press: [[0, 0], [0.14, 0.1], [0.34, -0.1], [0.7, 0.12], [0.86, -0.03], [1, 0]],
};
/** and the one that stands in its place shakes its head and makes itself small: «not me» */
const sorry: Manner = {
  s: 0.72, lag: 0, wait: [0.3, 0.3, 0.3, 0.34], side: "one", foot: 40, dim: 0.16,
  turn: [[0, 0], [0.12, 0.16], [0.3, -0.19], [0.47, 0.17], [0.63, -0.11], [0.78, 0.04], [1, 0]], y: [[0, 0], [0.2, 12], [0.68, 12], [0.88, -14, "out"], [1, 0, "in"]], press: [[0, 0], [0.2, 0.1], [0.66, 0.12], [0.86, -0.06], [1, 0]],
};

export const endingsLook = {
  manners: { shrug, books, coins, gaze, stamp }, here, sorry,
  /** how they follow each other; `solo`: one of them does its trick and the others stand, `pair`: the two a third one failed (if there are such, else the next) */
  order: ["shrug", "solo", "books", "pair", "coins", "gaze", "stamp"],
  /** what the quick mode takes of all these times */
  quick: 0.62,
  /** «again?»: the ruby beats and a ring leaves it so long after the last blow; the lamps breathe out from the crown down to it */
  again: { at: 0.6, quick: 0.44 }, sigh: 0.1,
  /** the ones of a near miss: the small move of each begins so long after its jump, s */
  after: 0.12,
} as const;

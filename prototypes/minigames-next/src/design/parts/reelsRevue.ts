// What the theatre of «Барабаны» does while nobody plays (games/reels/revue.ts): an act of its own now and then, one after another. Units of the stage 1170 wide, s, rad.
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";

export const revueLook = /* @__PURE__ */ skinned({
  /** the first one so long after the reels have come to rest, how long from one to the next; so long after an act its sparks still fly */
  first: 3, every: 6.5, tail: 0.7,
  /** The symbols call (calls.ts), every other act: so long after the one before it began (the first about 8 s after the reels have come to rest, the next at 20 s). One of a kind is so much later than the
   *  one before it, one of a line; the look at the ruby takes so many times as long as after a loss, and is answered at this share of it; how sharp the ruby's beat is, how hard, how long the act stands after it */
  calls: { after: 5.2, kin: 0.07, line: 0.2, gaze: 1.35, look: 0.42, soft: 0.085, beat: 0.8, thump: 2, rest: 0.35 },
  /** a wave runs through the symbols, corner to corner: how high they hop, how long, from one to its neighbour */
  wave: { up: 50, s: 0.32, lag: 0.06, big: 0.09, over: 1.05 },
  /** The white glove leans out from under the arch between two reels, snaps its fingers, and a symbol whirls round and stands: where its fingers are (under the arch's foot), how big,
   *  how it comes; when it snaps, when it goes; the star of the snap */
  glove: {
    y: 236, k: 1.16, wrist: [0.6, 0.84], grip: [0.73, 0.17], from: -560, lean: 0.12, turn: 0.35, inS: 0.34, back: 0.2, shiver: 0.016, snap: 0.62, kick: 0.34, kickS: 0.14, away: 0.98, outS: 0.26, over: 1.75,
    star: { k: 2.3, s: 0.3 }, n: 8, spit: { arts: ["rl_twinkle", "rl_glow"], vMin: 260, vMax: 820, sizeMin: 36, sizeMax: 92, lifeMin: 0.25, lifeMax: 0.5, fade: 4, g: 500, drag: 2.2 },
    /** the symbol: so long after the snap, how many whole turns, how high it goes, how dark its edge is */ whirl: { at: 0.05, turns: 2, s: 0.85, up: 46, dark: 0.45, k: 0.12, land: 0.05 },
  },
  /** the counter's gears turn and its drums go round once, one after another */
  drums: { s: 0.75, lag: 0.09, gear: 3, over: 1.35 },
  /** the ruby beats twice, hard; its light runs along the console and up both sides of the arch to the crown, where the big ruby flashes: when each beat is, how sharp, how strong; when the light sets out */
  heart: { beats: [0.12, 0.42], soft: 0.075, k: 2.4, rise: 0.44, crown: [585, 14], /** the star there */ star: 3, over: 1.7, thump: 3 },
  /** the ruby lets its ribbon and a few cards fly round the theatre; as they come home it beats, a ring of sparks leaves it */
  magic: { over: 1.75, soft: 0.09, n: 14, spit: { arts: ["rl_glow", "rl_twinkle"], vMin: 300, vMax: 900, sizeMin: 36, sizeMax: 90, lifeMin: 0.25, lifeMax: 0.55, fade: 4, g: 300, drag: 2.4 } },
} as const, home.revue);

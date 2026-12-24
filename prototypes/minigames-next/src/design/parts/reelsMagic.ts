// The magic that throws the reels of «Барабаны» (games/reels/magic.ts): a ribbon out of the ruby, up the left side, along the arch, down the right side and home into the
// ruby, with cards, stars and dust in it. Units of the stage 1170 wide, seconds, turns in radians.
import { skinned } from "../reelsSkin";

export const magicLook = /* @__PURE__ */ skinned({
  /** Its way: [x, units from the arch's top edge down (`top`) or over the console's edge (`foot`; less than 0: under it)]. It begins and ends in the ruby. */
  way: [
    { x: 585, gem: 0 }, { x: 420, foot: 40 }, { x: 170, foot: 120 }, { x: 92, foot: 420 }, { x: 100, mid: 0.5 }, { x: 92, top: 520 }, { x: 120, top: 250 }, { x: 300, top: 150 },
    { x: 585, top: 128 }, { x: 870, top: 150 }, { x: 1050, top: 250 }, { x: 1078, top: 520 }, { x: 1070, mid: 0.5 }, { x: 1078, foot: 420 }, { x: 1000, foot: 120 }, { x: 750, foot: 40 }, { x: 585, gem: 0 },
  ] as readonly { readonly x: number; readonly gem?: number; readonly foot?: number; readonly mid?: number; readonly top?: number }[],
  /** pieces the way is measured in; places along the broad ribbon and the thin one */
  fine: 180, places: [90, 60],
  /** a spin of its own; one of a row or of the quick mode: shorter and lighter, the reels run under it all the same */
  full: { wait: 0.05, s: 0.6, /** how much later its tail goes the same way */ tail: 0.25, /** what is left of it goes out in so long */ out: 0.16, wide: 1, cards: 6, stars: 1, a: 1 },
  brief: { wait: 0.02, s: 0.42, tail: 0.17, out: 0.12, wide: 0.62, cards: 0, stars: 0.4, a: 0.85 },
  /** nobody plays: the ruby shows what a press would do, slower and thinner (games/reels/revue.ts) */
  tease: { wait: 0, s: 1.15, tail: 0.3, out: 0.2, wide: 0.5, cards: 3, stars: 0.6, a: 0.8 },
  /** how it sets off: 1 is a run that starts and ends slowly, 0 an even one */
  ease: 0.72,
  /** the broad ribbon, and the thin one that winds about it */
  ribbons: [
    { wide: 300, turns: 2.6, edge: 0.34, swing: 20, waves: 4, a: 1, turnW: -6 },
    { wide: 96, turns: 4.4, edge: 0.4, swing: 92, waves: 6, a: 0.95, turnW: -9 },
  ],
  /** the star at its head */
  head: { glow: 4.2, star: 0.62, turn: 9, tint: 0xffc8f4 },
  /** the cards that fly in it: how far behind its head each is (s), how far to the side, how they whirl (rad a s), how big */
  cards: { n: 6, lag: [0.05, 0.034], side: [30, 92], sideW: 9, flip: [9, 15], roll: 4, k: [0.85, 1.25], inS: 0.1, outAt: 0.82, dim: 0.62 },
  /** the stars it leaves behind: how many, how long each shines, how far it drifts, how big, their colours; one of `gold` is a gold one */
  stars: { n: 64, s: [0.34, 0.85], side: 120, drift: 130, fall: 260, size: [0.3, 1.05], turn: 5, tints: [0xffffff, 0xff9be4, 0xc79bff, 0xffd97a, 0xff7ac8] },
  /** the lamps of the arch it flies by light up: how near it must be (a share of its way), how long they glow after it */
  lamps: { near: 0.02, glow: 0.12 },
} as const, {});

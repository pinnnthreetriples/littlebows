// The star prizes of 30 and more (games/wheel/starRigs.ts): the parts each is put together from, where every layer
// stands at rest (rig units: the prize's box is about 160, its middle at 0,0) and how the layers move. The places
// follow the owner's approved pictures (2026-12-22; `twins` and `fountain` are put together from whole stars only); one picture per amount step, more stars the bigger the prize.
import type { StarArtName } from "../art";

export type StarRig = "handful" | "twins" | "gift" | "coinStacks" | "pouch" | "sack" | "fountain" | "royal";
export type StarKey = "star" | "pile" | "coinT" | "starL" | "starR" | "lid" | "box" | "boxFront" | "stackM" | "stackL" | "stackR" | "pouch" | "heap" | "pouchFront" | "foot" | "sack" | "mound" | "ruby" | "chestLid" | "chest" | "chestHeap" | "chestFront" | "footL" | "footR" | "diamond" | "coin";
/** "base" stands and squashes, "rise" heaves up, "hop" jumps, "lid" flies open,
 *  "star" pulses, jumps and spins, "fly" floats and shoots out on the call */
export type StarMove = "base" | "rise" | "hop" | "lid" | "star" | "fly";
export interface StarLayer { part: StarKey; x: number; y: number; size: number; move: StarMove; delay: number; phase: number; turn: number; spin: number; lift: number }
interface StarDef {
  rays: { alpha: number; size: number; y: number };
  burst: { part: StarKey; count: number; y: number; size: number };
  twinkles: { x: number; y: number; phase: number }[];
  layers: StarLayer[];
}

const parts: Record<StarKey, [StarArtName, number]> = { star: ["pz_star", 112], pile: ["pz_pile", 140], coinT: ["pz_coin_t", 45], starL: ["pz_star_l", 29], starR: ["pz_star_r", 17], lid: ["pz_lid", 83], box: ["pz_box", 101], boxFront: ["pz_box_front", 101], stackM: ["pz_stack_m", 43], stackL: ["pz_stack_l", 59], stackR: ["pz_stack_r", 59], pouch: ["pz_pouch", 109], heap: ["pz_heap", 86], pouchFront: ["pz_pouch_front", 109], foot: ["pz_foot", 159], sack: ["pz_sack", 95], mound: ["pz_mound", 140], ruby: ["pz_ruby", 118], chestLid: ["pz_chest_lid", 106], chest: ["pz_chest", 104], chestHeap: ["pz_chest_heap", 94], chestFront: ["pz_chest_front", 104], footL: ["pz_foot_l", 44], footR: ["pz_foot_r", 43], diamond: ["pz_diamond", 58], coin: ["pz_coin", 22] };
const rigs: Record<StarRig, StarDef> = {
    handful: {
      rays: { alpha: 0.05, size: 2.2, y: -16.78 },
      burst: { part: "coin", count: 5, y: 29.83, size: 1 },
      twinkles: [{ x: -67.2, y: -38.03, phase: 0 }, { x: 70.4, y: -15.21, phase: 2.2 }, { x: -32, y: 43.1, phase: 4.1 }, { x: 48, y: -53.24, phase: 1.2 }],
      layers: [
        { part: "star", x: -52.04, y: 9.94, size: 0.48, move: "star", delay: 0.18, phase: 1.7, turn: -0.2, spin: 1, lift: 11.18 },
        { part: "star", x: 54.21, y: 9.32, size: 0.46, move: "star", delay: 0.28, phase: 3.1, turn: 0.2, spin: 1, lift: 11.18 },
        { part: "star", x: 0.78, y: -21.13, size: 0.79, move: "star", delay: 0.06, phase: 0, turn: 0, spin: 1, lift: 17.4 },
        { part: "pile", x: 0.16, y: 39.15, size: 1, move: "base", delay: 0, phase: 0, turn: 0, spin: 0, lift: 0 },
        { part: "coinT", x: 24.39, y: 42.25, size: 1.01, move: "hop", delay: 0.1, phase: 2, turn: 0, spin: 0, lift: 12.43 },
      ],
    },
    twins: {
      rays: { alpha: 0.06, size: 2.4, y: -10 },
      burst: { part: "coin", count: 4, y: -10, size: 1 },
      twinkles: [{ x: -66, y: -34, phase: 0 }, { x: 68, y: 10, phase: 2.2 }, { x: -36, y: 56, phase: 4.1 }, { x: 50, y: -60, phase: 1.2 }],
      layers: [
        { part: "star", x: 28, y: -20, size: 0.84, move: "star", delay: 0.14, phase: 2.4, turn: 0.24, spin: 1, lift: 12 },
        { part: "star", x: -22, y: 12, size: 1, move: "star", delay: 0.02, phase: 0, turn: -0.16, spin: 1, lift: 16 },
        { part: "star", x: 48, y: 40, size: 0.41, move: "fly", delay: 0.22, phase: 3.6, turn: 0.3, spin: 1, lift: 10 },
      ],
    },
    gift: {
      rays: { alpha: 0.1, size: 2.4, y: 4.66 },
      burst: { part: "coin", count: 5, y: 10.68, size: 1 },
      twinkles: [{ x: -67.2, y: -42.32, phase: 0 }, { x: 70.4, y: -16.93, phase: 2.2 }, { x: -32, y: 47.96, phase: 4.1 }, { x: 48, y: -59.24, phase: 1.2 }],
      layers: [
        { part: "lid", x: -37.89, y: -32.63, size: 1, move: "lid", delay: 0, phase: 0, turn: -0.16, spin: 0, lift: 18.05 },
        { part: "box", x: 8.72, y: 34.44, size: 1, move: "base", delay: 0, phase: 0, turn: 0, spin: 0, lift: 0 },
        { part: "star", x: 20.45, y: -11.58, size: 0.55, move: "star", delay: 0.12, phase: 0, turn: 0, spin: 1, lift: 22.26 },
        { part: "starL", x: -21.05, y: 2.86, size: 1.02, move: "fly", delay: 0.2, phase: 1.3, turn: -0.2, spin: 1, lift: 27.07 },
        { part: "boxFront", x: 8.72, y: 41.35, size: 1, move: "base", delay: 0, phase: 0, turn: 0, spin: 0, lift: 0 },
        { part: "star", x: 30.68, y: -54.89, size: 0.23, move: "fly", delay: 0.14, phase: 2.1, turn: -0.1, spin: 1, lift: 10.23 },
        { part: "starR", x: 71.88, y: -45.26, size: 0.99, move: "fly", delay: 0.2, phase: 3.3, turn: 0.2, spin: 1, lift: 9.02 },
        { part: "starL", x: 63.16, y: -24.81, size: 0.93, move: "fly", delay: 0.26, phase: 4.4, turn: 0.25, spin: 1, lift: 6.62 },
        { part: "star", x: 58.35, y: 3.46, size: 0.11, move: "fly", delay: 0.3, phase: 0.9, turn: 0.3, spin: 1, lift: 9.02 },
      ],
    },
    coinStacks: {
      rays: { alpha: 0.05, size: 2.4, y: 6.64 },
      burst: { part: "coinT", count: 6, y: 6.64, size: 0.49 },
      twinkles: [{ x: -67.2, y: -32.35, phase: 0 }, { x: 70.4, y: -12.94, phase: 2.2 }, { x: -32, y: 36.66, phase: 4.1 }, { x: 48, y: -45.29, phase: 1.2 }],
      layers: [
        { part: "stackM", x: 8.03, y: 5.71, size: 1, move: "hop", delay: 0.1, phase: 1.4, turn: 0, spin: 0, lift: 5.12 },
        { part: "stackL", x: -44.13, y: 15.95, size: 0.99, move: "hop", delay: 0.02, phase: 0, turn: 0, spin: 0, lift: 6.99 },
        { part: "stackR", x: 45.76, y: 20.15, size: 0.99, move: "hop", delay: 0.18, phase: 2.8, turn: 0, spin: 0, lift: 6.99 },
        { part: "star", x: 8.03, y: -38.54, size: 0.29, move: "star", delay: 0.2, phase: 2.2, turn: 0, spin: 1, lift: 9.32 },
        { part: "star", x: 45.76, y: -9.2, size: 0.27, move: "star", delay: 0.28, phase: 3.6, turn: 0.22, spin: 1, lift: 8.38 },
        { part: "star", x: -8.73, y: 15.95, size: 0.61, move: "star", delay: 0.04, phase: 0, turn: -0.06, spin: 1, lift: 10.25 },
        { part: "star", x: -44.6, y: 26.2, size: 0.29, move: "star", delay: 0.14, phase: 1.2, turn: -0.18, spin: 1, lift: 6.99 },
        { part: "coinT", x: 52.75, y: 43.9, size: 0.65, move: "hop", delay: 0.24, phase: 4, turn: 0, spin: 0, lift: 7.92 },
      ],
    },
    pouch: {
      rays: { alpha: 0.06, size: 2.4, y: -32.73 },
      burst: { part: "coin", count: 6, y: -19.96, size: 1 },
      twinkles: [{ x: -67.2, y: -44.55, phase: 0 }, { x: 70.4, y: -17.82, phase: 2.2 }, { x: -32, y: 50.49, phase: 4.1 }, { x: 48, y: -62.37, phase: 1.2 }],
      layers: [
        { part: "pouch", x: 3.67, y: 11.34, size: 1, move: "base", delay: 0, phase: 0, turn: 0, spin: 0, lift: 0 },
        { part: "heap", x: 3.03, y: -20.6, size: 1, move: "rise", delay: 0, phase: 0, turn: 0, spin: 0, lift: 0 },
        { part: "star", x: -32.1, y: -33.37, size: 0.28, move: "star", delay: 0.16, phase: 1.5, turn: -0.25, spin: 1, lift: 14.05 },
        { part: "star", x: 40.08, y: -32.1, size: 0.27, move: "star", delay: 0.24, phase: 3, turn: 0.25, spin: 1, lift: 14.05 },
        { part: "star", x: 6.23, y: -44.87, size: 0.51, move: "star", delay: 0.06, phase: 0, turn: 0, spin: 1, lift: 19.16 },
        { part: "pouchFront", x: 3.67, y: 23.47, size: 1, move: "base", delay: 0, phase: 0, turn: 0, spin: 0, lift: 0 },
        { part: "foot", x: -0.16, y: 52.85, size: 1, move: "base", delay: 0.05, phase: 2, turn: 0, spin: 0, lift: 0 },
      ],
    },
    sack: {
      rays: { alpha: 0.05, size: 2.6, y: 12.63 },
      burst: { part: "coinT", count: 7, y: 8.31, size: 0.49 },
      twinkles: [{ x: -67.2, y: -26.11, phase: 0 }, { x: 70.4, y: -10.44, phase: 2.2 }, { x: -32, y: 29.59, phase: 4.1 }, { x: 48, y: -36.55, phase: 1.2 }],
      layers: [
        { part: "sack", x: -31.63, y: -10.69, size: 1, move: "base", delay: 0, phase: 1, turn: 0, spin: 0, lift: 0 },
        { part: "mound", x: 9.39, y: 8.31, size: 1, move: "rise", delay: 0.05, phase: 0, turn: 0, spin: 0, lift: 0 },
        { part: "star", x: -5.29, y: -3.35, size: 0.27, move: "star", delay: 0.12, phase: 1.4, turn: -0.2, spin: 1, lift: 7.34 },
        { part: "star", x: 43.51, y: 4.86, size: 0.27, move: "star", delay: 0.22, phase: 3, turn: 0.24, spin: 1, lift: 7.34 },
        { part: "star", x: 18.46, y: 18.68, size: 0.42, move: "star", delay: 0.04, phase: 0, turn: -0.05, spin: 1, lift: 8.64 },
      ],
    },
    fountain: {
      rays: { alpha: 0.05, size: 2.6, y: -6 },
      burst: { part: "coin", count: 8, y: -10, size: 1 },
      twinkles: [{ x: -70, y: -44, phase: 0 }, { x: 72, y: -8, phase: 2.2 }, { x: -52, y: 48, phase: 4.1 }, { x: 34, y: -68, phase: 1.2 }],
      layers: [
        { part: "star", x: -48, y: -34, size: 0.62, move: "fly", delay: 0.14, phase: 2.3, turn: -0.3, spin: 1, lift: 14 },
        { part: "star", x: 48, y: -34, size: 0.62, move: "fly", delay: 0.18, phase: 5.1, turn: 0.3, spin: 1, lift: 14 },
        { part: "star", x: -58, y: 36, size: 0.52, move: "fly", delay: 0.2, phase: 1.1, turn: -0.42, spin: 1, lift: 10 },
        { part: "star", x: 58, y: 36, size: 0.52, move: "fly", delay: 0.24, phase: 4.2, turn: 0.42, spin: 1, lift: 10 },
        { part: "ruby", x: 0, y: 6, size: 1, move: "star", delay: 0.02, phase: 0, turn: 0, spin: 1, lift: 14 },
      ],
    },
    royal: {
      rays: { alpha: 0.1, size: 2.8, y: -29.39 },
      burst: { part: "coinT", count: 10, y: 1.55, size: 0.49 },
      twinkles: [{ x: -67.2, y: -34.87, phase: 0 }, { x: 70.4, y: -13.95, phase: 2.2 }, { x: -32, y: 39.52, phase: 4.1 }, { x: 48, y: -48.82, phase: 1.2 }],
      layers: [
        { part: "chestLid", x: 5.3, y: -6.41, size: 1, move: "lid", delay: 0, phase: 0, turn: -0.1, spin: 0, lift: 11.49 },
        { part: "chest", x: -0.44, y: 30.28, size: 1, move: "base", delay: 0, phase: 0, turn: 0, spin: 0, lift: 0 },
        { part: "chestHeap", x: -0.44, y: 6.41, size: 1, move: "rise", delay: 0.08, phase: 0, turn: 0, spin: 0, lift: 0 },
        { part: "chestFront", x: -0.44, y: 32.04, size: 1, move: "base", delay: 0, phase: 0, turn: 0, spin: 0, lift: 0 },
        { part: "footL", x: -58.34, y: 37.79, size: 1, move: "base", delay: 0.05, phase: 2, turn: 0, spin: 0, lift: 0 },
        { part: "footR", x: 58.78, y: 39.12, size: 1.01, move: "base", delay: 0.09, phase: 3, turn: 0, spin: 0, lift: 0 },
        { part: "star", x: -37.57, y: -36.02, size: 0.17, move: "fly", delay: 0.2, phase: 1.3, turn: -0.2, spin: 1, lift: 9.72 },
        { part: "star", x: 27.4, y: -45.3, size: 0.13, move: "fly", delay: 0.26, phase: 3, turn: 0.2, spin: 1, lift: 7.96 },
        { part: "diamond", x: 0, y: -28.51, size: 1, move: "star", delay: 0.1, phase: 0, turn: 0, spin: 1, lift: 14.59 },
      ],
    },
};

export const starRigsLook = {
  parts,
  rigs,
  /** on the wheel every star prize is one size (owner 2026-12-22): `size` is the side of a square of the same area, in
   *  wheel units. `clear`: room left above the number besides the usual gap — away from the top a number stands turned
   *  and reaches further along its sector. `rim`: the gap under the rim, `wide`: the share of the sector's width */
  sector: { size: 148, clear: 10, rim: 0, wide: 0.94 },
  motion: {
    /** a called prize's show, s */
    show: 4,
    base: { landF: 12, landD: 3.6, landIn: 9, land: 0.07, breath: 0.012, breathF: 1.7, hopF: 7.4, hopD: 2.2, rise: 0.16, riseTime: 0.9 },
    star: { jumpTime: 0.6, popF: 14, popD: 4, popIn: 20, wobble: 0.09, wobbleF: 1.5, spinTime: 0.7, pulse: 0.045, pulseF: 2.3, jumpS: 0.22, popS: 0.1, float: 1.4, floatF: 1.9, glow: 0.03, glowWave: 0.04, glowJump: 0.12 },
    fly: { time: 1.4, out: 0.35, float: 2.2, floatF: 2.1, wobble: 0.16, wobbleF: 1.3, grow: 0.18, pulse: 0.05, pulseF: 2.8 },
    lid: { every: 2.8, rattle: 0.45, shakes: 5, openTime: 1.6, hang: 0.5, gap: 3, tilt: 0.04 },
    rays: { time: 1.3, wave: 0.03, waveF: 2.2, flare: 0.08, turn: 0.35, grow: 0.6 },
    burst: { time: 1.4, stagger: 0.055, fly: 0.95, spread: 66, up: 130, fall: 165, turn: 8, flip: 10, flipMin: 0.05, flipMax: 0.95 },
    twinkle: { f: 1.5, sharp: 14, min: 0.03, size: 0.45 },
  },
} as const;

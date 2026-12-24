// The eight symbols of «Барабаны» as things with moving parts (games/reels/rig.ts): what each is put together from, how it stirs at rest and how it
// lives when it has won (games/reels/win/pose.ts). A place is units from the middle of the symbol's picture, times are s, turns rad. The pictures: tools/make-symbols.py.
import type { ArtName } from "../art";
import type { Sym } from "./reels";

type Spot = readonly [number, number];
/** [time, value, how it comes there]: read by `track` (games/reels/track.ts); without a word it eases both ways, "in" gathers speed, "out" loses it, "hit" falls, "over" goes past and comes back */
export type Bend = "in" | "out" | "hit" | "over";
export type Track = readonly (readonly [number, number, Bend?])[];

/** `pivot`: what it turns about; `at`, `k`, `turn`: it stands elsewhere than it was painted, so big, so turned; `off`: not seen at rest */
export interface Piece { readonly art: ArtName; readonly pivot: Spot; readonly at?: Spot; readonly k?: number; readonly turn?: number; readonly off?: true }
export interface RigLook {
  /** the piece whose net bends, and what it turns into when it is upside down */
  readonly main: ArtName; readonly turned?: ArtName;
  /** what lies under it, from the back, and over it */
  readonly low: readonly Piece[]; readonly top: readonly Piece[];
  /** the colour of its own light */
  readonly light: number;
}

/** the places the pieces turn about */
const held: Spot = [14.5, 112.7], hub: Spot = [-2.8, 21.9], ball: Spot = [0, -49.6], cog: Spot = [1.8, 14.4], slot: Spot = [1.8, 9.6], neck: Spot = [0.7, 92];
/** the knobs the jester's bells hang by, the hinges of its lids, the ruby tear; how far the two cards behind lean from the front one at rest, how far all three are painted aside */
const bells = [[-103.7, 33.6], [104.4, 33.6], [48.9, -113]] as const satisfies readonly Spot[], lids = [[-33, 4], [36.4, -1]] as const satisfies readonly Spot[], tear: Spot = [43.7, 29.5], behind = [-0.5585, -0.3054] as const, painted = 0.2, mid: Spot = [37.6, 0];
/** At most four pieces under the main one and six over it (games/reels/rig.ts LOW, TOP); pose.ts names them by their places here. */
export const rigs: Readonly<Record<Sym, RigLook>> = {
  hat: {
    main: "rl_s_hat", turned: "rl_p_hat_front", light: 0xb45cff, top: [],
    low: [
      { art: "rl_p_hat_mouth", pivot: [0, -60], off: true }, { art: "rl_p_cards_back", pivot: mid, at: [-18, 6], k: 0.52, turn: -painted, off: true },
      { art: "rl_p_cards_back", pivot: mid, at: [18, 6], k: 0.52, turn: -painted, off: true }, { art: "rl_p_cards_star", pivot: mid, at: [0, 8], k: 0.52, turn: -painted, off: true },
    ],
  },
  seven: { main: "rl_s_seven", light: 0xff2e4d, low: [], top: [{ art: "rl_p_seven_gear", pivot: [26, -34] }] },
  cards: {
    main: "rl_p_cards_star", turned: "rl_p_cards_back", light: 0xffe2b0, /** two more hide behind the front one */ top: [{ art: "rl_twinkle", pivot: [0, 0], at: mid, off: true }],
    low: [{ art: "rl_p_cards_back", pivot: held, off: true }, { art: "rl_p_cards_back", pivot: held, turn: behind[0] }, { art: "rl_p_cards_back", pivot: held, off: true }, { art: "rl_p_cards_back", pivot: held, turn: behind[1] }],
  },
  orb: { main: "rl_p_orb_ball", light: 0x35e0ff, low: [], top: [{ art: "rl_p_orb_whirl", pivot: ball }, { art: "rl_p_orb_gloss", pivot: ball }, { art: "rl_p_orb_stand", pivot: [0, 150] }] },
  horse: { main: "rl_p_horse_body", light: 0xffc04a, low: [{ art: "rl_p_horse_pole", pivot: [6, 0] }], top: [{ art: "rl_p_horse_pole", pivot: [6, 0], off: true }] },
  watch: { main: "rl_p_watch_case", light: 0x4f9cff, low: [], top: [{ art: "rl_p_watch_short", pivot: hub }, { art: "rl_p_watch_long", pivot: hub }, { art: "rl_p_watch_lid", pivot: [-86.8, 21.9], off: true }] },
  heart: { main: "rl_p_heart_body", light: 0xff5fae, low: [{ art: "rl_p_heart_key", pivot: [75.95, -91.7] }], top: [{ art: "rl_p_heart_gear", pivot: cog }, { art: "rl_p_heart_plate", pivot: cog }, { art: "rl_p_heart_flash", pivot: slot, off: true }] },
  jester: {
    main: "rl_p_jester_head", light: 0x2be38a, low: [{ art: "rl_p_jester_ruff", pivot: neck }],
    top: [
      { art: "rl_p_jester_bell_left", pivot: bells[0] }, { art: "rl_p_jester_bell_right", pivot: bells[1] }, { art: "rl_p_jester_bell_top", pivot: bells[2] },
      { art: "rl_p_jester_lid_left", pivot: lids[0], off: true }, { art: "rl_p_jester_lid_right", pivot: lids[1], off: true }, { art: "rl_twinkle", pivot: [0, 0], at: tear, off: true },
    ],
  },
};

type Tracks = Readonly<Record<string, Track | number | readonly number[]>>;
type Act = Tracks & { readonly s: number; readonly hit: number };
const none: Track = [[0, 0], [1, 0]], whole: Track = [[0, 1], [1, 1]];
/** What each does. `rest`: once, at rest, a small move; `more`: every other time its trick; `win`: once when it has won, then `loop` over and over. `s`: how long, `hit`: when its blow falls (`at`: the same in the loop, a share of it). */
export const actLook = {
  /** Tips itself. Won: crouches, leaps and turns over, slams down on its crown, cards shoot out of it and stay peeping; it rocks. */
  hat: {
    foot: 132, hop: 92, thin: 0.2, wide: 0.55,
    /** each card: how far it goes sideways, up, how it leans; how much later than the one before */
    cards: [[-54, 92, -0.4], [56, 86, 0.38], [0, 112, 0.02]] as const, /** it stands on its crown so big: its cards have to clear the arch */ least: 0.92, /** the light in its mouth */ mouth: [0, -84] as Spot,
    rest: { s: 1.05, hit: 0.44, press: [[0, 1], [0.13, 0.86], [0.24, 1.08, "out"], [0.42, 1.02, "in"], [0.48, 0.88, "out"], [0.6, 1.05], [0.74, 0.985], [1.05, 1]], up: [[0, 0], [0.13, 0], [0.28, 0.36, "out"], [0.44, 0, "in"], [1.05, 0]], turn: [[0, 0], [0.13, 0.05], [0.3, -0.24, "out"], [0.46, 0.06, "in"], [0.6, -0.045], [0.78, 0.018], [1.05, 0]], flip: none, rise: none, glow: none },
    more: {
      s: 1.95, hit: 0.42, press: [[0, 1], [0.12, 0.78, "out"], [0.22, 1.13, "out"], [0.4, 1.04, "in"], [0.45, 0.76, "out"], [0.56, 1.1, "out"], [0.7, 0.97], [0.86, 1], [1.22, 1], [1.33, 0.84, "out"], [1.43, 1.1, "out"], [1.6, 1.03, "in"], [1.66, 0.84, "out"], [1.78, 1.05], [1.95, 1]],
      up: [[0, 0], [0.12, 0], [0.27, 0.72, "out"], [0.42, 0, "in"], [1.33, 0], [1.46, 0.6, "out"], [1.62, 0, "in"], [1.95, 0]], turn: [[0, 0], [0.12, 0.08], [0.28, -0.12], [0.42, 0, "in"], [0.6, 0.06], [0.88, -0.05], [1.2, 0], [1.95, 0]],
      flip: [[0, 0], [0.13, 0], [0.33, 1], [1.35, 1], [1.55, 2], [1.95, 2]], rise: [[0, 0], [0.44, 0], [0.6, 1.2, "out"], [0.76, 0.84], [0.92, 1], [1.16, 1.02], [1.32, 0, "in"], [1.95, 0]], glow: [[0, 0], [0.4, 0], [0.52, 1, "out"], [1.3, 0.4], [1.45, 0]],
    },
    win: {
      s: 1.15, hit: 0.4, press: [[0, 1], [0.12, 0.76, "out"], [0.2, 1.16, "out"], [0.38, 1.06, "in"], [0.43, 0.68, "out"], [0.54, 1.14, "out"], [0.68, 0.94], [0.84, 1.02], [1, 1]], up: [[0, 0], [0.12, 0], [0.27, 1, "out"], [0.4, 0, "in"], [1, 0]],
      turn: [[0, 0], [0.12, 0.1], [0.28, -0.16], [0.4, 0, "in"], [0.52, 0.05], [0.7, -0.03], [1, 0]], flip: [[0, 0], [0.13, 0], [0.33, 1], [1, 1]], rise: [[0, 0], [0.43, 0], [0.58, 1.24, "out"], [0.76, 0.84], [0.92, 1.05], [1.06, 1]], glow: [[0, 0], [0.38, 0], [0.5, 1, "out"], [1.1, 0.45]],
    },
    loop: { s: 1.6, at: 0.5, rock: 0.11, bob: 15, sway: 0.13 },
  },
  /** Draws itself up. Won: crouches, leaps, slams; the blow runs up it like a jelly, its small gear spins. */
  seven: {
    foot: 148, gear: -34, hop: 118, wide: 0.7, /** edge on it is still so wide */ thin: 0.12, jelly: 0.2, hz: 24, damp: 7,
    gems: [[-112, -127], [-60, -138], [10, -131], [78, -138], [118, -127], [100, -75], [58, 11], [26, 86], [12, 135], [-50, 135], [-98, 131], [-80, 64], [-38, -9], [-104, -56]] as readonly Spot[],
    rest: { s: 0.95, hit: 0.46, press: [[0, 1], [0.13, 0.9], [0.34, 1.13, "out"], [0.46, 1.06, "in"], [0.52, 0.93, "out"], [0.66, 1.03], [0.95, 1]], up: [[0, 0], [0.13, 0], [0.32, 0.17, "out"], [0.46, 0, "in"], [0.95, 0]], turn: [[0, 0], [0.13, 0.03], [0.34, -0.07, "out"], [0.5, 0.02], [0.7, -0.01], [0.95, 0]], spin: [[0, 0], [0.12, -0.3], [0.8, 6.283, "out"]] },
    more: {
      s: 1.1, hit: 0.56, press: [[0, 1], [0.13, 0.82, "out"], [0.24, 1.14, "out"], [0.5, 1.06, "in"], [0.56, 0.82, "out"], [0.68, 1.08, "out"], [0.82, 0.97], [1, 1.01], [1.1, 1]], up: [[0, 0], [0.13, 0], [0.34, 0.52, "out"], [0.55, 0, "in"], [1.1, 0]],
      turn: [[0, 0], [0.13, 0.04], [0.34, -0.05], [0.55, 0], [1.1, 0]], spin: [[0, 0], [0.12, -0.4], [1, 12.566, "out"]], whirl: [[0, 0], [0.14, 0], [0.54, 1], [1.1, 1]],
    },
    win: { s: 0.95, hit: 0.43, press: [[0, 1], [0.14, 0.78, "out"], [0.24, 1.22, "out"], [0.36, 1.12], [0.43, 1.04, "in"], [0.47, 0.7, "out"], [0.58, 1.12, "out"], [0.72, 0.95], [0.95, 1]], up: [[0, 0], [0.14, 0], [0.32, 1, "out"], [0.43, 0, "hit"], [1, 0]], turn: [[0, 0], [0.14, 0.05], [0.33, -0.2, "out"], [0.43, 0, "in"], [1, 0]], spin: [[0, 0], [0.12, -0.4], [0.95, 12.566, "out"]] },
    loop: { s: 1.15, at: 0.42, hop: 0.5, spin: 6.283 },
  },
  /** The cards are snapped shut into one pack and let go again. Won: shut, thrown wide open like in a conjurer's hand (`grip`: how much the hand holds them, `open`: how far the fan is), the front one leaps up, turns over, and comes down with a flash of its star. */
  cards: {
    held, behind, painted, mid, /** the angle between two of the fan */ step: 0.37, /** each card is so much later than the one before it, s */ lag: 0.028, hop: 86, foot: 130, wide: 0.5, press: 128, tilt: 0.05, ripple: 6, thin: 0.06, /** the flash of the star */ star: { k: 2.3, turn: 0.9 },
    rest: { s: 1.15, hit: 0.4, press: [[0, 1], [0.16, 0.95], [0.3, 1.03, "out"], [0.5, 1]], grip: [[0, 0], [0.14, 1.04], [0.22, 1], [0.74, 1], [0.98, -0.12], [1.15, 0]], open: [[0, 0], [0.2, -0.06], [0.4, 0.62, "out"], [0.52, 0.46], [0.66, 0.52], [0.86, 0], [1.15, 0]], hop: [[0, 0], [0.18, -0.06], [0.38, 0.2, "out"], [0.54, 0, "in"], [1.15, 0]], flip: none, star: [[0, 0], [0.34, 0], [0.46, 0.7, "out"], [0.7, 0]] },
    more: { s: 1.6, hit: 0.96, press: [[0, 1], [0.16, 0.94], [0.32, 1.04, "out"], [0.5, 1], [0.95, 1], [1, 0.93, "out"], [1.12, 1.02], [1.3, 1]], grip: [[0, 0], [0.14, 1.04], [0.22, 1], [1.2, 1], [1.44, -0.1], [1.6, 0]], open: [[0, 0], [0.2, -0.08], [0.42, 0.72, "out"], [0.54, 0.56], [1.1, 0.62], [1.32, 0], [1.6, 0]], hop: [[0, 0], [0.4, 0], [0.5, -0.07], [0.72, 0.62, "out"], [0.95, 0, "in"], [1.02, 0.05], [1.1, 0], [1.6, 0]], flip: [[0, 0], [0.48, 0], [0.94, 1]], star: [[0, 0], [0.9, 0], [1.02, 1, "out"], [1.34, 0]] },
    win: { s: 1.3, hit: 0.36, press: [[0, 1], [0.14, 0.86, "out"], [0.24, 0.84], [0.36, 1.12, "out"], [0.5, 0.97], [0.62, 0.93], [0.76, 1.05, "out"], [0.98, 1.02], [1.04, 0.84, "out"], [1.16, 1.04], [1.3, 1]], grip: [[0, 0], [0.12, 1.06], [0.2, 1], [1, 1]], open: [[0, 0], [0.24, -0.1], [0.38, 1.24, "out"], [0.5, 0.88], [0.62, 1.03], [0.98, 1.02], [1.06, 1.16, "out"], [1.18, 0.97], [1.3, 1]], hop: [[0, 0], [0.24, -0.08], [0.36, 0.26, "out"], [0.5, 0, "in"], [0.6, -0.08], [0.8, 1, "out"], [1.02, 0, "hit"], [1.1, 0.07, "out"], [1.18, 0]], flip: [[0, 0], [0.6, 0], [0.98, 1]], star: [[0, 0], [0.98, 0], [1.08, 1, "out"], [1.3, 0.12]] },
    loop: { s: 1.5, at: 0.6, wave: 0.09, hop: [[0, 0], [0.24, -0.06], [0.42, 0.66, "out"], [0.6, 0, "in"], [0.66, 0.05, "out"], [0.72, 0], [1, 0]], flip: [[0, 0], [0.24, 0], [0.58, 1], [1, 1]], star: [[0, 0.12], [0.1, 0], [0.57, 0], [0.64, 1, "out"], [0.84, 0], [1, 0.12]] },
  },
  /** The mist in the ball turns and glows, the ball stirs in its claws. Won: it dims, the mist whirls up, all of it trembles harder and harder, the ball leaps out of the claws and floats over them. */
  orb: {
    mid: ball, r: 112, float: 58, tremble: { a: 9, hz: 88 },
    rest: { s: 1.2, hit: 0.55, spin: [[0, 0], [0.16, -0.35], [1.15, 6.283]], swell: [[0, 0], [0.16, -0.04], [0.55, 0.08], [0.8, 0.01], [1.2, 0]], glow: [[0, 0], [0.2, 0], [0.6, 1], [1.2, 0]], up: [[0, 0], [0.16, -0.06], [0.55, 0.36, "out"], [0.86, -0.04, "in"], [1, 0.03], [1.2, 0]] },
    more: { s: 1.7, hit: 0.5, spin: [[0, 0], [0.18, -0.5], [1.6, 12.566]], swell: [[0, 0], [0.18, -0.06], [0.42, 0.08, "out"], [0.6, 0.02], [0.9, 0.06], [1.3, 0], [1.42, -0.05, "in"], [1.52, 0.03], [1.7, 0]], glow: [[0, 0], [0.2, 0], [0.5, 1.2], [1.3, 0.7], [1.6, 0]], up: [[0, 0], [0.18, -0.12], [0.42, 1.12, "out"], [0.64, 0.86], [0.92, 1.05], [1.14, 0.94], [1.4, 0, "in"], [1.46, -0.1, "out"], [1.58, 0.05], [1.7, 0]] },
    win: { s: 1.15, hit: 0.68, shake: [[0, 0], [0.12, 0.1], [0.62, 1, "in"], [0.68, 0]], spin: [[0, 0], [0.12, -0.5], [0.68, 10, "in"], [1.15, 15.7, "out"]], swell: [[0, 0], [0.14, -0.08], [0.6, 0.06, "in"], [0.68, -0.05], [0.76, 0.16, "out"], [0.96, 0.02], [1.15, 0.05]], glow: [[0, 0], [0.12, 0.1], [0.68, 1.4, "in"], [1.15, 0.8]], up: [[0, 0], [0.14, -0.12], [0.6, -0.1], [0.68, -0.16], [0.86, 1.4, "out"], [1.02, 0.86], [1.15, 1]] },
    loop: { s: 1.8, at: 0.5, spin: 9, bob: 12, breath: 0.4 },
  },
  /** Gallops up and down its pole. Won: rears, leaps, whirls round the pole, lands and gallops on. */
  horse: {
    pole: 6, rise: 84, /** edge on it is still so wide */ thin: 0.13, hoof: [-60, 134] as Spot, legs: 17, split: 60, legY: 30, tail: 20, tailX: -50, head: 10, nod: [70, -40] as Spot,
    rest: { s: 1.15, hit: 0.98, up: [[0, 0], [0.12, -0.1], [0.32, 0.3, "out"], [0.52, 0, "in"], [0.58, -0.07], [0.78, 0.24, "out"], [0.98, 0, "in"], [1.04, -0.05], [1.15, 0]], rock: [[0, 0], [0.13, 0.07], [0.3, -0.11, "out"], [0.54, 0.07], [0.76, -0.08], [0.95, 0.03], [1.07, 0]], whirl: none },
    more: { s: 1.3, hit: 0.9, up: [[0, 0], [0.14, -0.13], [0.4, 0.72, "out"], [0.68, 0.62], [0.9, 0, "in"], [0.96, -0.12, "out"], [1.12, 0.04], [1.3, 0]], rock: [[0, 0], [0.16, -0.14], [0.4, -0.17], [0.74, 0.05], [0.9, 0.09], [1.06, -0.03], [1.3, 0]], whirl: [[0, 0], [0.32, 0], [0.82, 1], [1.3, 1]] },
    win: { s: 1.05, hit: 0.9, up: [[0, 0], [0.14, -0.14], [0.42, 1, "out"], [0.72, 0.9], [0.9, 0, "hit"], [0.96, -0.14, "out"], [1.05, 0]], rock: [[0, 0], [0.16, -0.16], [0.4, -0.2], [0.78, 0.05], [0.9, 0.1], [1.05, 0]], whirl: [[0, 0], [0.36, 0], [0.84, 1]] },
    loop: { s: 0.76, at: 0.75, rise: 0.33, rock: 0.11 },
  },
  /** Its hands jump and it swings. Won: it swings wider and wider while the hands race to twelve, and it rings: it leaps and shakes like an alarm, a lid of light lies on its dial and swings open. */
  watch: {
    hub, bow: [-0.7, -154] as Spot, hop: 84, /** the chain, so far from the hub, comes so much later, s, and is flung so far, units a rad */ chain: { from: 122, to: 156, lag: 0.13, k: 130 }, stop: { long: -1.013, short: 0.932 }, turns: [3, 1], /** a jump of the hands: how much of it is over at once, how it rings */ jump: { s: 0.09, hz: 34, damp: 11, over: 0.4 }, gems: [[-2.8, 21.9], [-88, -30], [84, 74]] as readonly Spot[], /** the lid of light swings open by so much, rad */ lid: 2.5,
    rest: { s: 1.2, hit: 0.7, press: whole, swing: [[0, 0], [0.12, -0.06], [0.3, 0.19], [0.54, -0.15], [0.75, 0.08], [0.92, -0.03], [1.06, 0]], /** when the hands jump */ jumps: [0.1, 0.32, 0.54, 0.76], race: none, glow: none, lid: none, shine: none },
    more: { s: 1.35, hit: 0.86, press: [[0, 1], [0.12, 0.95, "out"], [0.8, 1.05], [0.87, 0.95, "in"], [0.96, 1.06, "out"], [1.1, 0.99], [1.35, 1]], swing: [[0, 0], [0.14, -0.05], [0.84, 0.05], [0.93, -0.14, "out"], [1.03, 0.1], [1.13, -0.06], [1.23, 0.02], [1.35, 0]], jumps: [], race: none, glow: none, lid: none, shine: none, /** both hands run round, the long one three times */ gone: [[0, 0], [0.12, -0.02], [0.86, 1, "in"], [1.35, 1]] },
    win: { s: 1.3, hit: 0.86, press: [[0, 1], [0.1, 0.93, "out"], [0.2, 1.02], [0.72, 1.04], [0.85, 0.88, "in"], [0.92, 1.2, "out"], [1.1, 1.03], [1.15, 0.95, "out"], [1.3, 1]], swing: [[0, 0], [0.12, -0.1], [0.3, 0.15], [0.48, -0.2], [0.66, 0.24], [0.8, -0.1], [0.86, 0, "in"], [0.9, 0.17, "out"], [0.95, -0.16], [1, 0.15], [1.05, -0.13], [1.1, 0.1], [1.15, -0.07], [1.21, 0.04], [1.3, 0]], /** it leaps as it rings */ up: [[0, 0], [0.84, 0], [0.97, 1, "out"], [1.12, 0, "in"], [1.19, 0.18, "out"], [1.26, 0, "in"], [1.3, 0]], jumps: [], race: [[0, 0], [0.14, -0.04], [0.86, 1, "in"]], glow: [[0, 0], [0.84, 0.1, "in"], [0.88, 1, "out"], [1.3, 0.2]], lid: [[0, 0], [0.93, 0], [1.2, 1, "in"]], shine: [[0, 0], [0.82, 0], [0.87, 1, "out"], [1.02, 0.85], [1.2, 0]] },
    loop: { s: 1.2, at: 0.5, swing: 0.16, ticks: 2 },
  },
  /** Beats twice; its gear and its key turn. Won: it hops from one side to the other with two hard beats, presses itself together, its gear races, and it leaps up in a clap: light bursts out of its keyhole. */
  heart: {
    mid: [2, 14] as Spot, /** the way of its key, a unit of it */ along: [0.405, -0.914] as Spot, /** how far the rays of its keyhole reach, dark and at their brightest */ ray: [0.55, 1.35], key: 3.1416, r: 166, foot: 156, hop: 104, wide: 0.6,
    rest: { s: 1.15, hit: 0.14, beat: [[0, 0], [0.07, -0.04], [0.15, 0.13, "out"], [0.27, 0], [0.35, 0.17, "out"], [0.52, -0.015], [0.62, -0.03], [0.7, 0.1, "out"], [0.84, 0], [0.9, 0.12, "out"], [1.15, 0]], gear: [[0, 0], [0.1, -0.3], [0.44, 3.3, "out"], [0.62, 3.1], [1.05, 6.283, "out"]], key: [[0, 0], [0.3, 0.04], [0.8, 2]], glow: [[0, 0], [0.15, 0.8, "out"], [0.3, 0.2], [0.36, 1, "out"], [0.8, 0.3], [1.1, 0]], flash: [[0, 0], [0.3, 0], [0.38, 0.5, "out"], [0.62, 0]] },
    more: { s: 1.3, hit: 0.9, beat: [[0, 0], [0.08, -0.06], [0.17, 0.13, "out"], [0.3, 0], [0.38, 0.16, "out"], [0.54, 0.01], [0.82, -0.1, "in"], [0.9, 0.24, "out"], [1.04, 0], [1.14, 0.04], [1.3, 0]], gear: [[0, 0], [0.3, 0.5], [0.9, 12, "in"], [1.2, 12.566, "out"]], key: [[0, 0], [0.3, 0], [0.86, 4, "in"], [1.3, 4]], glow: [[0, 0], [0.18, 0.7, "out"], [0.3, 0.3], [0.38, 0.9, "out"], [0.6, 0.4], [0.9, 1.4, "in"], [1.3, 0]], flash: [[0, 0], [0.84, 0], [0.92, 1, "out"], [1.22, 0]] },
    win: {
      s: 1.36, hit: 0.9, /** its two beats before the clap throw something too */ early: [0.17, 0.37], beat: [[0, 0], [0.08, -0.08], [0.18, 0.2, "out"], [0.3, 0], [0.38, 0.27, "out"], [0.54, 0.02], [0.82, -0.14, "in"], [0.92, 0.36, "out"], [1.08, 0.03], [1.18, 0.12, "out"], [1.36, 0]],
      up: [[0, 0], [0.09, 0], [0.19, 0.3, "out"], [0.29, 0, "in"], [0.4, 0.44, "out"], [0.52, 0, "in"], [0.84, 0], [0.99, 1, "out"], [1.15, 0, "hit"], [1.36, 0]], turn: [[0, 0], [0.09, 0.05], [0.2, -0.2, "out"], [0.3, -0.05], [0.4, 0.22, "out"], [0.54, 0.05], [0.7, 0], [0.86, 0], [0.99, -0.12, "out"], [1.15, 0.05], [1.36, 0]],
      press: [[0, 1], [0.09, 0.9], [0.19, 1.05, "out"], [0.31, 0.9, "out"], [0.4, 1.06, "out"], [0.54, 0.9, "out"], [0.66, 0.97], [0.84, 0.79, "out"], [0.93, 1.12, "out"], [1.12, 1.03], [1.18, 0.78, "out"], [1.28, 1.05, "out"], [1.36, 1]],
      gear: [[0, 0], [0.3, 0.5], [0.9, 12, "in"], [1.15, 12.566, "out"]], key: [[0, 0], [0.36, 0], [0.86, 4, "in"]], glow: [[0, 0], [0.18, 0.7, "out"], [0.3, 0.3], [0.38, 1, "out"], [0.6, 0.4], [0.9, 1.5, "in"], [1.15, 0.5]], flash: [[0, 0], [0.12, 0], [0.19, 0.4, "out"], [0.3, 0], [0.33, 0], [0.4, 0.6, "out"], [0.52, 0.06], [0.84, 0.3], [0.94, 1.35, "out"], [1.12, 0.5], [1.36, 0.16]],
    },
    loop: { s: 0.95, at: 0.34, flash: [[0, 0.16], [0.24, 0.1], [0.37, 0.9, "out"], [0.62, 0.12], [0.95, 0.16]], beat: [[0, 0], [0.08, -0.03], [0.16, 0.1, "out"], [0.27, 0.01], [0.35, 0.19, "out"], [0.6, 0], [0.95, 0]], /** it hops with its second beat, rocks from one side to the other */ up: [[0, 0], [0.24, 0], [0.37, 0.24, "out"], [0.52, 0, "in"], [0.95, 0]], rock: 0.075, gear: 3.1416 },
  },
  /** The mask nods in its ruff, its horns sway after it and its bells ring one after another; it blinks. Won: it ducks into the ruff, trembles, leaps up out of it, all three bells ring, and it winks with a glint on its ruby tear. */
  jester: {
    neck, foot: 156, wide: 0.6, hop: 74, /** how far it nods up out of its ruff */ nod: 30, bells, lids, tear, tremble: { a: 4, hz: 74 },
    /** the horns come `lag` s after the mask: from which height or how far aside a point belongs to one, and where the horn is loose; how much of the mask's turn, of its flight (rad a unit) they are left behind */
    horns: { side: [62, -55] as Spot, from: 64, to: 112, top: [8, -90] as Spot, low: -82, high: -146, aside: [52, 76] as Spot, lag: 0.085, lean: 1.7, fly: 0.0125, most: 0.62 },
    /** a bell once struck: how far it swings, how fast, how soon it is quiet */ bell: { a: 0.62, hz: 27, damp: 4.6 }, /** the ruff after the mask */ ruff: { lean: 0.45, lag: 0.05, k: 0.16 }, glint: { k: 1.5, turn: 1.2 },
    rest: { s: 1.35, hit: 0.3, press: [[0, 1], [0.12, 0.96], [0.3, 1.03, "out"], [0.5, 0.99], [0.7, 1]], up: none, nod: [[0, 0], [0.14, -0.35], [0.3, 0.7, "out"], [0.5, -0.1], [0.68, 0.12], [0.9, 0]], lean: [[0, 0], [0.13, 0.05], [0.34, -0.13, "out"], [0.62, 0.11], [0.86, -0.045], [1.08, 0.02], [1.35, 0]], ring: [0.3, 0.44, 0.58], left: [[0, 0], [0.5, 0], [0.57, 1, "in"], [0.63, 1], [0.74, 0, "out"]], right: [[0, 0], [0.5, 0], [0.57, 1, "in"], [0.63, 1], [0.74, 0, "out"]], glint: none, shake: none },
    more: { s: 1.8, hit: 0.86, press: [[0, 1], [0.16, 0.93], [0.4, 0.92], [0.54, 1.07, "out"], [0.72, 0.98], [0.9, 1]], up: [[0, 0], [0.4, 0], [0.54, 0.22, "out"], [0.68, 0, "in"], [1.8, 0]], nod: [[0, 0], [0.2, -0.9], [0.4, -1], [0.54, 1.1, "out"], [0.7, 0], [0.84, 0.3], [1.3, 0.25], [1.55, 0]], lean: [[0, 0], [0.2, 0.03], [0.4, 0.05], [0.58, -0.1, "out"], [0.82, 0.16, "out"], [1.24, 0.14], [1.5, -0.05], [1.68, 0.015], [1.8, 0]], ring: [0.56, 0.7, 0.62], left: [[0, 0], [0.12, 0], [0.2, 0.55], [0.42, 0.55], [0.5, 0, "out"]], right: [[0, 0], [0.12, 0], [0.2, 0.55], [0.42, 0.55], [0.5, 0, "out"], [0.78, 0], [0.85, 1, "in"], [1.06, 1], [1.18, 0, "out"]], glint: [[0, 0], [0.84, 0], [0.96, 1, "out"], [1.3, 0]], shake: none },
    win: { s: 1.35, hit: 0.46, press: [[0, 1], [0.15, 0.82, "out"], [0.34, 0.78], [0.46, 1.16, "out"], [0.62, 1.03], [0.7, 0.84, "out"], [0.82, 1.06, "out"], [0.96, 0.99], [1.35, 1]], up: [[0, 0], [0.34, 0], [0.5, 1, "out"], [0.68, 0, "in"], [1.35, 0]], nod: [[0, 0], [0.16, -1], [0.34, -1.2], [0.47, 1.6, "out"], [0.66, 0.3], [0.74, -0.7, "out"], [0.88, 0.6], [1.02, 0.3], [1.35, 0.35]], lean: [[0, 0], [0.16, 0.04], [0.34, 0.06], [0.52, -0.2, "out"], [0.72, 0.05], [0.94, 0.17, "out"], [1.22, 0.14], [1.35, 0]], ring: [0.48, 0.56, 0.52], left: [[0, 0], [0.1, 0], [0.18, 0.7], [0.36, 0.7], [0.44, 0, "out"]], right: [[0, 0], [0.1, 0], [0.18, 0.7], [0.36, 0.7], [0.44, 0, "out"], [0.86, 0], [0.93, 1, "in"], [1.12, 1], [1.24, 0, "out"]], glint: [[0, 0], [0.92, 0], [1.02, 1, "out"], [1.32, 0]], shake: [[0, 0], [0.14, 0.4], [0.32, 1], [0.35, 0]] },
    /** it rocks from one side to the other: the bells ring on that side, every other time it winks */ loop: { s: 1.3, at: 0.26, lean: 0.15, nod: 0.45, hop: 0.16, ring: [0.26, 0.76, 0.5], wink: [[0, 0], [0.3, 0], [0.36, 1, "in"], [0.5, 1], [0.6, 0, "out"], [1, 0]], glint: [[0, 0], [0.34, 0], [0.42, 1, "out"], [0.64, 0], [1, 0]] },
  },
} as const satisfies Readonly<Record<Sym, Readonly<Record<string, unknown>> & { readonly rest: Act; readonly more: Act; readonly win: Act; readonly loop: Tracks & { readonly s: number; readonly at: number } }>>;

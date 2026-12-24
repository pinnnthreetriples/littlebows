// The eight symbols of «Барабаны» as things with moving parts (games/reels/rig.ts): what each is put together from, how it stirs at rest and how it
// lives when it has won (games/reels/win/pose.ts). A place is units from the middle of the symbol's picture, times are s, turns rad. The pictures: tools/make-symbols.py.
import type { ArtName } from "../art";
import type { Sym } from "./reels";

type Spot = readonly [number, number];
/** [time, value, how it comes there]: read by `track` (games/reels/track.ts); without a word it eases both ways, "in" gathers speed, "out" loses it, "hit" falls, "over" goes past and comes back */
export type Bend = "in" | "out" | "hit" | "over";
export type Track = readonly (readonly [number, number, Bend?])[];

/** `pivot`: what it turns about; `at`, `k`: it stands elsewhere than it was painted, and so big; `off`: not seen at rest */
export interface Piece { readonly art: ArtName; readonly pivot: Spot; readonly at?: Spot; readonly k?: number; readonly off?: true }
export interface RigLook {
  /** the piece whose net bends, and what it turns into when it is upside down */
  readonly main: ArtName; readonly turned?: ArtName;
  /** what lies under it, from the back, and over it */
  readonly low: readonly Piece[]; readonly top: readonly Piece[];
  /** the colour of its own light */
  readonly light: number;
}

/** the places the pieces turn about */
const foot: Spot = [18, 130], hub: Spot = [-5.9, 24.9], ball: Spot = [0, -49.6], cog: Spot = [-7, 15.1], coil: Spot = [2, 95], wink: Spot = [40, 12];
/** At most four pieces under the main one and three over it (games/reels/rig.ts LOW, TOP); pose.ts names them by their places here. */
export const rigs: Readonly<Record<Sym, RigLook>> = {
  hat: {
    main: "rl_s_hat", turned: "rl_p_hat_front", light: 0xb45cff, top: [],
    low: [
      { art: "rl_p_hat_mouth", pivot: [0, -60], off: true }, { art: "rl_p_cards_moon", pivot: [18, -11], at: [-18, 6], k: 0.58, off: true },
      { art: "rl_p_cards_back", pivot: [18, -13], at: [18, 6], k: 0.58, off: true }, { art: "rl_p_cards_star", pivot: [42, -9], at: [0, 8], k: 0.57, off: true },
    ],
  },
  seven: { main: "rl_s_seven", light: 0xff2e4d, low: [], top: [{ art: "rl_p_seven_gear", pivot: [26, -34] }] },
  cards: { main: "rl_p_cards_star", light: 0xffe2b0, low: [{ art: "rl_p_cards_moon", pivot: foot }, { art: "rl_p_cards_back", pivot: foot }], top: [] },
  orb: { main: "rl_p_orb_ball", light: 0x35e0ff, low: [], top: [{ art: "rl_p_orb_whirl", pivot: ball }, { art: "rl_p_orb_gloss", pivot: ball }, { art: "rl_p_orb_stand", pivot: [0, 150] }] },
  horse: { main: "rl_p_horse_body", light: 0xffc04a, low: [{ art: "rl_p_horse_pole", pivot: [6, 0] }], top: [{ art: "rl_p_horse_pole", pivot: [6, 0], off: true }] },
  watch: { main: "rl_p_watch_case", light: 0x4f9cff, low: [], top: [{ art: "rl_p_watch_short", pivot: hub }, { art: "rl_p_watch_long", pivot: hub }] },
  heart: { main: "rl_p_heart_body", light: 0xff5fae, low: [{ art: "rl_p_heart_key", pivot: [65, -88.9] }], top: [{ art: "rl_p_heart_gear", pivot: cog }] },
  jester: { main: "rl_p_jester_cap", light: 0x2be38a, low: [{ art: "rl_p_jester_ruff", pivot: [2, 168] }, { art: "rl_p_jester_spring", pivot: coil, off: true }], top: [{ art: "rl_p_jester_lid", pivot: wink, off: true }] },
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
  /** The cards snap shut and open one after another. Won: they are held shut, thrown wide open, turn over in a wave, the middle one jumps. */
  cards: {
    /** how each of the two under it turns: to the card on top as they shut, 1, and as they are thrown open, below 0: the left one to the left, the other from behind it out to the right */ shut: [0.55, 0.3], wide: [0.46, 1.3], /** the card on top turns over about its own middle: where it is, how it leans */ mid: [42, -9] as Spot, lean: 0.17, lag: 0.045, /** each turns over so much later than the one before */ wave: 0.09, hop: 70, tilt: 0.05, ripple: 7, foot: 118,
    rest: { s: 1.05, hit: 0.36, open: [[0, 0], [0.16, 0.9], [0.26, 1], [0.42, -0.5, "out"], [0.56, 0.16], [0.7, -0.06], [0.9, 0]], hop: [[0, 0], [0.3, 0.06], [0.48, -0.42, "out"], [0.64, 0.05, "in"], [0.78, 0]], flip: none },
    more: { s: 1.35, hit: 0.44, open: [[0, 0], [0.14, 0.95], [0.22, 1.02], [0.38, -0.42, "out"], [0.56, -0.16], [0.9, -0.22], [1.08, 0.12], [1.22, -0.04], [1.35, 0]], hop: [[0, 0], [0.24, 0.08], [0.46, -0.62, "out"], [0.76, 0.06, "in"], [0.9, 0]], flip: [[0, 0], [0.3, 0], [0.74, 1], [1.35, 1]] },
    win: { s: 1.3, hit: 0.34, open: [[0, 0], [0.12, 1], [0.2, 1.06], [0.35, -0.8, "out"], [0.48, -0.4], [0.62, -0.6], [1, -0.46]], hop: [[0, 0], [0.2, 0.1], [0.34, -0.5, "out"], [0.46, 0, "in"], [0.84, 0.1], [1, -1, "out"], [1.18, 0.1, "hit"], [1.28, 0]], flip: [[0, 0], [0.46, 0], [0.78, 1]] },
    loop: { s: 1.4, at: 0.62, wave: 0.1, hop: [[0, 0], [0.36, 0.08], [0.5, -0.46, "out"], [0.64, 0.05, "in"], [0.74, 0]], flip: [[0, 0], [0.36, 0], [0.62, 1], [1, 1]] },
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
  /** Its hands jump and it swings. Won: it swings wider and wider while the hands race to twelve, and it rings: it leaps and shakes like an alarm. */
  watch: {
    hub, bow: [-3, -168] as Spot, hop: 84, /** the chain, so far from the hub, comes so much later, s, and is flung so far, units a rad */ chain: { from: 124, to: 166, lag: 0.13, k: 130 }, stop: { long: -0.92, short: 0.92 }, turns: [3, 1], /** a jump of the hands: how much of it is over at once, how it rings */ jump: { s: 0.09, hz: 34, damp: 11, over: 0.4 }, gems: [[-100, -40], [92, -44], [-6, 152]] as readonly Spot[],
    rest: { s: 1.2, hit: 0.7, press: whole, swing: [[0, 0], [0.12, -0.06], [0.3, 0.19], [0.54, -0.15], [0.75, 0.08], [0.92, -0.03], [1.06, 0]], /** when the hands jump */ jumps: [0.1, 0.32, 0.54, 0.76], race: none, glow: none },
    more: { s: 1.35, hit: 0.86, press: [[0, 1], [0.12, 0.95, "out"], [0.8, 1.05], [0.87, 0.95, "in"], [0.96, 1.06, "out"], [1.1, 0.99], [1.35, 1]], swing: [[0, 0], [0.14, -0.05], [0.84, 0.05], [0.93, -0.14, "out"], [1.03, 0.1], [1.13, -0.06], [1.23, 0.02], [1.35, 0]], jumps: [], race: none, glow: none, /** both hands run round, the long one three times */ gone: [[0, 0], [0.12, -0.02], [0.86, 1, "in"], [1.35, 1]] },
    win: { s: 1.3, hit: 0.86, press: [[0, 1], [0.1, 0.93, "out"], [0.2, 1.02], [0.72, 1.04], [0.85, 0.88, "in"], [0.92, 1.2, "out"], [1.1, 1.03], [1.15, 0.95, "out"], [1.3, 1]], swing: [[0, 0], [0.12, -0.1], [0.3, 0.15], [0.48, -0.2], [0.66, 0.24], [0.8, -0.1], [0.86, 0, "in"], [0.9, 0.17, "out"], [0.95, -0.16], [1, 0.15], [1.05, -0.13], [1.1, 0.1], [1.15, -0.07], [1.21, 0.04], [1.3, 0]], /** it leaps as it rings */ up: [[0, 0], [0.84, 0], [0.97, 1, "out"], [1.12, 0, "in"], [1.19, 0.18, "out"], [1.26, 0, "in"], [1.3, 0]], jumps: [], race: [[0, 0], [0.14, -0.04], [0.86, 1, "in"]], glow: [[0, 0], [0.84, 0.1, "in"], [0.88, 1, "out"], [1.3, 0.2]] },
    loop: { s: 1.2, at: 0.5, swing: 0.16, ticks: 2 },
  },
  /** Beats twice; its gear and its key turn. Won: it hops from one side to the other with two hard beats, presses itself together, its gear races, and it leaps up in a clap. */
  heart: {
    mid: [-7, 15] as Spot, key: 3.1416, /** which way the key is pushed out */ push: [0.44, -0.9] as Spot, r: 160, foot: 152, hop: 104, wide: 0.6,
    rest: { s: 1.15, hit: 0.14, beat: [[0, 0], [0.07, -0.04], [0.15, 0.13, "out"], [0.27, 0], [0.35, 0.17, "out"], [0.52, -0.015], [0.62, -0.03], [0.7, 0.1, "out"], [0.84, 0], [0.9, 0.12, "out"], [1.15, 0]], gear: [[0, 0], [0.1, -0.3], [0.44, 3.3, "out"], [0.62, 3.1], [1.05, 6.283, "out"]], key: [[0, 0], [0.3, 0.04], [0.8, 2]], glow: [[0, 0], [0.15, 0.8, "out"], [0.3, 0.2], [0.36, 1, "out"], [0.8, 0.3], [1.1, 0]] },
    more: { s: 1.3, hit: 0.9, beat: [[0, 0], [0.08, -0.06], [0.17, 0.13, "out"], [0.3, 0], [0.38, 0.16, "out"], [0.54, 0.01], [0.82, -0.1, "in"], [0.9, 0.24, "out"], [1.04, 0], [1.14, 0.04], [1.3, 0]], gear: [[0, 0], [0.3, 0.5], [0.9, 12, "in"], [1.2, 12.566, "out"]], key: [[0, 0], [0.3, 0], [0.86, 4, "in"], [1.3, 4]], glow: [[0, 0], [0.18, 0.7, "out"], [0.3, 0.3], [0.38, 0.9, "out"], [0.6, 0.4], [0.9, 1.4, "in"], [1.3, 0]] },
    win: {
      s: 1.36, hit: 0.9, /** its two beats before the clap throw something too */ early: [0.17, 0.37], beat: [[0, 0], [0.08, -0.08], [0.18, 0.2, "out"], [0.3, 0], [0.38, 0.27, "out"], [0.54, 0.02], [0.82, -0.14, "in"], [0.92, 0.36, "out"], [1.08, 0.03], [1.18, 0.12, "out"], [1.36, 0]],
      up: [[0, 0], [0.09, 0], [0.19, 0.3, "out"], [0.29, 0, "in"], [0.4, 0.44, "out"], [0.52, 0, "in"], [0.84, 0], [0.99, 1, "out"], [1.15, 0, "hit"], [1.36, 0]], turn: [[0, 0], [0.09, 0.05], [0.2, -0.2, "out"], [0.3, -0.05], [0.4, 0.22, "out"], [0.54, 0.05], [0.7, 0], [0.86, 0], [0.99, -0.12, "out"], [1.15, 0.05], [1.36, 0]],
      press: [[0, 1], [0.09, 0.9], [0.19, 1.05, "out"], [0.31, 0.9, "out"], [0.4, 1.06, "out"], [0.54, 0.9, "out"], [0.66, 0.97], [0.84, 0.79, "out"], [0.93, 1.12, "out"], [1.12, 1.03], [1.18, 0.78, "out"], [1.28, 1.05, "out"], [1.36, 1]],
      gear: [[0, 0], [0.3, 0.5], [0.9, 12, "in"], [1.15, 12.566, "out"]], key: [[0, 0], [0.36, 0], [0.86, 4, "in"]], glow: [[0, 0], [0.18, 0.7, "out"], [0.3, 0.3], [0.38, 1, "out"], [0.6, 0.4], [0.9, 1.5, "in"], [1.15, 0.5]],
    },
    loop: { s: 0.95, at: 0.34, beat: [[0, 0], [0.08, -0.03], [0.16, 0.1, "out"], [0.27, 0.01], [0.35, 0.19, "out"], [0.6, 0], [0.95, 0]], /** it hops with its second beat, rocks from one side to the other */ up: [[0, 0], [0.24, 0], [0.37, 0.24, "out"], [0.52, 0, "in"], [0.95, 0]], rock: 0.075, gear: 3.1416 },
  },
  /** Its head nods in the collar, the bells ring after it. Its trick: it leaps up on its spring and winks. Won: it trembles, sinks into the collar, flies out on the spring, and winks once a loop. */
  jester: {
    coil, box: 168, long: 60, wink, /** the horns and their bells come after the face: from so far from its middle, how far they swing */ horns: { at: [2, 14] as Spot, from: 92, reach: 78, k: 0.55 }, /** sunk into its collar the head is so small */ least: 0.86, bells: [[-113, 58], [114, 58], [51, -104]] as readonly Spot[], tremble: { a: 5, hz: 74 },
    rest: { s: 1.2, hit: 0.3, spring: [[0, 1], [0.15, 0.8], [0.3, 1.24, "out"], [0.46, 0.9], [0.62, 1.08], [0.78, 0.96], [0.95, 1.02], [1.2, 1]], /** how far its eye is shut: at once, never half */ wink: [[0, 0], [0.62, 0], [0.63, 1], [0.86, 1], [0.87, 0]], lean: [[0, 0], [0.15, 0.04], [0.34, -0.13], [0.54, 0.1], [0.74, -0.06], [0.95, 0.02], [1.2, 0]], shake: none },
    more: { s: 1.75, hit: 0.72, spring: [[0, 1], [0.14, 1.1], [0.32, 0.55, "in"], [0.62, 0.5], [0.72, 2.2, "out"], [0.88, 1.3], [1.02, 1.75], [1.2, 1.6], [1.4, 0.8, "in"], [1.54, 1.08], [1.75, 1]], wink: [[0, 0], [0.96, 0], [0.97, 1], [1.26, 1], [1.27, 0]], lean: [[0, 0], [0.62, 0], [0.76, -0.14], [0.94, 0.15], [1.14, -0.1], [1.34, 0.06], [1.54, -0.02], [1.75, 0]], shake: [[0, 0], [0.32, 0.3], [0.5, 1], [0.6, 0.2], [0.63, 0]] },
    win: { s: 1.3, hit: 0.5, spring: [[0, 1], [0.14, 1.12], [0.32, 0.5, "in"], [0.43, 0.42], [0.53, 2.7, "out"], [0.68, 1.3], [0.82, 1.95], [0.98, 1.5], [1.14, 1.72], [1.3, 1.6]], wink: [[0, 0], [0.86, 0], [0.87, 1], [1.16, 1], [1.17, 0]], lean: [[0, 0], [0.43, 0], [0.56, -0.12], [0.76, 0.16], [0.98, -0.1], [1.3, 0]], shake: [[0, 0], [0.1, 0.4], [0.32, 1], [0.41, 0.2], [0.44, 0]] },
    loop: { s: 1.2, at: 0.25, spring: 0.18, lean: 0.24, /** a part of the loop, as its head stands to the side */ wink: [0.62, 0.84] },
  },
} as const satisfies Readonly<Record<Sym, Readonly<Record<string, unknown>> & { readonly rest: Act; readonly more: Act; readonly win: Act; readonly loop: Tracks & { readonly s: number; readonly at: number } }>>;

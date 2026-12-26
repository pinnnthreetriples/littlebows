// The way from «Барабаны» to the red page and back (games/reels/saleWay.ts, saleTabs.ts, saleProp.ts): what has won leaves its cells, the theatre's wine curtain closes behind
// it, one beat before the shut cloth; then the cloth is drawn up and aside, what was won falls into the three places and turns into the chests, its gold sign flies up and
// strikes the number. Back: the curtain closes over the page and opens on the reels. Units of the stage 1170 wide, times in s, turns in rad.
import type { ArtName } from "../art";
import { palette } from "../tokens";
type P2 = readonly [number, number];
type P4 = readonly [number, number, number, number];

export const wayLook = {
  /** One half of the curtain on a net of points. In shares of its picture (rl_wine): `tile` repeats sideways between two dark folds, then its last fold (`tail`), then the rope; `hem`: where the
   *  gold band begins. `wide`: a tile as it hangs; `most` tiles a half; `rope`, `fringe`: how big they hang, `over` the screen's top it begins */
  cloth: {
    tile: [0.1465, 0.8496] as P2, tail: 0.9668, hem: 0.9486, wide: 520, most: 4, rope: 36, fringe: 82, over: 24, columns: 8, rows: 14, past: 6,
    /** the four springs it hangs by, from the rail to the hem: [pull, drag]; two halves that meet give and spring back */
    links: [[900, 52], [620, 38], [420, 29], [300, 22]] as readonly P2[], bounce: 0.22, tick: 0.008, longest: 0.05,
    /** the ripple of the folds: at rest, with speed, at most; how it runs */
    idle: 5, wave: 9, waveMost: 34, folds: 19, slant: 3.4, hz: 4.6, scallop: 9,
    /** drawn up: the corner of the hem goes up by so much of the height, from `from` of the height down */
    swag: 0.34, from: 0.36,
    /** the soft shadow before each leading edge; the dark at the top and the foot of the shut cloth, the warm light in its middle, that breathes */
    shade: { w: 300, h: 1.5, a: 0.7 }, dusk: { tint: palette.ink7, a: 0.92, w: 2.2, h: [900, 620] as P2 }, pool: { tint: palette.orange3, a: 0.42, w: 1700, h: 1500, y: 0.43, sway: 0.12, hz: 2.2 },
  },
  /** each link's way: how much later than the first, how long. `close`: the rail leads; `rise`: the waist is drawn first, then the hem, last the rail; `part`: straight to the sides; `cover`: over the page */
  ways: {
    close: { at: [0, 0.05, 0.1, 0.15] as P4, s: 0.44 }, rise: { at: [0.17, 0, 0.05, 0.13] as P4, s: 0.5 }, cover: { at: [0, 0.02, 0.05, 0.08] as P4, s: 0.27 }, part: { at: [0, 0.03, 0.06, 0.1] as P4, s: 0.36 },
  },
  /** What has won, before the cloth: it swells out of its cell, flies up to its place in the row. The row: how wide a side one is at most, its height (a share of the screen's), how much bigger the
   *  middle one is and how much higher it hangs, how near they stand, what is left at the screen's sides; `of`: how wide each kind is drawn */
  prop: {
    lag: 0.045, s: 0.5, arc: 150, swell: 0.22, turn: 0.1, row: { wide: 360, y: 0.42, mid: 0.36, up: 26, near: 0.88, side: 14 }, of: { video: 262, sale: 342 }, bob: 9, hz: 2.6, sway: 0.03,
    shade: { x: 14, y: 44, k: 3.1, a: 0.6 }, light: { k: 4.4, a: 0.5, tint: palette.orange3 },
    /** they come down from over the screen when nothing stood on the reels */ above: -420,
  },
  /** The beat before the shut cloth, `at` s after they set off; while the page's pictures are still on their way it comes again and again */
  beat: { at: 0.66, s: 0.26, /** the shares of it: the bar is wide open; it strikes */ open: 0.42, hit: 0.62, hold: 0.2, again: 1.5, sparks: 7, /** the light flares and the velvet shivers with it: how much, how fast that goes */ flare: 0.75, shiver: 16, off: 4.2 },
  /** the clapper in two: where the hinge is, where each part's own hinge is; how far the bar opens and how it strikes */
  clapper: { hinge: [-81.5, -38.2] as P2, low: [0.1128, 0.1335] as P2, bar: [0.089, 0.8052] as P2, play: [-5.3, 46.8] as P2, open: -0.26, shut: 0.205, jump: 14 },
  /** the fan of five cards with its «%» (as tools/make-symbols.py `fan` lays rl_tag): turns, how far from the pivot; how it shuts before it snaps open */
  fan: { cards: ["rl_cf_moon", "rl_cf_gear", "rl_cf_back", "rl_cf_back", "rl_cf_star"] as const satisfies readonly ArtName[], turns: [-0.92, 0.92, -0.47, 0.47, 0], k: 0.4301, r: 96, y: 58, sign: 22, signK: 0.4626, shut: 0.3, over: 1.16, jump: 14 },
  /** The cloth goes up: when each place's chest is there (left, middle, right), how long its fall takes, how far up it draws first, the end of the fall in which it turns edge-on; the sign, and the
   *  number that is struck as the last gold sign has come; the whole of it */
  open: {
    chests: [0.46, 0.36, 0.55] as const, fall: 0.36, back: 1.5, edge: 0.55, sign: 0.1, sum: 0.87, s: 1.3, wide: 1.05,
    /** the gold sign on its way up: how long, how far aside, how big it comes; its tail */
    fly: { s: 0.36, arc: 230, k: 0.95, swell: 0.55, spin: 6.28, tail: { every: 0.011, size: 210, life: 0.24, fade: 4.5 } },
    /** what a chest strikes out of the podium; what the number does */ land: { n: 6, size: 0.9, v: 620, r: 60 }, strike: 12,
  },
  /** a tap: so much quicker, comes to it softly; the quick mode is quicker by itself and has no beat */
  hurry: { k: 2.3, ease: 14 }, quick: 1.45,
} as const;

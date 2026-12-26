// The velvet of the shows of «Барабаны» (games/reels/curtain.ts: the gears, a big win). Units of the stage 1170 wide, times in s.
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";
type P2 = readonly (readonly [number, number])[];

export const prizeLook = /* @__PURE__ */ skinned({
  /** The velvet: its net (points across and down a tile, tiles on the height); the share of the picture that is the braid and how wide it is hung;
   *  the picture's repeated rows; the links of the chain it hangs by: [pull, drag]; the ripple of the folds; how the halves strike */
  curtain: {
    over: 22, /** on a wide screen it is not seen at the pillar until so much of its braid is out: no thin line over the capital */ least: 46, net: [26, 8], tiles: 2, braid: 0.118, braidW: 68, wrap: 0.0034, half: 0.96,
    links: [[210, 15], [120, 9.5], [80, 7]] as P2, bounce: 0.34, press: 3, pressMost: 0.3,
    folds: 21, slant: 3.2, hz: 5.5, waveMost: 40, wave: 13, waveTop: 0.18, idle: 4, edge: 0.55, scallop: 14, lift: 30, liftMost: 90, tick: 0.008, most: 0.05, gone: 0.004,
    shade: { a: 0.75, w: 240, h: 1.5 }, dusk: { tint: 0x1c0a02, a: 0.95, w: 1.7, h: [760, 520] },
  },
} as const, home.prize);

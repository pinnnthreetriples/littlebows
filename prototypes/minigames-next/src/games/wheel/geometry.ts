import { wheelLook } from "../../design/parts/wheel";
const LK = wheelLook.geoMath;

const G = wheelLook.geometry;
// Wheel geometry (old wheel/config.js), in wheel units: the sector glass reaches RS, the rim's outer edge RO.
export const RS = G.rs;
export const RO = G.ro;
/** radius of the 30 rim lamps and studs */
export const RB = G.rb;
export const LAMPS = G.lamps;
export const BSTEP = Math.PI / LK.BSTEP.k1;
/** the wheel on a phone is drawn at 0.43 of its units when the camera is out */
export const K0 = G.k0;
export const HUBK = G.hubK;
/** the pointer's pivot above the hub */
export const POINTER_Y = G.pointerY;
export const SEG = G.seg;
const LAYOUT = G.layout;

export interface Geo {
  n: number; step: number; flat: boolean; wide: number; iconK: number; iconR: number; numR: number; numGap: number; sw: number; wedgeW: number;
}
export function geometry(n: number): Geo {
  const step = (Math.PI * 2) / n;
  const wide = Math.tan(step / 2) / Math.tan(Math.PI / LK.geometry.k1);
  const iconK = wide >= 1 ? Math.min(G.iconMax, wide) : Math.max(G.iconMin, wide - (1 - wide) * G.iconNarrow);
  const [iconR, numR] = LAYOUT[n] ?? LAYOUT[LK.geometry.k2];
  return {
    n, step, flat: n >= G.flatFrom, wide, iconK, iconR, numR,
    numGap: G.numGap * Math.min(1, wide),
    sw: (RS * G.swFrac * Math.tan(Math.PI / n)) / Math.tan(Math.PI / LK.geometry.k3),
    wedgeW: Math.round(Math.min(G.wedgeMax, G.wedgeK * wide)),
  };
}
export const NUM_POP = G.numPop;

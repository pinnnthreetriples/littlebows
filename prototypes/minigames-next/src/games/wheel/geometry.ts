// Wheel geometry (old wheel/config.js), in wheel units: the sector glass reaches RS, the rim's outer edge RO.
export const RS = 410;
export const RO = 446;
/** radius of the 30 rim lamps and studs */
export const RB = 420;
export const LAMPS = 30;
export const BSTEP = Math.PI / 15;
/** the wheel on a phone is drawn at 0.43 of its units when the camera is out */
export const K0 = 0.43;
export const HUBK = 1.18;
/** the pointer's pivot above the hub */
export const POINTER_Y = 112 - 596;
export const SEG = { w: 540, h: 200, y: 20 };
const LAYOUT: Record<number, [number, number]> = {
  4: [292, 184], 5: [292, 186], 6: [292, 190], 7: [290, 195], 8: [286, 198], 9: [298, 207], 10: [310, 216], 11: [322, 226], 12: [334, 236],
};

export interface Geo {
  n: number; step: number; flat: boolean; wide: number; iconK: number; iconR: number; numR: number; numGap: number; sw: number; wedgeW: number;
}
export function geometry(n: number): Geo {
  const step = (Math.PI * 2) / n;
  const wide = Math.tan(step / 2) / Math.tan(Math.PI / 8);
  const iconK = wide >= 1 ? Math.min(1.08, wide) : Math.max(0.58, wide - (1 - wide) * 0.25);
  const [iconR, numR] = LAYOUT[n] ?? LAYOUT[8];
  return {
    n, step, flat: n >= 8, wide, iconK, iconR, numR,
    numGap: 16 * Math.min(1, wide),
    sw: (RS * (577 / 1100) * Math.tan(Math.PI / n)) / Math.tan(Math.PI / 12),
    wedgeW: Math.round(Math.min(420, 240 * wide)),
  };
}
export const NUM_POP = 0.14;

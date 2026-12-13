// The wheel's picture: its geometry and the values of view.ts (design system; every value of its look lives here).
export const wheelLook = {
  geometry: {
    /** the sector glass reaches RS, the rim's outer edge RO (wheel units) */
    rs: 410,
    ro: 446,
    /** radius of the 30 rim lamps and studs */
    rb: 420,
    lamps: 30,
    /** the wheel on a phone is drawn at this share of its units when the camera is out */
    k0: 0.43,
    hubK: 1.18,
    /** the pointer's pivot above the hub */
    pointerY: 112 - 596,
    seg: { w: 540, h: 200, y: 20 },
    /** per sector count: [icon radius, number radius] */
    layout: {
      4: [292, 184], 5: [292, 186], 6: [292, 190], 7: [290, 195], 8: [286, 198], 9: [298, 207], 10: [310, 216], 11: [322, 226], 12: [334, 236],
    } as Record<number, readonly [number, number]>,
    /** the sector number's pop time */
    numPop: 0.14,
    /** sectors from this count on are drawn flat */
    flatFrom: 8,
    iconMax: 1.08,
    iconMin: 0.58,
    iconNarrow: 0.25,
    numGap: 16,
    swFrac: 577 / 1100,
    wedgeMax: 420,
    wedgeK: 240,
  },
  view: {
    haloSize: 340,
    haloAlpha: 0.42,
    haloSpin: 0.52,
    bulbSize: 78,
    /** the tension beam under the pointer: top-left corner and size */
    beam: { x: -110, y: -504, w: 220, h: 430 },
    beamAlpha: 0.7,
    beamPulse: [0.86, 0.14, 9] as readonly [number, number, number],
    /** a sector's shine strip: width as a share of radius, height */
    shineW: 0.62,
    shineH: 96,
    /** the dim over the dark sectors (alpha) */
    dimAlpha: 0.45 / 0.45,
  },
} as const;

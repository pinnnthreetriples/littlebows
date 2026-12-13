// The deck's end summary: motion and layout (design system; every value of its look lives here).
// Timings are seconds from the last card landing (the old numbers).

export const summaryLook = {
  motion: {
    unit: { x: 1, y: 1 }, // scale back to normal
    at: { titleIn: 0.5, piles: 0.1, soldBig: 0.72, keptBig: 0.86, commit: 2.15, cardGap: 0.03 },
    controlsLeave: { dy: 30 },
    veilAlpha: 0.82,
    titleRise: 20,
    pileSlotK: 0.56, pileNameScale: 1.3,
    bigBump: { from: 1.2, delay: 0.3 },
    cardStack: { x: 4, y: 3, z: 5 },
    toast: { y: 120, from: 130, hold: 3.2 },
    buttonRise: 30,
    tipRise: 30,
    chipPop: 0.4, chipBump: 1.35,
    key: {
      gap: 0.22, gapTotal: 1.2, start: 0.1,
      grow: 1.8, spin: 360, burst: { n: 14, k: 1, at: 0.15 },
      bob: { dy: 14, duration: 0.35, at: 0.5 },
      fly: { spin: 720, duration: 0.55, at: 1.2, scale: 0.36, dx: 24 },
      arrive: { at: 1.75, burst: { n: 8, k: 0.5 } },
    },
  },
  layout: {
    bottomSold: 106, bottomNone: 168, bottomPad: 8, topNone: 28, topSold: 62,
    scale: { head: 154, div: 96, min: 0.8, max: 1.45, face: 92, cardW: 270 },
    y: { name: 48, top: 70, focUp: 24, bottom: 84 },
    gx: { max: 86, k: 0.22 },
    title: { size: 24, sw: 4, depth: 3, fit: 300, dy: 17 },
    big: { size: 34, sw: 4, depth: 3, dy: 64 },
    pileName: { dy: 16 },
    toast: { w: 300, h: 44 },
    retry: { w: 200, y: 62 },
    /** the way on: one button, or two side by side (duoW each, their centres duoDx off the middle) */
    exit: { w: 220, y: 55, duoW: 168, duoDx: 88 },
    tip: { w: 320, h: 52, icon: 28, iconX: 36, textX: 62, titleY: -9, bodyY: 10, titleSize: 13, sw: 3, depth: 2, fit: 220, wrap: 220, y: 148 },
    chip: { w: 112, h: 44, icon: 54, iconX: -24, num: 17, numX: 28, y: 34 },
    flyKey: { xl: 124, small: 70, dy: 32 },
  },
} as const;

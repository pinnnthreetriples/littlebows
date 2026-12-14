// The owner's wheel editor (a DOM screen opened from the profile's gear): timings of the number fields, the motion of the rows
// and every number inside its CSS. The colours, spaces, radii and type are the design system's variables (design/css.ts).
export const editorLook = {
  field: {
    /** a held stepper: first repeat after holdMs, then every repeatMs; the value is committed restMs after the last step */
    holdMs: 380,
    repeatMs: 80,
    restMs: 450,
  },
  /** a row that is saving stays busy at least this long, so a quick answer is still seen */
  busyMinMs: 300,
  /** the head drawn by the canvas under the screen: the ribbon's box (as uiLook.ribbon's) at the old page's scale */
  head: { box: { w: 362, h: 140 }, scale: 0.74 },
  /** the demo server answers after this long */
  demoMs: 200,
  motion: {
    /** a row that appears rises from rowEnterY (px) at rowEnterScale; a removed one fades to goneScale */
    rowEnterY: 24,
    rowEnterScale: 0.94,
    goneScale: 0.95,
    /** a new pack chip pops from this scale */
    chipFrom: 0.4,
  },
  css: {
    /** a title only for screen readers is clipped to nothing */
    hideClip: "50%",
    /** the tab content slides in from this offset (px) */
    enterY: 14,
    fieldFillAlpha: 0.55,
    fieldRingAlpha: 0.6,
    fieldRing: 2,
    segFillAlpha: 0.55,
    segOnMid: 55,
    pctMin: 56,
    /** the picture of a prize's kind at the head of its row (px) */
    picSize: 40,
    gripAlpha: 0.5,
    cardPad: "var(--sp-3)",
    dockFillTop: 0.97,
    dockFillBottom: 1,
    lockSize: 96,
    lockStroke: 1.6,
    plateGap: "var(--sp-6)",
    flowMin: 140,
    hintAlpha: 0.9,
    offOpacity: 0.45,
    busyOpacity: 0.6,
    stepIcon: 22,
    stepStroke: 3,
    numW: "var(--sp-6)",
    counterGap: "var(--sp-1)",
    reducedMs: 1,
  },
} as const;

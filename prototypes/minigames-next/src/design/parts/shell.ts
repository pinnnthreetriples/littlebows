// The shell around the scenes: scene transition, viewport fallback, telemetry panel, DOM styles, toast, sheets
// (design system; every value of its look lives here).
export const shellLook = {
  nav: {
    /** the entering scene starts this much larger and settles to sceneRestScale */
    sceneInScale: 1.03,
    sceneRestScale: 1,
    /** the entering scene starts at this share of the leave time */
    inAtK: 0.4,
  },
  viewport: {
    /** geometry used when nothing can be measured yet */
    fallback: { width: 390, height: 844 },
    /** a width that never matches a real one: forces the first apply() to notify */
    forceWidth: -1,
    /** smaller than this = not measurable; the stable height counts only within stableDrift of the real one */
    minSize: 200, stableDrift: 200,
    /** the keyboard is up when the visual viewport is below this share of the height */
    keyboardRatio: 0.75,
  },
  layout: {
    /** landscape: shorter than this; its control column takes this share of the width */
    landscapeMaxH: 500, landscapeColShare: 0.45,
    /** top bar and bottom zone heights: small (compact / landscape) and regular */
    barH: { small: 56, regular: 64 },
    bottomH: { small: 72, regular: 96 },
  },
  down: { retryMs: 5000 },
  /** the head of a DOM page, drawn by the canvas under it: the ribbon's box (as uiLook.ribbon's) and its scale */
  pageHead: { box: { w: 362, h: 140 }, scale: 0.74 },
  sheet: {
    /** the close ends by itself if no transitionend arrives */
    closeFallbackMs: 400,
    /** a drag down closes the sheet when faster than flingSpeed and longer than flingMin (px) */
    flingSpeed: 0.6, flingMin: 24,
  },
  telemetry: {
    panelEveryMs: 500,
  },
  sheets: {
    tickMs: 1000,
  },
  styles: {
    iconStroke: 3,
    starStroke: 1.5,
    /** transition length under prefers-reduced-motion (ms) */
    reducedMs: 1,
  },
  /** numbers inside the DOM styles (stops in %, alphas, scales, sizes) */
  css: {
    /** a title only for screen readers is clipped to nothing */
    hideClip: "50%",
    glowW: 120,
    glowX: 50,
    glowEnd: 70,
    screenPadBottom: "var(--sp-8)",
    cardFillTop: 0.55,
    cardFillBottom: 0.75,
    cardRingAlpha: 0.35,
    cardDropAlpha: 0.45,
    btnPadX: "var(--sp-5)",
    btnGreenMid: 45,
    btnGlossAlpha: 0.55,
    btnShadeAlpha: 0.35,
    pressScale: 0.96,
    violetMid: 50,
    violetGlossAlpha: 0.4,
    goldMid: 55,
    busyOpacity: 0.6,
    iconRound: 50,
    avatarRound: 50,
    bumpFrom: 1.18,
    rowFillTop: 0.7,
    rowRingAlpha: 0.55,
    stepRound: 50,
    dimAlpha: 0.74,
    sheetFromStop: 40,
    sheetMidStop: 40,
    sheetShadowAlpha: 0.6,
    sheetHide: 105,
    violetSheetFromStop: 40,
    violetSheetMidStop: 45,
    headPadStart: "var(--sp-5)",
    grabAlpha: 0.35,
    bodyPadX: "var(--sp-5)",
    bodyPadBottom: "var(--sp-5)",
    packFillTop: 0.55,
    packFillBottom: 0.8,
    priceAlpha: 0.8,
    priceWeight: 800,
    packOnMid: 45,
    packOnGlowAlpha: 0.85,
    packOnPriceAlpha: 0.85,
    payFillAlpha: 0.55,
    payRingAlpha: 0.4,
    errAlpha: 0.7,
    barTrackAlpha: 0.7,
  },
  toast: {
    /** it rises from this offset (px) and leaves toward the leave offset */
    enterY: 12,
    leaveY: 8,
    /** seconds on the screen, from its start until it is gone (owner 2026-12-15: 2.5 s) */
    life: 2.5,
    /** its place: this far over the bottom's safe area; next to a box it avoids, this gap; above one only when it keeps
     *  this far from the top */
    bottom: 96, gap: 12, minTop: 56,
    /** "top": this far under the top's safe area (over a sheet rising from the bottom) */
    top: 96,
  },
} as const;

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
    /** Telegram's platforms that open the game as a sheet over the chat: only there its stable height is taken */
    sheets: ["android", "android_x", "ios"] as readonly string[],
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
    /** the developer's panel (?debug): its corner inset, letters (size, line), padding, corners, background alpha */
    panel: { inset: 4, font: 11, line: 1.35, padY: 6, padX: 8, radius: 6, bgAlpha: 0.72 },
  },
  styles: {
    iconStroke: 3,
    starStroke: 1.5,
    /** transition length under prefers-reduced-motion (ms) */
    reducedMs: 1,
  },
  /** numbers inside the DOM styles (ui/dom/styles.ts: stops in %, alphas, scales; sizes in px) */
  css: {
    /** a title only for screen readers is clipped to nothing in a box this small */
    hideClip: "50%", hideBox: 1,
    glowW: 120,
    glowH: 60,
    glowX: 50,
    glowEnd: 70,
    screenPadBottom: "var(--sp-8)",
    /** the inner rim of a card, a button, an icon, the sheet and the bar; a soft rim's alpha; a drop shadow's darkness */
    ring: 2, ringAlpha: 0.5, shadowAlpha: 0.5,
    /** the gold titles' hard shadow under them: a page's title, the big lock word */
    titleDrop: 2, tagDrop: 3,
    cardFillTop: 0.55,
    cardFillBottom: 0.75,
    /** the card's second, dark rim inside the gold one; its drop shadow [dy, blur] */
    cardRing2: 4, cardDrop: [5, 10],
    cardRingAlpha: 0.35,
    cardDropAlpha: 0.45,
    btnPadX: "var(--sp-5)",
    btnGreenMid: 45,
    /** the button's light on top and shade at the bottom [dy, blur]; its drop shadow and an icon's [dy, blur] */
    btnGloss: [3, 4], btnShade: [3, 5], btnDrop: [4, 8], iconDrop: [3, 6],
    btnGlossAlpha: 0.55,
    btnShadeAlpha: 0.35,
    pressScale: 0.96,
    violetMid: 50,
    violetGlossAlpha: 0.4,
    goldMid: 55,
    busyOpacity: 0.6,
    iconRound: 50,
    /** the picture in a round icon button */
    iconSvg: 24,
    /** the keyboard focus ring: width and gap */
    focus: 3,
    /** the star after a number: its size and how far it sits under the line (em) */
    star: { size: 1.1, drop: 0.15 },
    dimAlpha: 0.74,
    /** the DOM sheet: its widest, its tallest (share of the screen, %), the gold line on its top edge, its shadow [dy, blur] */
    sheet: { maxW: 480, maxH: 92, top: 3, drop: [8, 24] },
    sheetFromStop: 40,
    sheetMidStop: 40,
    sheetShadowAlpha: 0.6,
    sheetHide: 105,
    violetSheetFromStop: 40,
    violetSheetMidStop: 45,
    headPadStart: "var(--sp-5)",
    /** the grab handle on the sheet's head */
    grab: { w: 40, h: 4 },
    grabAlpha: 0.35,
    bodyPadX: "var(--sp-5)",
    bodyPadBottom: "var(--sp-5)",
    errAlpha: 0.7,
    /** the editor's bar (a share filled) */
    barH: 16,
    barTrackAlpha: 0.7,
  },
  /** the "down" screen (ui/dom/down.ts): its gap and padding, the glow behind it (centre and end, %), the text's widest and
   *  alpha, the small code under it (size, line, alpha) */
  downPage: { gap: 16, pad: 24, glowAt: [50, 35], glowEnd: 70, textW: 300, textAlpha: 0.85, code: { size: 12, line: 1.3, alpha: 0.6 } },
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
    /** the room it leaves at the screen's sides, its gold rim, its shadow [dy, blur] and darkness */
    side: 48, rim: 1.5, drop: [6, 14], dropAlpha: 0.55,
  },
} as const;

// The shell around the scenes: scene transition, viewport fallback, telemetry panel, DOM styles, toast, sheets
// (design system; every value of its look lives here).
export const shellLook = {
  nav: {
    /** the entering scene starts this much larger and settles to sceneRestScale */
    sceneInScale: 1.03,
    sceneRestScale: 1,
  },
  viewport: {
    /** geometry used when nothing can be measured yet */
    fallback: { width: 390, height: 844 },
    /** a width that never matches a real one: forces the first apply() to notify */
    forceWidth: -1,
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
  toast: {
    /** it rises from this offset (px) and leaves toward the leave offset */
    enterY: 12,
    leaveY: 8,
  },
} as const;

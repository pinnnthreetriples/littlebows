// Shared Pixi pieces: backdrop, frames (sheen), text kit, ribbon (design system; every value of their look lives here).
export const uiLook = {
  backdrop: {
    /** the slow fan of rays */
    raysAlpha: 0.55,
  },
  sheen: {
    /** seconds between sweeps */
    period: 5,
    /** seconds before the first sweep */
    delay: 1,
    alpha: 0.75,
    skewX: -0.31,
  },
  kit: {
    /** the text shadow sits this far below the text (px) */
    shadowDy: 1,
  },
  ribbon: {
    /** the star's sway: amplitude (rad), speed */
    starSway: 0.16,
    starSwaySpeed: 1.6,
    /** the star turns this much (rad) while it grows in */
    starSpinIn: 3,
    /** the glint on a star: size (px) at full pulse */
    glintSize: 46,
    /** the glow behind a star */
    glowAlpha: 0.7,
  },
} as const;

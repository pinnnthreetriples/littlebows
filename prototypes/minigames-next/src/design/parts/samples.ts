// The previews' page (a DOM page under the canvas's head): the numbers inside its CSS. The colours, spaces, radii and type are the
// design system's variables (design/css.ts).
export const samplesLook = {
  /** a tile: the cover's shape, the play mark (px) and its halo, the shade the name stands on, the pressed size */
  tile: { aspect: "16 / 9", mark: 56, icon: 28, haloPx: 6, haloAlpha: 0.2, shadeFrom: 45, shadeAlpha: 0.9, pressScale: 0.98, ring: 2, offOpacity: 0.5 },
  /** the video in the sheet never pushes the button off the screen */
  video: { maxBlock: "52dvh" },
  tagAlpha: 0.8,
} as const;

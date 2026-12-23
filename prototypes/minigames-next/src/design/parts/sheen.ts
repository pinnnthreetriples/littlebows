// THE RUNNING LIGHT (ui/pixi/sheen.ts), one for the whole game (owner 2026-12-23: «сделать у всех единообразную, аккуратно
// сделанную, за края не вылазящую»): a soft slanted band that crosses a thing whole, its plate, frame and words together.
// Sizes in the thing's own px, times in seconds.

export const sheenLook = {
  color: "gold1",
  /** the light's strength in the middle of the band */
  alpha: 0.4,
  /** the band's lean: px to the right for every px up */
  slant: 0.36,
  /** half of the band's width, a share of the thing's height */
  half: 0.5,
  /** px a second, the same on a small chip and on a wide plate */
  speed: 320,
  /** a thing is crossed once in this many seconds */
  period: 5,
  /** the light dies away over the last px before the shape's edge */
  soft: 1,
  /** of a picture's own shape: what is less opaque than this (its soft shadow) takes no light */
  solid: 0.6,
  /** on a word with no plate only the gold takes the light, not its dark outline and side: by the green in a colour, none
   *  under the first, all from the second */
  gold: [0.3, 0.7],
  /** the home's lights go one after another, as one light passing down the screen: the wallet, the ticker, the ticket, the discount */
  row: [0, 0.32], home: { ticker: 0.9, ticket: 2.1, offer: 2.9 },
  /** the word of a won prize and the new price: this long after they landed; the «tap here» hint: after it came up */
  word: 0.6, hint: 0.3,
  /** the ends of the big button's gold frame are a little longer than a half circle: their radii, shares of the frame's height */
  lampEnd: { x: 0.6, y: 0.5 },
  /** the «choice» buttons' frame, shares of its height: its corners, and how far its sides stand inside the box (the stars on them
   *  stick out) */
  choice: { end: 0.27, side: 0.035 },
} as const;

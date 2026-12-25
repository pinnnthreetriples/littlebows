// «Поверни экран вертикально»: what a phone or a tablet lying on its side shows instead of the game (owner 2026-12-25: nobody is to play
// sideways). One picture, a phone that turns upright with the wheel on it, and one line. Its CSS and markup: design/turn-css.ts.
export const turnLook = {
  /** over everything the page has, the loading screen too (design/boot-css.ts) */
  z: 110,
  /** px between the phone and the line, and from the window's edges */
  gap: 24, pad: 24,
  /** the light behind them: its middle and its end (%) */
  glow: { at: [50, 42], end: 75 },
  /** the phone: its size, round corners and gold rim (px); the box it turns in is a square of its height */
  phone: { w: 66, h: 116, round: 16, rim: 5 },
  /** the wheel on it: its size, its gold rim, the ruby in its middle (px), how many sectors */
  wheel: { size: 44, rim: 3, hub: 12, sectors: 8 },
  /** one turn and the wait after it, s; where in it (%) the phone starts to rise, stands, and lies down again; how far it lies, degrees */
  turn: { s: 3.2, rise: 14, stands: 40, back: 88, lies: -90 },
  /** the line: its size, the widest it goes (px), its face before the game's own has come */
  words: { size: 22, line: 1.25, w: 340, faces: "Unbounded,system-ui,sans-serif" },
} as const;

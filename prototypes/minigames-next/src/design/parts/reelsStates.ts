// The boards of «Барабаны» (games/reels/states/board.ts): what the machine says when a prize waits, its pictures are on their way, the prizes are
// over. The app's own gold-framed panel and green button, in the main screen's px (`reelsLook.sale.px` units each).

export const statesLook = {
  board: {
    w: 312, border: 20, padX: 24,
    /** from the top edge: the middle of the title and of the line under it; the panel's height with a button and without one */
    title: 38, line: 66, tall: 146, low: 96,
    /** the middle of the button, from the bottom edge; how wide one is, one of two; how far each of two stands from the middle */
    btn: { up: 42, w: 168, half: 128, side: 68 },
    /** the second of the board's clock the light first runs over its button (the line that won is out by then: both at once were nine draw
     *  calls), and how much later over the second one */
    light: { at: 2.6, next: 1.2 },
    /** shares of the field: where its middle stands when what is won lies in the lower half, in the upper one, or nowhere */
    at: { up: 0.27, down: 0.73, mid: 0.5 },
  },
  /** how it moves: reelsBoard.ts. A board that has just come hears no finger that was drumming on the reels, s */
  deafS: 0.45,
  /** how long the words on the withdrawal's days stand by themselves, s */
  windowS: 9,
  /** a spin that takes longer than this is told of, s */
  slowS: 10,
  /** the pictures of the rare shows did not come so many times while a prize waits for them, and the page itself answers: a new build has taken them
   *  away: the page starts over, not oftener than this, ms */
  lost: { times: 4, gapMs: 600_000 },
  /** how long the film and the chests wait for the video's own pieces, s: then the reels' own pictures play */
  piecesS: 1.5,
  /** the reels under a board */
  dusk: 0.6,
  /** the list of the prizes in «КАК ИГРАТЬ»: a row's height, its picture, from it to the words; `head`: under the ribbon's tail */
  prizes: { row: 40, icon: 34, gap: 12, foot: 14, head: 14 },
  /** the pictures of the rules' lines: three alike, their size and step; how they bob, px, s */
  rules: { alike: { size: 30, step: 18, bob: 2.5, period: 2.2, lag: 0.18 }, gear: { size: 50, turnS: 9 }, video: { size: 48, bob: 3, period: 2.6 } },
  /** how that window moves (screens/sheets/reelsRulesMoves.ts), s and px: the first line sets off `at`, each next one `step` later (as every sheet's
   *  lines do); `frameS`: no frame counts for more; `fall`: it pulls up a little before it drops, in the time of every sheet */
  moves: {
    at: 0.2, step: 0.08, frameS: 0.05, fall: "back.in(0.7)",
    /** a word is a plate that flaps over: the first one so long after the picture, the next ones each `lag` later */
    flap: { s: 0.2, over: 2.2, after: 0.05, lag: 0.014 },
    /** a picture on its drum: from so far above; it strikes at `lands` of its way and is flattened for a moment */
    roll: { s: 0.24, over: 1.9, lag: 0.07, from: 20, lands: 0.45, squash: 0.16, squashS: 0.16 },
    wind: { s: 0.42, over: 2, turn: 3.6 },
    rise: { s: 0.34, over: 2.6, wide: 2, foot: 22 },
    /** all is said: the button hops */
    hop: { at: 0.72, s: 0.22, up: 6 },
    /** the page turns: the panel goes `over` its height as it stops, the ribbon flips to its other word */
    turn: { s: 0.24, over: 9, overS: 0.2, lands: 0.55, flipS: 0.3, flipOver: 2.2, endS: 0.8 },
    /** the prizes, one under another; the words after their picture */
    rows: { at: 0.04, step: 0.03, words: 0.05 },
  },
} as const;

// The boards of «Барабаны» (games/reels/states/board.ts): what the machine says when a prize waits, its pictures are on their way, the prizes are
// over. The app's own gold-framed panel and green button, in the main screen's px (`reelsLook.sale.px` units each).
import { time } from "../tokens";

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
    in: { k: 0.72, s: time.long2, fadeS: time.short4 },
    out: { k: 0.9, s: time.short4 },
  },
  /** a board that has just come hears no finger that was drumming on the reels, s */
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
} as const;

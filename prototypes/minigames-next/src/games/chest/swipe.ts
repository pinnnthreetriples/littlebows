// The swipe deck's one rule, apart from the drawing (so the checks can run it without a screen).
import { deckLook } from "../../design/parts/deck";

/** «s» = sold (left), «g» = kept (right): the meaning of a direction is the same in right-to-left languages */
export type SwipeKind = "s" | "g";
const M = deckLook.motion;

/** The choice a released drag makes: past the threshold, or a flick (fast over its last moments, the same way as the
 *  drag), «s» (left, sell) or «g» (right, keep); null = the card springs back. `hist`: the finger's last (time ms, x);
 *  `went`: the finger's own way: a card caught while the hint's hand held it aside stands elsewhere, and a flick is the
 *  finger's (a quick 60 px to the right from a card 38 px to the left was not taken). */
export function release(dx: number, hist: readonly { t: number; x: number }[], went = dx): SwipeKind | null {
  const D = M.drag, a = hist[0], b = hist[hist.length - 1], vx = a && b && b.t > a.t ? ((b.x - a.x) / (b.t - a.t)) * 1000 : 0;
  const flick = Math.abs(vx) > D.flick && Math.abs(went) > D.flickMin && Math.sign(vx) === Math.sign(went);
  const way = Math.abs(dx) > D.threshold ? dx : flick ? went : 0;
  return way ? (way < 0 ? "s" : "g") : null;
}


// The swipe deck's one rule, apart from the drawing (so the checks can run it without a screen).
import { deckLook } from "../../design/parts/deck";

/** «s» = sold (left), «g» = kept (right): the meaning of a direction is the same in right-to-left languages */
export type SwipeKind = "s" | "g";
const M = deckLook.motion;

/** The choice a released drag makes: past the threshold, or a flick (fast over its last moments, the same way as the
 *  drag), «s» (left, sell) or «g» (right, keep); null = the card springs back. `hist`: the finger's last (time ms, x). */
export function release(dx: number, hist: readonly { t: number; x: number }[]): SwipeKind | null {
  const D = M.drag, a = hist[0], b = hist[hist.length - 1], vx = a && b && b.t > a.t ? ((b.x - a.x) / (b.t - a.t)) * 1000 : 0;
  const flick = Math.abs(vx) > D.flick && Math.abs(dx) > D.flickMin && Math.sign(vx) === Math.sign(dx);
  return Math.abs(dx) > D.threshold || flick ? (dx < 0 ? "s" : "g") : null;
}


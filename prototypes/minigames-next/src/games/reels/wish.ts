// What a press on the emerald asks for when it comes before the player has seen what the reels stand on: only that it be shown at once, or the next spin too.
import { reelsLook } from "../../design/parts/reels";
import { tallyLook } from "../../design/parts/reelsTally";
import type { ReelsPlay } from "../../services/reels";

/** The next spin too: after nothing, and after a sum that is shown whole at once (a small one, in the quick mode any but the greatest, and won attempts). Never before a prize or the gears: they are the player's to see. */
export function onward(show: Pick<ReelsPlay, "lines" | "stars" | "catch" | "tries">, quick: boolean): boolean {
  if (!show.lines.length) return !show.catch;
  if (show.tries) return quick && !show.catch;
  return show.stars > 0 && show.stars < (quick ? reelsLook.flow.big : tallyLook.from);
}

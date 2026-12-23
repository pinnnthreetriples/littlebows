// An open page takes a new build of the game by itself (owner 2026-12-23: no message, no button): opened before a deploy, it worked on
// against the new server until the player closed it. Every answer of the server names the build it serves (webapp/next_game.py), so
// nothing is asked for this; the home looks here after its own reads (every 45 s, and when the page is back from the background).
// The page starts over only where nobody loses anything or is in the middle of something; else a later look finds the moment.
import { isSleeping, quietFor, touching } from "../core/loop";
import { servedBuild, writesOnWay } from "../services/api";
import { inPractice, unsettled } from "../services/game";
import { ownBuild, reloadFor } from "../services/reload";
import { downShown } from "../ui/dom/down";

/** the page's first minute is the player's */
const OPENED_MS = 60_000;
/** nobody has touched the screen for this long … */
const STILL_MS = 30_000;
/** … or not since the page came back, while that was less than this ago */
const BACK_MS = 5_000;

/** The home rests with nothing over it: a new build may come now. `cameBack`: when the page last came back from the background (the page's clock). */
export function takeBuild(cameBack: number): void {
  const own = ownBuild(), served = servedBuild(), now = performance.now(), back = now - cameBack;
  if (!own || !served || served === own || now < OPENED_MS) return;
  if (document.hidden || isSleeping() || touching() || !quietFor(back < BACK_MS ? back : STILL_MS)) return;
  // the owner's practice and its made-up player live on this page alone
  if (downShown() || inPractice() || unsettled() || writesOnWay()) return;
  reloadFor(served);
}

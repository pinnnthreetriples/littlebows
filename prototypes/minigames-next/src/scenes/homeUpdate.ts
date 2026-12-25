// An open page starts over by itself for two things: the wheel the owner edited since it was built (services/game.ts `wheelChanged`), and
// a new build of the game (owner 2026-12-23: no message, no button): opened before a deploy, it worked on
// against the new server until the player closed it. Every answer of the server names the build it serves (webapp/next_game.py), so
// nothing is asked for this; the home looks here after its own reads (every 45 s, and when the page is back from the background).
// The page starts over only where nobody loses anything or is in the middle of something; else a later look finds the moment.
import { isSleeping, quietFor, touching } from "../core/loop";
import { servedBuild, writesOnWay } from "../services/api";
import { inPractice, unsettled, wheelChanged } from "../services/game";
import { ownBuild, reloadFor, reloadOnce } from "../services/reload";
import { downShown } from "../ui/dom/down";

/** the page's first minute is the player's */
const OPENED_MS = 60_000;
/** nobody has touched the screen for this long … */
const STILL_MS = 30_000;
/** … or not since the page came back, while that was less than this ago */
const BACK_MS = 5_000;

/** The home rests with nothing over it: the page may start over now, if there is what for. `cameBack`: when the page last came back from
 *  the background (the page's clock). */
export function startOver(cameBack: number): void {
  if (document.hidden || isSleeping() || touching() || downShown() || unsettled() || writesOnWay()) return;
  // the edited wheel does not wait for half a minute without a touch (the old one would be spun meanwhile), nor for the end of the
  // owner's practice: that goes on after the start (its switch is kept on the device), and he wants the wheel he has just edited in it
  if (wheelChanged()) reloadOnce();
  else takeBuild(cameBack);
}

function takeBuild(cameBack: number): void {
  const own = ownBuild(), served = servedBuild(), now = performance.now(), back = now - cameBack;
  // a new build is no reason to take the made-up player of the owner's practice away: he lives on this page alone
  if (!own || !served || served === own || now < OPENED_MS || inPractice()) return;
  if (quietFor(back < BACK_MS ? back : STILL_MS)) reloadFor(served);
}

// The first-visit tutorial: whether it opens for this visit. Nothing here goes to our server.
import { cloudGet, cloudSet } from "../core/telegram";
import { DEMO, dev } from "./api";
import { isNewcomer } from "./game";
import { introFlag } from "./introFlag";

const page = introFlag({
  local: typeof localStorage === "undefined" ? null : { get: (k) => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v) },
  cloud: { get: cloudGet, set: cloudSet },
});

export const markIntroDone = (): void => page.mark();

/** The tutorial opens for this visit: the demo asks for it (`&intro=1` always, `&intro=auto` as the bot would, `&intro=0`
 * never; without the flag the demo shows nothing), the bot's build for a player who never played and never saw it.
 * The owner's check button opens the bot's build with `?intro=1`: the tutorial then shows whatever the history, still once
 * per device. */
export async function introWanted(): Promise<boolean> {
  const d = dev("intro");
  if (d === "1") return true;
  if (DEMO && d !== "auto") return false;
  const owner = !DEMO && new URLSearchParams(location.search).get("intro") === "1";
  if (!owner && !isNewcomer(d === "auto")) return false;
  return !(await page.done());
}

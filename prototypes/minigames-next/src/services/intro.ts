// The first-visit tutorial: whether it opens for this visit. Nothing here goes to our server.
import { cloudGet, cloudSet } from "../core/telegram";
import { DEMO, dev } from "./api";
import { isNewcomer } from "./game";
import { introFlag } from "./introFlag";

const backing = {
  local: typeof localStorage === "undefined" ? null : { get: (k: string) => localStorage.getItem(k), set: (k: string, v: string) => localStorage.setItem(k, v) },
  cloud: { get: cloudGet, set: cloudSet },
};
const page = introFlag(backing);
const sapper = introFlag(backing, undefined, { local: "lbSapperIntro.done", cloud: "lbSapperIntro" });

const room = introFlag(backing, undefined, { local: "lbRoomIntro.done", cloud: "lbRoomIntro" });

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

/** «Сапёр»'s «КАК ИГРАТЬ» opens on every entry (owner 2026-12-21); the demo only with `&sapRules=1`, or before its lesson
 *  (`&sapIntro=1`), so its other checks find the field free */
export function sapperRulesWanted(): boolean {
  return !DEMO || dev("sapRules") === "1" || dev("sapIntro") === "1";
}

/** «Сапёр»'s first-game lesson is over (shown to the end, or the first game was played without it) */
export const markSapperIntroDone = (): void => sapper.mark();
/** «Сапёр»'s first-game lesson opens for this visit: once for every player (device and Telegram account); the demo only with
 *  `&sapIntro=1` (and `&sapIntro=auto` as the bot would). */
export async function sapperIntroWanted(): Promise<boolean> {
  const d = dev("sapIntro");
  if (d === "1") return true;
  if (DEMO && d !== "auto") return false;
  return !(await sapper.done());
}

/** the secret room's «?» has opened by itself */
export const markRoomIntroDone = (): void => room.mark();
/** The secret room's «?» opens by itself on the player's first entry (owner 2026-12-22): once for every player (device and Telegram
 *  account); the demo only with `&roomIntro=1` (and `&roomIntro=auto` as the bot would). */
export async function roomIntroWanted(): Promise<boolean> {
  const d = dev("roomIntro");
  if (d === "1") return true;
  if (DEMO && d !== "auto") return false;
  return !(await room.done());
}

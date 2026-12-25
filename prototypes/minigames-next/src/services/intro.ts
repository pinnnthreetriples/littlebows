// The first-visit tutorial: whether it opens for this visit. Nothing here goes to our server.
import { cloudGet, cloudSet } from "../core/telegram";
import { DEMO, dev } from "./api";
import { asNewcomer, isNewcomer, pretending } from "./game";
import { introFlag } from "./introFlag";

const backing = {
  local: typeof localStorage === "undefined" ? null : { get: (k: string) => localStorage.getItem(k), set: (k: string, v: string) => localStorage.setItem(k, v) },
  cloud: { get: cloudGet, set: cloudSet },
};
const page = introFlag(backing);
const sapper = introFlag(backing, undefined, { local: "lbSapperIntro.done", cloud: "lbSapperIntro" });

const room = introFlag(backing, undefined, { local: "lbRoomIntro.done", cloud: "lbRoomIntro" });

/** The owner looks as a made-up player (services/game.ts): a newcomer sees every lesson each time, any other one none, and
 *  nothing is remembered. */
const mark = (flag: { mark(): void }): void => void (!pretending() && flag.mark());

export const markIntroDone = (): void => mark(page);

/** The tutorial opens for this visit: the demo asks for it (`&intro=1` always, `&intro=auto` as the bot would, `&intro=0`
 * never; without the flag the demo shows nothing), the bot's build for a player who never played and never saw it.
 * The owner's check button opens the bot's build with `?intro=1`: the tutorial then shows whatever the history, still once
 * per device. */
export async function introWanted(): Promise<boolean> {
  if (pretending()) return asNewcomer();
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
  return !DEMO || pretending() || dev("sapRules") === "1" || dev("sapIntro") === "1";
}

/** «Сапёр»'s first-game lesson is over (shown to the end, or the first game was played without it) */
export const markSapperIntroDone = (): void => mark(sapper);
/** «Сапёр»'s first-game lesson opens for this visit: once for every player (device and Telegram account); the demo only with
 *  `&sapIntro=1` (and `&sapIntro=auto` as the bot would). */
export async function sapperIntroWanted(): Promise<boolean> {
  if (pretending()) return asNewcomer();
  const d = dev("sapIntro");
  if (d === "1") return true;
  if (DEMO && d !== "auto") return false;
  return !(await sapper.done());
}

const reels = introFlag(backing, undefined, { local: "lbReelsIntro.done", cloud: "lbReelsIntro" });
/** «КАК ИГРАТЬ» of «Барабаны» has opened by itself */
export const markReelsIntroDone = (): void => mark(reels);
/** It opens by itself on the player's first entry: once for every player (device and Telegram account); the demo only with `&reelsIntro=1` (and
 *  `&reelsIntro=auto` as the bot would). */
export async function reelsIntroWanted(): Promise<boolean> {
  if (pretending()) return asNewcomer();
  const d = dev("reelsIntro");
  if (d === "1") return true;
  if (DEMO && d !== "auto") return false;
  return !(await reels.done());
}

/** the secret room's «?» has opened by itself */
export const markRoomIntroDone = (): void => mark(room);
/** The secret room's «?» opens by itself on the player's first entry (owner 2026-12-22): once for every player (device and Telegram
 *  account); the demo only with `&roomIntro=1` (and `&roomIntro=auto` as the bot would). */
export async function roomIntroWanted(): Promise<boolean> {
  if (pretending()) return asNewcomer();
  const d = dev("roomIntro");
  if (d === "1") return true;
  if (DEMO && d !== "auto") return false;
  return !(await room.done());
}

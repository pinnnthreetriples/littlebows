// «Сапёр» and the server: whether the game is open to this player, and one play of it. The server decides the prize and what
// the hats show, in order (services/games/sapper.py); the wallet, the tries and a lost answer are the wheel's
// (services/game.ts `askPlay`).
import { prizeOf, type Prize } from "../design/catalog";
import { DEMO, dev } from "./api";
import { askPlay, gameOf, getSectors, getWallet, type SpinResult } from "./game";
import { ordered } from "./sapperOrder";

/** What the hats show, in order (a bomb is the last of them), and the play itself for the win window. */
export interface SapperPlay { reveal: Prize[]; bomb: boolean; result: SpinResult }

/** The owner's switch, as the server says it: a closed game is not in the state. Demo: with ?sapper. */
export const sapperOpen = (): boolean => (DEMO ? dev("sapper") !== null : !!gameOf("mines")?.tiers.length);

/** One play: a try or stars are spent. Throws ApiError as the wheel's spin. */
export async function sapperPlay(): Promise<SapperPlay> {
  const g = gameOf("mines"), tier = g?.tiers[0];
  const { play, prize, paid } = await askPlay(g?.id ?? 0, tier?.id ?? 0);
  if (!play || !prize) return demoPlay(paid);
  const shown = (i: number): Prize | undefined => {
    const s = tier?.sectors.find((x) => x.index === i);
    return s && prizeOf(s);
  };
  const result: SpinResult = { index: play.sector ?? 0, prize, play, paid, wallet: getWallet() };
  return { ...ordered((play.params?.reveal ?? []).map(shown), prize), result };
}

let next: "win" | "bomb" | null = null;
/** The owner's list of screens: how the next play ends (null: by chance). */
export const sapperEnds = (how: "win" | "bomb" | null): void => void (next = how);

/** The demo's plays: ?sapper=win, ?sapper=bomb, ?sapper=quick (three in a row), ?sapper=0.1.0.2.0 (the wheel's sectors by
 *  number; an empty one is the bomb), else by chance. */
function demoPlay(paid: boolean): SapperPlay {
  const ss = getSectors().map((s) => s.prize), full = ss.filter((p) => p.kind !== "empty"), none = ss.find((p) => p.kind === "empty") ?? prizeOf({});
  const how = next || dev("sapper") || (Math.random() < 0.5 ? "win" : "bomb"), [a, b, c] = full;
  const reveal = /^\d/.test(how) ? how.split(".").map((i) => ss[Number(i)] ?? none) : how === "quick" ? [a, a, a] : how === "bomb" ? [b, a, b, none] : [a, b, a, c, a];
  const prize = reveal[reveal.length - 1];
  return { ...ordered(reveal, prize), result: { index: 0, prize, play: null, paid, wallet: getWallet() } };
}

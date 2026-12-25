// «Сапёр» and the server: one play of it (whether the game is open: game.ts `sapperOpen`). The server decides the prize and what
// the hats show, in order (services/games/sapper.py); the wallet, the tries and a lost answer are the wheel's
// (services/game.ts `askPlay`).
import { prizeOf, type Prize } from "../design/catalog";
import { dev, type Play } from "./api";
import { gameStarted } from "./events";
import { askPlay, dropRound, gameOf, getSectors, getWallet, owedOfSapper, playLost, prizeOfPlay, putRound, roundHere, type SapperPlay, type SpinResult, type TableRound } from "./game";
import { ordered } from "./sapperOrder";

export type { SapperPlay, TableRound };

/** The last play's answer was lost: the next hat asks for the same one, and nothing is paid for it. */
export const sapperLost = (): boolean => playLost(gameOf("mines")?.id ?? 0);
/** One play: a try or stars are spent. Throws ApiError as the wheel's spin. */
async function sapperPlay(): Promise<SapperPlay> {
  const g = gameOf("mines"), tier = g?.tiers[0];
  const { play, prize, paid } = await askPlay(g?.id ?? 0, tier?.id ?? 0);
  if (!play || !prize) return demoPlay(paid);
  return shownPlay(play, prize, paid, tier);
}
/** The server's play as the hats show it. */
function shownPlay(play: Play, prize: Prize, paid: boolean, tier = gameOf("mines")?.tiers[0]): SapperPlay {
  const shown = (i: number): Prize | undefined => {
    const s = tier?.sectors.find((x) => x.index === i);
    return s && prizeOf(s);
  };
  const result: SpinResult = { index: play.sector ?? 0, prize, play, paid, wallet: getWallet() };
  return { ...ordered((play.params?.reveal ?? []).map(shown), prize), result };
}

let asking: Promise<SapperPlay> | null = null;
/** The round on the table, else the one on its way, else a new play: a visit to the scene never pays twice. The answer
 *  is put on the table whoever is still there to see it. */
export function askRound(): Promise<SapperPlay> {
  const round = roundHere();
  if (round) return Promise.resolve(round.play);
  asking ??= sapperPlay().then((p) => {
    if (p.result.play) gameStarted("sapper", p.result.paid);
    putRound(p);
    return p;
  }).finally(() => (asking = null));
  return asking;
}
/** A round is on the table or on its way there: a hat of it takes a tap with nothing to pay. */
export const roundComing = (): boolean => asking !== null || roundHere() !== null;
/** What waits for the player: the round on the table, else how a round of a page that is gone ended. */
export function sapperWaits(): TableRound | null {
  const round = roundHere();
  if (round) return round;
  const play = owedOfSapper();
  return play && { play: shownPlay(play, prizeOfPlay(play), false), opened: [], over: true };
}
/** The window of the outcome is up. */
export const sapperSeen = (): void => dropRound();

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

// The wheels on the screen, the game's own and the room's: their sectors as they were built at the start, and whether the server's are
// still the same.
import { prizeOf, type Prize } from "../../design/catalog";
import { ApiError, type ServerState } from "../api";

export interface Sector { prize: Prize; ids: number[]; index?: number }

let sectors: Sector[] = [];
let roomSectors: Prize[] = [];
let gameId = 1;
let tierId = 1;
let wheelLook = "";
let wheelStale = false;
let closed = false;
/** What a closed wheel stands with, dimmed and never spun: a little of each kind of prize. */
const STAND_IN: readonly Prize[] = [{ videos: 1 }, { tries: 1 }, { discount: 10 }, { videos: 2 }, { tries: 2 }, { videos: 3 }].map(prizeOf);

export const getSectors = (): Sector[] => sectors;
export const getRoom = (): Prize[] => roomSectors;
/** the wheel's game and tier on the server */
export const wheelGame = (): number => gameId;
export const wheelTier = (): number => tierId;
/** Nothing can be won on the wheel now, but another game is open: the home stands with it closed. */
export const wheelClosed = (): boolean => closed;
/** The server's wheel is no longer the one on the screen (the owner edited it): the page starts over when idle. */
export const wheelChanged = (): boolean => wheelStale;
/** A sector of the wheel or of the room was edited since it was drawn. */
export const noteEditedWheel = (): void => void (wheelStale = true);

interface Wheel { gameId: number; tierId: number; sectors: Sector[]; closed: boolean }
/** The wheel of `s`: its game, tier and sectors. With nothing to win on it now (the server leaves out a tier with nothing drawable for
 *  this player, and the whole wheel when it is switched off) it is closed; when no other game is open either (`others`), there is nothing
 *  to start for: throws ApiError "empty". */
function wheelOf(s: ServerState, others: boolean): Wheel {
  const g = s.games.find((x) => x.kind === "wheel");
  const tier = g?.tiers[0];
  const ss = [...(tier?.sectors ?? [])].sort((a, b) => a.index - b.index);
  const out = ss.length >= 4 && ss.length <= 12
    ? ss.map((x) => ({ prize: prizeOf(x), ids: x.prize_ids, index: x.index }))
    : (tier?.prizes ?? []).map((x) => ({ prize: prizeOf(x), ids: [x.id] }));
  if (g && tier && out.length && out.length <= 12) return { gameId: g.id, tierId: tier.id, sectors: out, closed: false };
  if (!others) throw new ApiError("no wheel", "empty");
  return { gameId: 0, tierId: 0, sectors: STAND_IN.map((prize) => ({ prize, ids: [] })), closed: true };
}
/** What the wheel on the screen shows, sector by sector: a change means the wheel was edited since it was built. */
const lookOf = (w: Wheel): string => (w.closed ? "closed" : w.sectors.map((x) => `${x.prize.kind}:${x.prize.n}`).join("|"));
/** The wheels are built from the server's state, at the start. */
export function buildWheels(s: ServerState, others: boolean): void {
  const w = wheelOf(s, others);
  closed = w.closed;
  gameId = w.gameId;
  tierId = w.tierId;
  sectors = w.sectors;
  wheelLook = lookOf(w);
  wheelStale = false;
  roomSectors = s.room.prizes.map((p) => prizeOf({ stars: p.stars }));
}
/** The demo's own. */
export function setWheels(wheel: Sector[], room: Prize[]): void {
  sectors = wheel;
  roomSectors = room;
}
/** Whether a later state still has the wheels of the screen (a closed one that is back is another). */
export function compareWheels(s: ServerState, others: boolean): void {
  try {
    if (lookOf(wheelOf(s, others)) !== wheelLook) wheelStale = true;
    // the room's wheel too: its prizes are drawn once, at the start
    if (s.room.prizes.map((p) => p.stars).join("|") !== roomSectors.map((p) => p.n).join("|")) wheelStale = true;
  } catch {
    wheelStale = true;
  }
}

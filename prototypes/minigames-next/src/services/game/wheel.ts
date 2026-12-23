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

export const getSectors = (): Sector[] => sectors;
export const getRoom = (): Prize[] => roomSectors;
/** the wheel's game and tier on the server */
export const wheelGame = (): number => gameId;
export const wheelTier = (): number => tierId;
/** The server's wheel is no longer the one on the screen (the owner edited it): the page starts over when idle. */
export const wheelChanged = (): boolean => wheelStale;
/** A sector of the wheel or of the room was edited since it was drawn. */
export const noteEditedWheel = (): void => void (wheelStale = true);

/** The wheel of `s`: its game, tier and sectors. Throws ApiError "empty" when there is nothing to win now (the server
 * leaves out a tier with nothing drawable for this player, and the whole wheel when it is switched off). */
function wheelOf(s: ServerState): { gameId: number; tierId: number; sectors: Sector[] } {
  const g = s.games.find((x) => x.kind === "wheel");
  const tier = g?.tiers[0];
  if (!g || !tier) throw new ApiError("no wheel", "empty");
  const ss = [...tier.sectors].sort((a, b) => a.index - b.index);
  const out = ss.length >= 4 && ss.length <= 12
    ? ss.map((x) => ({ prize: prizeOf(x), ids: x.prize_ids, index: x.index }))
    : tier.prizes.map((x) => ({ prize: prizeOf(x), ids: [x.id] }));
  if (!out.length || out.length > 12) throw new ApiError("bad wheel", "empty");
  return { gameId: g.id, tierId: tier.id, sectors: out };
}
/** What the wheel on the screen shows, sector by sector: a change means the wheel was edited since it was built. */
const lookOf = (ss: Sector[]): string => ss.map((x) => `${x.prize.kind}:${x.prize.n}`).join("|");
/** The wheels are built from the server's state, at the start. */
export function buildWheels(s: ServerState): void {
  const w = wheelOf(s);
  gameId = w.gameId;
  tierId = w.tierId;
  sectors = w.sectors;
  wheelLook = lookOf(sectors);
  wheelStale = false;
  roomSectors = s.room.prizes.map((p) => prizeOf({ stars: p.stars }));
}
/** The demo's own. */
export function setWheels(wheel: Sector[], room: Prize[]): void {
  sectors = wheel;
  roomSectors = room;
}
/** Whether a later state still has the wheels of the screen. */
export function compareWheels(s: ServerState): void {
  try {
    if (lookOf(wheelOf(s).sectors) !== wheelLook) wheelStale = true;
    // the room's wheel too: its prizes are drawn once, at the start
    if (s.room.prizes.map((p) => p.stars).join("|") !== roomSectors.map((p) => p.n).join("|")) wheelStale = true;
  } catch {
    wheelStale = true;
  }
}

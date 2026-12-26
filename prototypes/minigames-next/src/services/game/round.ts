// The round of «Сапёр» on the table: it is paid and decided, and stays while the player is elsewhere on the page.
import type { Prize } from "../../design/catalog";
import type { SpinResult } from "./plays";
import { letGo } from "./unseen";
import { openPocket } from "./wallet";

/** What the hats show, in order (a bomb is the last of them), and the play itself for the win window. */
export interface SapperPlay { reveal: Prize[]; bomb: boolean; result: SpinResult }
/** `opened`: the hats, by index, in the order they opened; `over`: only its outcome is left to show */
export interface TableRound { play: SapperPlay; opened: number[]; over: boolean }

let here: TableRound | null = null;
export const roundHere = (): TableRound | null => here;
export const putRound = (play: SapperPlay): void => void (here = { play, opened: [], over: false });
export function hatOpened(i: number): void {
  if (!here || here.opened.includes(i)) return;
  here.opened.push(i);
  here.over = here.opened.length >= here.play.reveal.length;
}
/** The hats opened in the play, by their places in order («481»), for the owner's statistics; undefined: it was not played on
 *  this table (another game's, or a round shown again after the page was gone). */
export const hatsOf = (playId: number): string | undefined => (here?.play.result.play?.play_id === playId && here.opened.length ? here.opened.join("") : undefined);
/** The round leaves the table; tries it won are no longer kept back, and if its window was not up it is owed. */
export function dropRound(): void {
  const play = here?.play.result.play;
  here = null;
  if (!play) return;
  letGo(play.play_id);
  openPocket(play.play_id);
}

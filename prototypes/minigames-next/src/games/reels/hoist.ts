// The way out of «Барабаны»: each drum gives a little under its weight and is hoisted up behind the arch, one after another, the columns with them; the dark shaft is left, and the home comes out of it.
import { reelsLook } from "../../design/parts/reels";
import { clamp01 } from "../../fx/curves";
import type { Field } from "./field";
import type { Reel } from "./reel";

const E = reelsLook.entry.hoist;
/** how far from its place it is, units, `t` s after its turn has come; `up`: how far it has to go */
const way = (t: number, up: number): number => (t < E.dipS ? E.dip * Math.sin((Math.PI / 2) * clamp01(t / E.dipS)) : E.dip - (up + E.dip) * clamp01((t - E.dipS) / E.s) ** E.pow);
/** `t`: s since the way out began */
export function hoist(t: number, up: number, reels: readonly Reel[], field: Field, top: number, cell: number): void {
  const { drums, columns } = field;
  for (let i = 0; i < reels.length; i++) {
    const u = t - E.at[i];
    drums[i].falls = u > 0;
    reels[i].place(top + way(u, up), cell);
  }
  for (let i = 0; i <= reels.length; i++) columns.lift(i, way(t - E.at[Math.min(i, reels.length - 1)] - E.column, up));
}

// The white glove that snaps its fingers: over the last reel (tenseFx.ts) and between two of them while nobody plays (revue.ts). What the two have
// in common: how it leans in and goes, how it is drawn back, trembles and is thrown forward, how far its fingers are from its wrist.
import type { Texture } from "pixi.js";
import { clamp01, outBack } from "../../fx/curves";

interface GloveLook {
  readonly k: number; readonly inS: number; readonly back: number; readonly shiver: number; readonly kick: number; readonly kickS: number;
  /** in its picture, shares: the wrist it turns about, where its fingers meet */
  readonly wrist: readonly [number, number]; readonly grip: readonly [number, number];
}

/** from its wrist to its fingers, units */
export const reachOf = (G: GloveLook, held: Texture): readonly [number, number] => [(G.grip[0] - G.wrist[0]) * held.width * G.k, (G.grip[1] - G.wrist[1]) * held.height * G.k];
/** how far it is from its place `t` s after it set out, 0 there; `out`: how far it has gone again, 0..1 */
export const awayAt = (G: GloveLook, t: number, out: number): number => 1 - outBack(clamp01(t / G.inS), 1.4) + out * out; // not-look: it leans a little too far and settles
/** how far it is turned from its lean: drawn back (`wound`, 0..1) and trembling until it snaps, then thrown forward; `since`: s since the snap, under 0 before it */
export const drawnAt = (G: GloveLook, t: number, wound: number, since: number): number =>
  since < 0 ? G.shiver * wound * Math.sin(t * 90) - G.back * wound : G.kick * Math.exp(-since / G.kickS) * Math.cos((since / G.kickS) * 4); // not-look: it trembles, and rings out

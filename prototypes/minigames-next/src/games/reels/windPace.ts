// How fast the great hand of the watch of «Тапай, заводи» runs, and back again: how far a speed is up its ladder.
import { watchLook } from "../../design/parts/reelsWatch";
import { clamp01, lerp } from "../../fx/curves";

const ALL = watchLook.hands.ladder, TOP = ALL.length - 1;

/** rounds a second of the great hand, wound by a share of the whole */
export function pace(share: number): number {
  const at = clamp01(share) * TOP, i = Math.min(TOP - 1, Math.floor(at));
  return lerp(ALL[i], ALL[i + 1], at - i);
}
/** 0..1: how many of the ladder's steps a speed has climbed. All that speeds up with the hand follows this, so every tap adds as much as the one before */
export function climbed(v: number): number {
  if (v <= ALL[0]) return 0;
  for (let i = 0; i < TOP; i++) if (v < ALL[i + 1]) return (i + (v - ALL[i]) / (ALL[i + 1] - ALL[i])) / TOP;
  return 1;
}

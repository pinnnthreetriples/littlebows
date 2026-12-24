// How fast the hands of the watch of «Тапай, заводи» run.
import { watchLook } from "../../design/parts/reelsWatch";
import { clamp01, lerp } from "../../fx/curves";

/** rounds a second of the minute hand, wound by a share of the whole */
export function pace(share: number): number {
  const all = watchLook.hands.ladder, at = clamp01(share) * (all.length - 1), i = Math.min(all.length - 2, Math.floor(at));
  return lerp(all[i], all[i + 1], at - i);
}

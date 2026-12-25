// A value on its way from key to key (design/parts/reelsRigs.ts `Track`): each key says how it is come to, so that a thing is drawn back slowly and let go at once.
import type { Bend, Track } from "../../design/parts/reelsRigs";
import { clamp01, inCubic, inQuad, lerp, outBack, outCubic, smooth } from "../../fx/curves";

function bent(how: Bend | undefined, u: number): number {
  switch (how) {
    case "in": return inQuad(u);
    case "hit": return inCubic(u);
    case "out": return outCubic(u);
    case "over": return outBack(u);
    default: return smooth(0, 1, u);
  }
}
export function track(keys: Track, t: number): number {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const from = keys[i], to = keys[i + 1];
  return lerp(from[1], to[1], bent(to[2], clamp01((t - from[0]) / (to[0] - from[0]))));
}
/** struck, it swings and comes to rest */
export const swing = (t: number, hz: number, damp: number): number => (t < 0 ? 0 : Math.exp(-damp * t) * Math.sin(hz * t));

// How fast the reels run by how far the watch is wound: a ladder that only climbs (design/parts/reelsRush.ts).
import { rushLook } from "../../design/parts/reelsRush";
import { clamp01, lerp } from "../../fx/curves";

const L = rushLook.ladder, TOP = L.length - 1;

/** cells a second at `level`, the taps that count (0..12, between two of them as it runs down) */
export function ladder(level: number): number {
  const n = clamp01(level / TOP) * TOP, i = Math.min(TOP - 1, Math.floor(n));
  return lerp(L[i], L[i + 1], n - i);
}

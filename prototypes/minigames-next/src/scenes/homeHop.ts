// The hop of the home's main button (the ticket's, and the night plaque's that takes its place): one cycle's pose at `k`
// (0..1): turn (degrees), squash and jump. Its keyframes are homeLook.hop.
import { homeLook as H } from "../design/parts/home";
import { lerp } from "../fx/curves";

/** The ticket's hop at `k` (its 0..1 place in the cycle): turn (degrees), squash and jump. */
export function hopAt(k: number): { rot: number; sx: number; sy: number; ty: number } {
  let rot = -H.hop.rotA, ty = 0, sx = 1, sy = 1;
  if (k < H.hop.t1) rot = lerp(-H.hop.rotA, -H.hop.rotB, k / H.hop.len1);
  else if (k < H.hop.t2) rot = lerp(-H.hop.rotB, -H.hop.rotA, (k - H.hop.t1) / H.hop.len2);
  else if (k < H.hop.t3) [sx, sy, ty] = [lerp(1, H.hop.sqX, (k - H.hop.t2) / H.hop.len3), lerp(1, H.hop.sqY, (k - H.hop.t2) / H.hop.len3), lerp(0, 2, (k - H.hop.t2) / H.hop.len3)];
  else if (k < H.hop.t4) [sx, sy, ty, rot] = [lerp(H.hop.sqX, H.hop.stX, (k - H.hop.t3) / H.hop.len4), lerp(H.hop.sqY, H.hop.stY, (k - H.hop.t3) / H.hop.len4), lerp(2, -H.hop.jumpY, (k - H.hop.t3) / H.hop.len4), lerp(-H.hop.rotA, -H.hop.rotC, (k - H.hop.t3) / H.hop.len4)];
  else if (k < H.hop.t5) [sx, sy, ty, rot] = [lerp(H.hop.stX, H.hop.bounceX, (k - H.hop.t4) / H.hop.len5), lerp(H.hop.stY, H.hop.bounceY, (k - H.hop.t4) / H.hop.len5), lerp(-H.hop.jumpY, 0, (k - H.hop.t4) / H.hop.len5), lerp(-H.hop.rotC, -H.hop.rotA, (k - H.hop.t4) / H.hop.len5)];
  else if (k < H.hop.t6) [sx, sy] = [lerp(H.hop.bounceX, 1, (k - H.hop.t5) / H.hop.len6), lerp(H.hop.bounceY, 1, (k - H.hop.t5) / H.hop.len6)];
  return { rot, sx, sy, ty };
}

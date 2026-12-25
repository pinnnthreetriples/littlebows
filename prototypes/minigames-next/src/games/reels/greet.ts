// The velvet opens on the reels after a video, a discount or the gears: they do not stand there dead, a wave goes through the symbols as the cloth uncovers them. A spin never waits for it.
import { seamsLook } from "../../design/parts/reelsSeams";
import type { Reel } from "./reel";

const G = seamsLook.greet;
export function greet(reels: readonly Reel[], after: keyof typeof G.at): void {
  for (let i = 0; i < reels.length; i++) reels[i].hop(G.at[after][i], G.up, G.lag, G.s, G.big);
}

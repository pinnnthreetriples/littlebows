// Another way to the red page than its own (games/reels/saleWay.ts): a curtain goes up on it, what was won falls into the places of its chests and strikes its number in, and the
// curtain takes it off the screen again. Without one the page comes and goes by itself (the wheel, «Сапёр»).
import type { Container } from "pixi.js";
import { trioLook } from "../../design/parts/trio";
import { time } from "../../design/tokens";
import type { Chest } from "./trioParts";

export interface Entrance {
  root: Container;
  /** in the page's own px: the middles of the chests from left to right with their drawn widths, then that of the number */
  places: readonly { x: number; y: number; w: number }[];
}
export interface Passage {
  /** when each chest is there, the sign sets off, the number is struck: s of the entrance */
  readonly at: { readonly chests: readonly number[]; readonly sign: number; readonly sum: number };
  /** the page may come */
  ready: () => Promise<void>;
  /** its own moves, on the entrance's clock */
  enter: (tl: gsap.core.Timeline, to: Entrance) => void;
  /** resolves when nothing of the page is seen */
  leave: () => Promise<void>;
}

const F = trioLook.motion.fall, U = trioLook.motion.unit;
/** A chest is there at `at`: it turns to the eye out of what has fallen, sits down heavily and springs up. */
export function turnUp(tl: gsap.core.Timeline, { slot, size }: Chest, at: number): void {
  const y = slot.y, low = y + size * trioLook.layout.chest.baseK * (1 - F.squash.y); // not-look: its feet stay where they are
  tl.fromTo(slot, { alpha: 0 }, { alpha: 1, duration: time.short1 }, at);
  tl.fromTo(slot.scale, F.from, { ...F.squash, duration: F.inS, ease: F.inEase }, at);
  tl.to(slot, { y: low, duration: F.inS, ease: F.inEase }, at);
  tl.to(slot.scale, { ...U, duration: F.s, ease: F.ease }, at + F.inS);
  tl.to(slot, { y, duration: F.s, ease: F.ease }, at + F.inS);
}

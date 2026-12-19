// The demo's pieces of the blurred preview («предпоказ», games/chest/peek.ts), `&peek`: STAND-INS drawn by code
// (fireworks, a rope walker, a carousel), blurred as the real ones are (3 px on 160 × 160, the «medium» blur: owner
// 2026-12-19), so the demo and the tests can show the preview with no bot behind them. `&peek=weak`: the «weak» one
// (1.5 px), to compare. `&nopiece` (all) or `&nopiece=2,3` (those) shows videos without a piece. In
// the game every piece is cut from the very video won (services/peek_queue.py). Never in the bot's build (peek.ts loads
// this only in the demo).
import fireworks from "./peek/fireworks.webp?url";
import rope from "./peek/rope.webp?url";
import carousel from "./peek/carousel.webp?url";
import fireworksWeak from "./peek/fireworks-weak.webp?url";
import ropeWeak from "./peek/rope-weak.webp?url";
import carouselWeak from "./peek/carousel-weak.webp?url";

const q = new URLSearchParams(location.search);
const SHEETS = q.get("peek") === "weak" ? [fireworksWeak, ropeWeak, carouselWeak] : [fireworks, rope, carousel];

/** `&nopiece` (all) or `&nopiece=2,3` (those, counted from 1): videos without a piece */
function without(i: number): boolean {
  if (!q.has("nopiece")) return false;
  const v = q.get("nopiece");
  return !v || v.split(",").map(Number).includes(i + 1);
}

/** the stand-in sheets of `n` videos, in turn; null where `&nopiece` says so */
export function demoPeeks(n: number): (string | null)[] {
  return Array.from({ length: n }, (_, i) => (without(i) ? null : SHEETS[i % SHEETS.length]));
}

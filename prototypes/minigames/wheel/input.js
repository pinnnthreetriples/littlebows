// The finger on the stage: taps pump the turbo during the cruise and speed up a repeat spin's decay; in the idle state the
// wheel can be grabbed and thrown (swipe to spin).
import { D, E } from "../ds/tokens.js";
import { gsap } from "../ds/env.js";
import { sfx, hap } from "../ds/fx.js";
import { W, CX, CY0, RO, STEP, BASE, K_PHONE, randomPrize } from "./config.js";
import { S, V, hand, stageEl } from "./state.js";
import { tap } from "./turbo.js";
import { spin } from "./spin.js";
import { swipeSeen } from "./hints.js";
import { settled } from "./guard.js";

const local = (e) => {
  const r = stageEl.getBoundingClientRect(),
    k = W / r.width;
  return [(e.clientX - r.left) * k, (e.clientY - r.top) * k];
};
// SWIPE TO SPIN: in the idle state the wheel can be taken by a finger and thrown clockwise. While held it follows the finger
// (the pointer ticks over the pegs); let go with enough clockwise speed and the spin starts from that speed. Too weak or the
// wrong way: it swings back to the nearest sector.
const angAt = (x, y) => Math.atan2(y - CY0, x - CX);
function down(e) {
  const [x, y] = local(e);
  hand.drag = { x, y };
  tap(x, y);
  if (S.phase === "decay" && S.spins > 1 && S.tl && S.tl.timeScale() === 1) {
    S.tl.timeScale(7);
    sfx.whoosh();
  }
  const rr = Math.hypot(x - CX, y - CY0),
    onWheel = rr < RO * V.K0 + 14 && rr > (50 * V.K0) / K_PHONE;
  if (!S.spinning && S.mode === "idle" && S.z < 0.02 && S.ped > 0.99 && onWheel && settled() && !e.target.closest(".go")) {
    gsap.killTweensOf(S, "base");
    hand.grab = { a: angAt(x, y), th: S.theta, sum: 0, hist: [[performance.now(), 0]] };
    swipeSeen();
    sfx.unlock();
    try {
      stageEl.setPointerCapture(e.pointerId);
    } catch (er) {
      /* the pointer is already gone */
    }
  }
}
function move(e) {
  if (!hand.drag) return;
  const [x, y] = local(e),
    grab = hand.grab;
  if (grab) {
    let d = angAt(x, y) - grab.a;
    d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
    grab.a = angAt(x, y);
    grab.sum += d;
    S.theta = grab.th + grab.sum;
    grab.hist.push([performance.now(), grab.sum]);
    if (grab.hist.length > 8) grab.hist.shift();
    return;
  }
  if (Math.hypot(x - hand.drag.x, y - hand.drag.y) > 64) {
    hand.drag = { x, y };
    tap(x, y);
  }
}
function release() {
  hand.drag = null;
  if (!hand.grab) return;
  const h = hand.grab.hist,
    now = performance.now(),
    from = h.find((p) => now - p[0] < 110) || h[h.length - 1],
    dt = Math.max(0.016, (now - from[0]) / 1000),
    v = (hand.grab.sum - from[1]) / dt,
    sum = hand.grab.sum;
  hand.grab = null;
  S.base = S.theta;
  S.idleT = 0;
  if (!S.spinning && settled() && (v > 1.6 || (sum > 0.5 && v > 0.3))) {
    hap("medium");
    spin(randomPrize(), Math.min(BASE, Math.max(2.5, v)));
  } else gsap.to(S, { base: Math.round(S.theta / STEP) * STEP, duration: D.long4, ease: E.pop });
}
export function setupInput() {
  stageEl.addEventListener("pointerdown", down);
  stageEl.addEventListener("pointermove", move);
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);
}

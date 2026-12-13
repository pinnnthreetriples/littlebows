// The wheel has stopped on sector I: the winner glows and pops, the win window opens over the stepped-back wheel, and when
// the window is closed the wheel comes back to rest (or the page leads on to the chest / the star wheel).
import { D, E } from "../ds/tokens.js";
import { gsap, REDUCED, mod } from "../ds/env.js";
import { motion } from "../ds/motion.js";
import { sfx, hap } from "../ds/fx.js";
import { CX, CY, RS, LY, STEP, N, NUM_POP, PRIZES, prizeAt, randomPrize } from "./config.js";
import { S, LIT, wrap, btn, go, rips, sparks, win } from "./state.js";
import { icons } from "./labels.js";
import { late } from "./art.js";
import { setBtn } from "./bar.js";
import { prizeRes } from "./wallet.js";
import { chestDrop, opener, lead, leads } from "./chest.js";
import { again } from "../win/content.js";

// `again` starts the next spin (wheel/spin.js hands its own `spin` over, so the two files do not import each other)
let startSpin = null;
export function land(I, again) {
  startSpin = again;
  const p = PRIZES[prizeAt(I)],
    won = p.kind !== "empty";
  S.win = I;
  S.mode = won ? "win" : "idle";
  S.winT = S.t;
  S.spinning = true;
  S.phase = "landed";
  S.tl = null;
  sfx.stop();
  hap("heavy");
  // the winner takes over the pointer light it already had and swells to a calm glow that breathes slowly; the others dim softly
  const ws = mod(I, N);
  S.glow = LIT[ws];
  LIT[ws] = 0;
  gsap.to(S, { dim: 0.45, duration: D.xlong1, ease: E.wave });
  if (REDUCED) S.glow = 0.45;
  else
    gsap
      .timeline()
      .to(S, { glow: 0.55, duration: D.long3, ease: E.out })
      .to(S, { glow: 0.34, duration: D.loop2, ease: E.wave, repeat: -1, yoyo: true });
  // where the winning prize stands on the screen: the sectors are drawn turned by (theta - i * STEP)
  const a = S.theta - I * STEP,
    r = RS - LY - icons[prizeAt(I)].cy,
    px = CX + r * Math.sin(a),
    py = CY - r * Math.cos(a);
  if (won && !REDUCED) {
    // the prize on the sector answers first: it pops, a ring and sparks fly from it, one warm flash from that very point
    S.fx = px;
    S.fy = py;
    rips.push({ x: px, y: py, a: 0 });
    sparks(px, py, 14, 1.5);
    gsap.fromTo(S, { pop: 0 }, { pop: NUM_POP, duration: D.medium1, ease: E.popMax });
    gsap.fromTo(S, { punch: 0.07 }, { punch: 0, duration: D.long4, ease: E.spring });
    gsap.fromTo(S, { flash: 0.75 }, { flash: 0, duration: D.long1, ease: E.out });
  }
  // while the win screen is up the wheel and the big button step back, so nothing of them shows through its darkening
  gsap.delayedCall(won ? 0.95 : 0.9, () => {
    gsap.to(wrap, { opacity: 0.3, duration: D.long3, ease: E.wave });
    motion.fadeOut(btn, { duration: D.medium4 });
  });
  gsap.delayedCall(won ? 0.75 : 0.7, () => {
    S.taken = won; // the prize leaves its sector for the window: the sector must not keep a copy
    // the window's own pictures are fetched after the first frame; a spin lasts long enough for them, but the window never opens without them
    late().then(() =>
      win.show(
        prizeRes(p),
        { x: px, y: py, s: 0.72 * (1 + S.pop), rot: a },
        (act) => back(p, act),
        opener(p),
        (act) => leave(p, act),
      ),
    );
  });
}

// the win window is closed; act = its second button was pressed
function back(p, act) {
  chestDrop();
  S.taken = false;
  // the chest and the star try lead on: to the opened chest, to the star wheel
  if (lead(p)) return;
  leave(p, act);
  gsap.to(wrap, { opacity: 1, duration: D.long2, ease: E.out, overwrite: "auto" });
}

// the camera and the button start coming back the moment the window begins to close (every window: the camera must not wait
// for its words and its prize to leave); the window's end calls it again and it does nothing then
function leave(p, act) {
  if (leads(p) || S.phase === "return") return;
  if (again(act)) S.queued = randomPrize(); // the window's «spin once more» button: the next spin starts as soon as the wheel is back; no other button spins
  gsap.killTweensOf(S, "glow");
  S.mode = "idle";
  S.phase = "return";
  // the bar is ready at once: it says КРУТИТЬ; a press during the return is kept
  setBtn("КРУТИТЬ", "idle");
  gsap.killTweensOf(btn, "opacity");
  gsap.set(btn, { clearProps: "opacity" });
  gsap.to(S, { dim: 0, glow: 0, pop: 0, duration: D.medium4, ease: E.in });
  // the wheel comes back to rest with the nearest sector upright, and the idle sway starts from there
  gsap.to(S, { theta: Math.round(S.theta / STEP) * STEP, duration: D.xlong3, ease: E.inOut });
  gsap.to(S, {
    z: 0,
    duration: REDUCED ? 0.35 : 0.8,
    ease: REDUCED ? E.wave : E.inOut,
    // the start dome sits in the middle of the wheel at rest: it comes back only once the camera is out (while the wheel is still
    // zoomed the dome would stand on the prize under the pointer), and never after a new spin has begun
    onUpdate: function () {
      if (S.phase === "return" && S.z < 0.1) go.classList.remove("out");
    },
    onComplete: () => {
      if (S.phase === "return") go.classList.remove("out");
      S.win = null;
      S.spinning = false;
      S.phase = "";
      S.base = S.theta;
      S.idleT = 0;
      if (S.queued !== null) {
        const q = S.queued;
        S.queued = null;
        startSpin(q);
      }
    },
  });
}

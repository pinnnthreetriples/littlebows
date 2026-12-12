// THE TURBO METER. The bar under the wheel is a pressure gauge the player pumps with taps. It has states:
//   s0 "ЖМИ!"    cold: the fill creeps in
//   s1 "ЕЩЁ!"    warm (a third full): the word beats faster, the first streaks of heat run over the wheel
//   s2 "ДАВАЙ!"  red-hot (two thirds): the bar trembles and glows, it is about to give
//   BURST        full: the bar swells, goes white and bursts - its lamps, shards and stars fly apart, confetti cannons fire
//                from both corners, the wheel jumps to super speed (speed lines, shake, "ТУРБО!" across the screen)
//   gone         after the burst the bar does not come back until the next spin
// A player who stops tapping loses pressure and the states step back down. Tapping keeps the cruise alive a little longer.
import { D, E } from "../ds/tokens.js";
import { gsap, REDUCED } from "../ds/env.js";
import { motion } from "../ds/motion.js";
import { TURBO } from "../ds/shows.js";
import { sfx, hap } from "../ds/fx.js";
import { CX, BOOST, BOOST_MAX, CRUISE } from "./config.js";
import { S, BULBS, btn, hintEl, stageEl, rips, sparks, burst, TX } from "./state.js";
import { setBtn, stopBtnWave } from "./bar.js";
import { barBurst } from "./fx-canvas.js";

const TAPS = TURBO.taps,
  TURBO_T = TURBO.seconds;
export const STAGE = ["ЖМИ!", "ЕЩЁ!", "ДАВАЙ!"],
  stageOf = () => (S.energy >= TURBO.stages[1] ? 2 : S.energy >= TURBO.stages[0] ? 1 : 0);

export function tap(x, y) {
  if (S.phase !== "cruise") return;
  S.boost = Math.min(S.turbo ? BOOST_MAX * 1.9 : BOOST_MAX, S.boost + BOOST * 0.6);
  S.lastTap = S.t;
  S.taps++;
  sfx.tap(Math.min(S.taps, 3 + S.stage * 3));
  hap("light");
  hintEl.classList.remove("on");
  rips.push({ x, y, a: 0 });
  sparks(x, y, 6 + S.stage * 2, 1 + S.stage * 0.2);
  for (const b of BULBS) b.lv = 1;
  gsap.fromTo(S, { punch: 0.014 + 0.006 * S.stage }, { punch: 0, duration: D.medium1, ease: E.out, overwrite: "auto" });
  if (S.turbo) return;
  motion.bump(btn, { from: 1.06 + 0.02 * S.stage, duration: D.medium1, ease: E.out, overwrite: "auto" });
  S.energy = Math.min(1, S.energy + 1 / TAPS);
  // a player who is pumping gets more time: the cruise does not end under the finger
  if (S.t - S.spinT < 9.5 && CRUISE - (S.t - S.cruiseT) < 1.3) S.cruiseT = S.t - CRUISE + 1.3;
  if (S.energy >= 1) return popTurbo();
  const st = stageOf();
  if (st > S.stage) {
    // a new state: the word changes with a spring, a ring and sparks leave the bar, the wheel takes a small jolt
    S.stage = st;
    setBtn(STAGE[st], `meter s${st}`);
    hap("medium");
    sfx.tap(8 + st * 4);
    if (!REDUCED) {
      rips.push({ x: CX, y: 620, a: 0, k: 1.8 + st * 0.5, v: 2 });
      sparks(CX - 110, 620, 6, 1.2);
      sparks(CX + 110, 620, 6, 1.2);
      gsap.fromTo(S, { shake: 0.35 * st }, { shake: 0, duration: D.medium4, ease: E.out });
    }
  }
}

function popTurbo() {
  S.turbo = true;
  S.popped = true;
  S.turboT = S.t;
  S.energy = 1;
  S.boost = BOOST_MAX * 1.9;
  S.cruiseT = S.t - CRUISE + TURBO_T;
  hintEl.classList.remove("on");
  sfx.turbo();
  hap("heavy");
  if (REDUCED) {
    btn.className = "spin gone";
    S.hubIn = 1;
    gsap.to(S, { heat: 1, duration: D.medium3, overwrite: "auto" });
    return;
  }
  // the bar cannot hold it: it swells and goes white for a blink...
  btn.classList.add("crit");
  gsap
    .timeline()
    .to(btn, { scale: 1.32, duration: D.short4, ease: E.in, overwrite: "auto" })
    .add(() => {
      // ...and bursts. Nothing is left of it but what flies away
      btn.className = "spin gone";
      gsap.set(btn, { clearProps: "scale" });
      stopBtnWave();
      hap("heavy");
      const bx = CX,
        by = 620;
      S.fx = bx;
      S.fy = by;
      gsap.fromTo(S, { flash: 0.95 }, { flash: 0, duration: D.xlong2, ease: E.out });
      rips.push({ x: bx, y: by, a: 0, k: 2.6, v: 1.7 }, { x: bx, y: by, a: -0.22, k: 3.6, v: 1.45 }, { x: bx, y: by, a: -0.45, k: 4.8, v: 1.25 });
      // its lamps, shards of light and stars; confetti cannons from both lower corners
      barBurst(bx, by);
      // the bar hid the heart of the wheel: with the bar gone once the word ТУРБО! has left, the hub shows in the hole
      gsap.fromTo(S, { hubIn: 0 }, { hubIn: 1, duration: D.long2, ease: E.out, delay: 1.5 });
      // SUPER SPEED
      gsap.fromTo(S, { punch: 0.1 }, { punch: 0, duration: D.xlong3, ease: E.spring, overwrite: "auto" });
      gsap.fromTo(S, { shake: 1.35 }, { shake: 0.2, duration: D.xlong1, ease: E.out });
      gsap.to(S, { heat: 1, duration: D.medium2, ease: E.out, overwrite: "auto" });
      gsap.to(S, { warp: 1, duration: D.medium3, ease: E.out });
      burst(CX, 250);
      for (const b of BULBS) b.lv = 1;
      // the word lands across the screen where the bar was, surges, then leaves upward
      const tw = document.createElement("div"),
        r = TX.row("ТУРБО!", "btnGreen", { fit: 340, tone: { size: 60, sw: 6, depth: 6 } });
      tw.className = "tword";
      tw.appendChild(r.el);
      stageEl.appendChild(tw);
      const live = gsap.timeline().add(TX.slam(r)).add(TX.surge(r), 0.5);
      gsap
        .timeline()
        .slamIn(tw)
        .to(tw, { y: -70, scale: 1.3, opacity: 0, duration: D.long2, ease: E.in }, 1.35)
        .add(() => {
          live.kill();
          tw.remove();
        });
    });
}

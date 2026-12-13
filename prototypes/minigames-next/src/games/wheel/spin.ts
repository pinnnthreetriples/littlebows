// The spin (old wheel/spin.js, tick.js, land.js). The prize is ALREADY decided when this starts; the motion only
// shows it: launch (wind-back, camera comes in) → cruise at speed → decay on a very long tail onto the decided sector,
// sometimes hanging on a divider (near miss) → landing. Taps during cruise add speed; 18 taps fill the meter and
// fire TURBO (old turbo.js): faster, hot light on the glass, speed lines, 2.6 s more cruise. Taps never change the prize.
import gsap from "gsap";
import type { WheelState } from "./view";
import { onFrame } from "../../core/loop";
import { lock } from "../../core/quality";
import { haptic } from "../../core/telegram";
import { clamp01, mod } from "../../fx/curves";

const BASE = 10.5, CRUISE = 4.4, DECAY_T = 9, ZOOM_AT = 0.8;
/** old ds/shows.js TURBO and turbo.js */
export const TURBO = { taps: 18, seconds: 2.6, stages: [0.34, 0.67], boost: 2.8, boostMax: 9, drainAfter: 0.45, drain: 0.1 } as const;

// cumulative of exp(-5.4t)·min(1,(1-t)/0.1)^0.6, normalised: the decay ease with a very long tail
const EASE_N = 200;
const EASE_TAB = (() => {
  const v = new Float32Array(EASE_N + 1);
  let acc = 0;
  for (let i = 0; i <= EASE_N; i++) {
    const t = i / EASE_N;
    v[i] = acc;
    acc += Math.exp(-5.4 * t) * Math.pow(Math.min(1, (1 - t) / 0.1), 0.6);
  }
  for (let i = 0; i <= EASE_N; i++) v[i] /= v[EASE_N];
  return v;
})();
const decayEase = (u: number) => {
  const x = clamp01(u) * EASE_N, i = Math.floor(x);
  return i >= EASE_N ? 1 : EASE_TAB[i] + (EASE_TAB[i + 1] - EASE_TAB[i]) * (x - i);
};
/** average slope of the ease at its start (speed matching) */
const SLOPE = EASE_TAB[1] * EASE_N;

export interface SpinHooks {
  onPhase?(p: "launch" | "cruise" | "settle" | "decay" | "near" | "landed"): void;
  onSecond?(): void;
  /** a tap was taken (stage 0..2 after it) */
  onTap?(stage: number): void;
  /** the meter reached a new stage */
  onStage?(stage: number): void;
  /** the meter is full: TURBO */
  onTurbo?(): void;
}
export interface Spin { done: Promise<void>; /** a tap on the meter or the wheel; false when taps do nothing now */ tap(): boolean }

/** Runs one spin to sector `index` of `n`; `done` resolves when the wheel stands still on it. */
export function runSpin(S: WheelState, n: number, index: number, hooks: SpinHooks = {}): Spin {
  const step = (Math.PI * 2) / n;
  const unlock = lock();
  let tapFn: () => boolean = () => false;
  const done = new Promise<void>((resolve) => {
    S.spinning = true;
    S.mode = "spin";
    S.lamps = "spin";
    S.win = -1;
    hooks.onPhase?.("launch");
    haptic("spinStart");
    const v = { vel: 0 };
    let phase: "launch" | "cruise" | "decay" = "launch";
    let cruiseLeft = CRUISE;
    let lastSec = 0;
    let prevTheta = S.theta;
    let turbo = false, sinceTap = 9, spinT = 0;
    S.boost = S.energy = S.stage = S.heat = S.warp = S.shake = S.punch = 0;
    tapFn = () => {
      if (phase !== "cruise") return false;
      sinceTap = 0;
      const max = TURBO.boostMax * (turbo ? 1.9 : 1);
      S.boost = Math.min(max, S.boost + TURBO.boost * 0.6);
      // tapping keeps the wheel in cruise a little longer (at most until 9.5 s into the spin)
      if (spinT < 9.5 && cruiseLeft < 1.3) cruiseLeft = 1.3;
      if (!turbo) {
        S.energy = Math.min(1, S.energy + 1 / TURBO.taps);
        const st = S.energy >= TURBO.stages[1] ? 2 : S.energy >= TURBO.stages[0] ? 1 : 0;
        if (st !== S.stage) {
          S.stage = st;
          S.shake = Math.max(S.shake, 0.35 * st);
          gsap.to(S, { shake: 0, duration: 0.35, ease: "power2.out", overwrite: "auto" });
          hooks.onStage?.(st);
        }
        if (S.energy >= 1) fire();
      }
      S.punch = 0.014 + 0.006 * S.stage;
      gsap.to(S, { punch: 0, duration: 0.2, ease: "power2.out", overwrite: "auto" });
      S.flashAll = 1;
      haptic("tap");
      hooks.onTap?.(S.stage);
      return true;
    };
    const fire = (): void => {
      turbo = true;
      S.lamps = "turbo";
      cruiseLeft = Math.max(cruiseLeft, TURBO.seconds);
      haptic("big");
      gsap.fromTo(S, { punch: 0.1 }, { punch: 0, duration: 0.8, ease: "elastic.out(1,.4)" });
      gsap.fromTo(S, { shake: 1.35 }, { shake: 0.2, duration: 0.6, ease: "power2.out" });
      gsap.to(S, { heat: 1, duration: 0.25 });
      gsap.to(S, { warp: 1, duration: 0.3 });
      hooks.onTurbo?.();
    };
    const stop = onFrame((dt) => {
      const d = dt / 1000;
      spinT += d;
      if (phase === "cruise") {
        sinceTap += d;
        if (!turbo && sinceTap > TURBO.drainAfter) S.energy = Math.max(0, S.energy - TURBO.drain * d);
        if (!turbo) S.heat += (Math.max(0, S.energy - TURBO.stages[0]) * 0.7 - S.heat) * Math.min(1, 6 * d);
        S.theta += (v.vel + S.boost) * d;
        cruiseLeft -= d;
        lastSec += d;
        if (lastSec >= 1) {
          lastSec = 0;
          S.flashAll = 1;
          hooks.onSecond?.();
        }
        if (cruiseLeft <= 0) decay();
      }
      S.omega = d > 0 ? (S.theta - prevTheta) / d : 0;
      S.blur += (Math.abs(S.theta - prevTheta) - S.blur) * Math.min(1, d * 10);
      prevTheta = S.theta;
      // tension: the wheel is slow and close to its stop
      if (phase === "decay") {
        const want = clamp01(1 - Math.abs(S.omega) / 1.1);
        S.tense += (want - S.tense) * Math.min(1, d * (want > S.tense ? 1.6 : 7));
      }
    });
    // launch: wind back a little, the camera starts to come in
    gsap.to(S, { theta: S.theta - 0.18, duration: 0.38, ease: "power2.out", onComplete: cruise });
    gsap.timeline({ delay: ZOOM_AT })
      .to(S, { z: -0.035, duration: 0.2, ease: "sine.inOut" })
      .to(S, { z: 1.014, duration: 0.8, ease: "power2.inOut" })
      .to(S, { z: 1, duration: 0.4, ease: "sine.inOut" });

    function cruise(): void {
      phase = "cruise";
      hooks.onPhase?.("cruise");
      S.flashAll = 1;
      gsap.fromTo(v, { vel: 2.5 }, { vel: BASE, duration: 0.7, ease: "power2.in" });
    }

    function decay(): void {
      phase = "decay";
      hooks.onPhase?.("settle");
      // settle: the turbo calms down; the decay starts from the speed the wheel really has
      const vel0 = v.vel + S.boost;
      v.vel = vel0;
      S.boost = 0;
      if (S.lamps === "turbo") S.lamps = "spin";
      gsap.to(S, { heat: 0, duration: 1.1, ease: "power2.out" });
      gsap.to(S, { warp: 0, duration: 0.8, ease: "power2.out" });
      gsap.to(S, { shake: 0, energy: 0, duration: 0.7, ease: "power2.out" });
      S.stage = 0;
      hooks.onPhase?.("decay");
      const want = (v.vel * DECAY_T) / SLOPE;
      // the first whole turn of the decided sector past the distance the wheel wants to roll
      let I = Math.ceil((S.theta + want) / step) - 5;
      while (mod(I, n) !== index) I++;
      const r = Math.random();
      const kind = r < 0.25 ? "back" : r < 0.45 ? "over" : "plain";
      const target = kind === "back" ? I * step + 0.52 * step : kind === "over" ? I * step - 0.53 * step : I * step + (Math.random() * 0.5 - 0.2) * step;
      const dur = ((target - S.theta) * SLOPE) / v.vel;
      const from = S.theta;
      const o = { u: 0 };
      gsap.to(o, {
        u: 1, duration: dur, ease: "none",
        onUpdate: () => {
          S.theta = from + (target - from) * decayEase(o.u);
        },
        onComplete: () => {
          if (kind === "plain") gsap.delayedCall(0.55, land);
          else {
            hooks.onPhase?.("near");
            S.tremble = kind === "back" ? 0.08 : 0.02;
            gsap.delayedCall(0.45, () => {
              S.tremble = 0;
              const end = kind === "back" ? I * step + 0.36 * step : I * step - 0.3 * step;
              gsap.to(S, { theta: end, duration: kind === "back" ? 0.55 : 0.6, ease: kind === "back" ? "power2.out" : "back.out(1.7)", onComplete: () => void gsap.delayedCall(0.4, land) });
            });
          }
        },
      });
    }

    function land(): void {
      stop();
      S.omega = 0;
      S.blur = 0;
      S.spinning = false;
      gsap.to(S, { tense: 0, duration: 0.4 });
      hooks.onPhase?.("landed");
      haptic("land");
      unlock();
      resolve();
    }
  });
  return { done, tap: () => tapFn() };
}

/** After the win window: the wheel squares up on its sector and the camera goes back out. */
export function settleBack(S: WheelState, n: number): Promise<void> {
  const step = (Math.PI * 2) / n;
  return new Promise((resolve) => {
    gsap.to(S, { dim: 0, glow: 0, pop: 0, duration: 0.35, ease: "power2.in" });
    gsap.to(S, { theta: Math.round(S.theta / step) * step, z: 0, duration: 0.8, ease: "power2.inOut", onComplete: () => {
      S.mode = "idle";
      S.lamps = "idle";
      S.win = -1;
      S.taken = false;
      resolve();
    } });
  });
}

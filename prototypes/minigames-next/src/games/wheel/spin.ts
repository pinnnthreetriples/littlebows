// The spin (old wheel/spin.js, tick.js, land.js). The prize is ALREADY decided when this starts; the motion only
// shows it: launch (wind-back, the camera draws back, moves in, overshoots a little and settles in ~1.4 s) → cruise at speed → decay on a very long tail onto the decided sector,
// sometimes hanging on a divider (near miss) → landing. Taps during cruise add speed; 18 taps fill the meter and
// fire TURBO (old turbo.js): faster, hot light on the glass, speed lines, 2.6 s more cruise. Taps never change the prize.
import gsap from "gsap";
import type { WheelState } from "./view";
import { onFrame } from "../../core/loop";
import { lock } from "../../core/quality";
import { spinSound } from "../../core/sound";
import { haptic } from "../../core/telegram";
import { clamp01, mod, sprung, sprungPeak, sprungRest } from "../../fx/curves";
import { spinLook } from "../../design/parts/spin";
import { ease } from "../../design/tokens";
import { wheelLook } from "../../design/parts/wheel";

const HUB_IN = wheelLook.view.hubIn;
const LK = spinLook.draw;

const P = spinLook;
const BASE: number = P.base, CRUISE: number = P.cruise, DECAY_T: number = P.decaySeconds;
/** old ds/shows.js TURBO and turbo.js */
export const TURBO = P.turbo;

// cumulative of exp(-5.4t)·min(1,(1-t)/0.1)^0.6, normalised: the decay ease with a very long tail
const EASE_N = P.decayCurve.samples;
const EASE_TAB = (() => {
  const v = new Float32Array(EASE_N + 1);
  let acc = 0;
  for (let i = 0; i <= EASE_N; i++) {
    const t = i / EASE_N;
    v[i] = acc;
    acc += Math.exp(-P.decayCurve.rate * t) * Math.pow(Math.min(1, (1 - t) / P.decayCurve.tail), P.decayCurve.power);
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
  /** the camera has come in and stands still (the player's UI that waits for it may come now) */
  onCamera?(): void;
  /** the meter is full: TURBO */
  onTurbo?(): void;
}
export interface Spin { done: Promise<void>; /** a tap on the meter or the wheel; false when taps do nothing now */ tap(): boolean }

/** The checks (`__probe.hook("spinShow")`): whether the camera of the spin in play has come to rest. */
export const camera = { settled: true };

/** Runs one spin to sector `index` of `n`; `done` resolves when the wheel stands still on it. `flick`: the speed of the
 * throw when the finger started it (rad/s), 0 for a press on the button. */
export function runSpin(S: WheelState, n: number, index: number, hooks: SpinHooks = {}, flick = 0): Spin {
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
    let turbo = false, sinceTap: number = LK.runSpin.k1, spinT = 0;
    /** where the wheel will stand `s` seconds from now, by the phase it is in: the clicks are put on the pegs by it (audio/wheel.ts) */
    let ahead: (s: number) => number = () => S.theta;
    const sound = spinSound(S, n, (s) => ahead(s));
    S.boost = S.energy = S.stage = S.heat = S.shake = S.punch = S.lunge = 0;
    gsap.killTweensOf(S, "hubIn");
    S.hubIn = 0;
    tapFn = () => {
      if (phase !== "cruise") return false;
      sinceTap = 0;
      const stage0 = S.stage, turbo0 = turbo;
      const max = TURBO.boostMax * (turbo ? P.tap.turboMax : 1);
      S.boost = Math.min(max, S.boost + TURBO.boost * P.tap.boostShare);
      // tapping keeps the wheel in cruise a little longer (at most until 9.5 s into the spin)
      if (spinT < P.tap.keepUntil && cruiseLeft < P.tap.keepLeft) cruiseLeft = P.tap.keepLeft;
      if (!turbo) {
        S.energy = Math.min(1, S.energy + 1 / TURBO.taps);
        const st = S.energy >= TURBO.stages[1] ? 2 : S.energy >= TURBO.stages[0] ? 1 : 0;
        if (st !== S.stage) {
          S.stage = st;
          S.shake = Math.max(S.shake, P.tap.shake * st);
          gsap.to(S, { shake: 0, ...P.tap.shakeOut, overwrite: "auto" });
          hooks.onStage?.(st);
        }
        if (S.energy >= 1) fire();
      }
      S.punch = P.tap.punch.base + P.tap.punch.perStage * S.stage;
      gsap.to(S, { punch: 0, ...P.tap.punchOut, overwrite: "auto" });
      S.flashAll = 1;
      haptic("tap");
      sound.tap(S.stage === stage0 ? 0 : S.stage, turbo && !turbo0 ? P.fire.hitAt : undefined);
      hooks.onTap?.(S.stage);
      return true;
    };
    const fire = (): void => {
      turbo = true;
      S.lamps = "turbo";
      cruiseLeft = Math.max(cruiseLeft, TURBO.seconds);
      haptic("big");
      const F = P.fire;
      gsap.timeline()
        .to(S, { punch: F.punch.to, duration: F.punch.duration, ease: F.punch.ease, overwrite: "auto" })
        .to(S, { punch: 0, ...F.punch.back }, F.hitAt);
      gsap.fromTo(S, { shake: F.shake.from }, { shake: F.shake.to, duration: F.shake.duration, ease: F.shake.ease, delay: F.hitAt, immediateRender: false });
      gsap.to(S, { heat: 1, ...F.heat, delay: F.hitAt });
      hooks.onTurbo?.();
      // the bar hid the heart of the wheel: once the word ТУРБО! has left, the hub shows in its hole (old turbo.js)
      gsap.fromTo(S, { hubIn: 0 }, { hubIn: 1, ...HUB_IN.tween, delay: HUB_IN.delay });
    };
    const stop = onFrame((dt) => {
      const d = dt / 1000;
      spinT += d;
      if (phase === "cruise") {
        sinceTap += d;
        if (!turbo && sinceTap > TURBO.drainAfter) S.energy = Math.max(0, S.energy - TURBO.drain * d);
        if (!turbo) S.heat += (Math.max(0, S.energy - TURBO.stages[0]) * P.frame.heatGain - S.heat) * Math.min(1, P.frame.heatSpeed * d);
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
      S.blur += (Math.abs(S.theta - prevTheta) - S.blur) * Math.min(1, d * P.frame.blurSpeed);
      prevTheta = S.theta;
      // tension: the wheel is slow and close to its stop
      if (phase === "decay") {
        const want = clamp01(1 - Math.abs(S.omega) / P.frame.tenseSlow);
        S.tense += (want - S.tense) * Math.min(1, d * (want > S.tense ? P.frame.tenseUp : P.frame.tenseDown));
      }
      sound.step(d);
    });
    // launch: wind back a little, the camera starts to come in
    const start = S.theta, turn = flick ? flick * P.launch.flickTurn : -P.launch.windBack, T = flick ? P.launch.flickTime : P.launch.windBackTime;
    const go = gsap.to(S, { theta: start + turn, ...T, onComplete: cruise }), goEase = gsap.parseEase(T.ease);
    const cruiseFrom = flick ? Math.min(BASE, flick) : P.cruiseStart.from;
    ahead = (s) => {
      const t = go.time() + s;
      return start + turn * goEase(Math.min(1, t / T.duration)) + cruiseFrom * Math.max(0, t - T.duration);
    };
    sound.launch(sprungPeak(P.camera.spring));
    lunge();

    /** the camera: draws back with the wheel's wind-back, moves in smoothly, overshoots a little and settles (spinLook.camera) */
    function lunge(): void {
      const C = P.camera, M = C.spring, end = sprungRest(M), o = { t: 0 };
      camera.settled = false;
      gsap.killTweensOf(S, "z");
      gsap.timeline()
        .call(() => {
          // the first overshoot: the light flashes, the lamps flash with it
          S.flashAll = 1;
          gsap.fromTo(S, { lunge: 0 }, { lunge: 1, ...C.accent.in, onComplete: () => void gsap.to(S, { lunge: 0, ...C.accent.out }) });
        }, [], Math.max(0, sprungPeak(M) - C.accent.in.duration))
        .to(o, {
          t: end, duration: end, ease: ease.linear,
          onUpdate: () => void (S.z = sprung(M, o.t)),
          onComplete: () => {
            S.z = 1;
            camera.settled = true;
            hooks.onCamera?.();
          },
        }, 0);
    }

    function cruise(): void {
      phase = "cruise";
      ahead = (s) => S.theta + (v.vel + S.boost) * s;
      hooks.onPhase?.("cruise");
      S.flashAll = 1;
      gsap.fromTo(v, { vel: cruiseFrom }, { vel: BASE, duration: P.cruiseStart.duration, ease: P.cruiseStart.ease });
    }

    function decay(): void {
      phase = "decay";
      hooks.onPhase?.("settle");
      // settle: the turbo calms down; the decay starts from the speed the wheel really has
      const vel0 = v.vel + S.boost;
      v.vel = vel0;
      S.boost = 0;
      if (S.lamps === "turbo") S.lamps = "spin";
      gsap.to(S, { heat: 0, ...P.settle.heat });
      gsap.to(S, { shake: 0, energy: 0, ...P.settle.shake });
      S.stage = 0;
      hooks.onPhase?.("decay");
      const want = (v.vel * DECAY_T) / SLOPE;
      // the first whole turn of the decided sector past the distance the wheel wants to roll
      let I = Math.ceil((S.theta + want) / step) - P.decay.turnsBack;
      while (mod(I, n) !== index) I++;
      const r = Math.random();
      const kind = r < P.decay.odds.back ? "back" : r < P.decay.odds.over ? "over" : "plain";
      const target = kind === "back" ? I * step + P.decay.back * step : kind === "over" ? I * step + P.decay.over * step : I * step + (Math.random() * P.decay.plain.span + P.decay.plain.offset) * step;
      const dur = ((target - S.theta) * SLOPE) / v.vel;
      const from = S.theta;
      const o = { u: 0 };
      const roll = gsap.to(o, {
        u: 1, duration: dur, ease: P.decay.ease,
        onUpdate: () => {
          S.theta = from + (target - from) * decayEase(o.u);
        },
        onComplete: () => {
          if (kind === "plain") stands(P.decay.landDelay);
          else {
            hooks.onPhase?.("near");
            S.tremble = kind === "back" ? P.decay.tremble.back : P.decay.tremble.over;
            const end = kind === "back" ? I * step + P.decay.end.back * step : I * step + P.decay.end.over * step;
            const move = kind === "back" ? P.decay.endMove.back : P.decay.endMove.over, moveEase = gsap.parseEase(move.ease);
            // (a tween, not a delayed call: it tells how long it has stood)
            const hold = gsap.to({}, { duration: P.decay.nearHold, onComplete: () => {
              S.tremble = 0;
              const last = gsap.to(S, { theta: end, ...move, onComplete: () => stands(P.decay.landAfterNear) });
              ahead = (s) => target + (end - target) * moveEase(Math.min(1, (last.time() + s) / move.duration));
            } });
            ahead = (s) => target + (end - target) * moveEase(clamp01((hold.time() + s - P.decay.nearHold) / move.duration));
          }
        },
      });
      ahead = (s) => from + (target - from) * decayEase((roll.time() + s) / dur);
      const move = kind === "back" ? P.decay.endMove.back : P.decay.endMove.over;
      sound.slowing(dur + (kind === "plain" ? P.decay.landDelay : P.decay.nearHold + move.duration + P.decay.landAfterNear), kind === "plain" ? 0 : dur);
    }
    /** it turns no more: in `lightIn` s its prize lights up */
    function stands(lightIn: number): void {
      sound.stands(lightIn);
      gsap.delayedCall(lightIn, land);
    }

    function land(): void {
      stop();
      sound.land();
      S.omega = 0;
      S.blur = 0;
      S.spinning = false;
      gsap.to(S, { tense: 0, ...P.land.tense });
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
    gsap.to(S, { glow: 0, pop: 0, ...P.settleBack.dim });
    gsap.to(S, { theta: Math.round(S.theta / step) * step, ...P.settleBack.turn, onComplete: () => {
      S.mode = "idle";
      S.lamps = "idle";
      S.win = -1;
      S.taken = false;
      resolve();
    } });
  });
}

// ONE SPIN, played the same wherever there is a wheel: the game on the home and the secret room (owner 2026-12-14:
// "точно такое же, как основное колесо, просто визуал другой"). The camera lunges in and springs to rest, and only
// then the turbo's bar rises (it says «УДАЧИ!» again while the wheel settles); taps pump the turbo through its stages
// to its salute (the bar bursts, the sun of rays behind the wheel, the screen's edges, the wheel springing at the hit
// and as it cools), the landed prize glows and pops while the others dim; a miss stays quiet and
// its box stays in its cell (its window drops a box of its own). The scene only says where things are on its screen.
import gsap from "gsap";
import type { Container } from "pixi.js";
import type { Prize } from "../../design/catalog";
import { ease } from "../../design/tokens";
import { playLook } from "../../design/parts/play";
import { turboLook } from "../../design/parts/turbo";
import { sparks, type Emitter } from "../../fx/particles";
import { runSpin, type Spin } from "./spin";
import type { TapHint } from "./play";
import type { TurboFx } from "./turbo";
import type { WheelView } from "./view";

const R = playLook.round;

/** Where the scene shows things: the wheel's centre and the TURBO word's place on the screen, the screen's width, and
 *  the UI layer the salute shakes. */
export interface RoundStage {
  hub(): { x: number; y: number };
  burst(): { x: number; y: number };
  width(): number;
  ui: Container;
}

/** The turbo of this wheel: the wheel springs at its hit and when it cools. Its `back` (rays and fireworks) goes under
 *  the wheel, its `edges` under the UI, its `streaks` into the wheel's root, its `screen` over everything: the scene
 *  puts them where they belong. */
export function wireTurbo(turbo: TurboFx, wheel: WheelView): void {
  turbo.onHit = () => wheel.press(turboLook.salute.press);
  turbo.onCool = () => wheel.press(turboLook.salute.cool.press);
}

/** Starts the spin to `index` (the prize is decided already): `flick` is the speed of a throw that started it. */
export function startSpin(wheel: WheelView, turbo: TurboFx, tapHint: TapHint, fx: Emitter, front: Emitter, st: RoundStage, index: number, flick: number): Spin {
  let fired = false, cruising = false, settled = false;
  const F = R.fx;
  // the turbo's pictures go up now, but the bar itself rises only once the camera has come in AND the cruise has begun
  // (owner 2026-12-15: «появление снизу кнопки турбо должно быть после приближения к колесу»): the later of the two
  const bar = (): void => {
    if (cruising && settled) turbo.show(true);
  };
  turbo.luck(false);
  tapHint.start(performance.now() / 1000);
  return runSpin(wheel.S, wheel.g.n, index, {
    onSecond: () => {
      const p = st.hub();
      sparks(fx, p.x, p.y - F.secondLift * wheel.root.scale.y, F.secondCount, 1);
    },
    onPhase: (ph) => {
      if (ph === "cruise") {
        cruising = true;
        bar();
      }
      if (ph === "settle" && !fired) turbo.luck();
      tapHint.cruise(ph === "cruise");
    },
    onCamera: () => {
      settled = true;
      bar();
    },
    onTap: () => tapHint.tapped(performance.now() / 1000),
    onStage: (s) => {
      turbo.setStage(s);
      const b = turbo.meter.getBounds();
      sparks(fx, b.x + F.stageInset, b.y + b.height / 2, F.stageCount, F.stageSpeed);
      sparks(fx, b.x + b.width - F.stageInset, b.y + b.height / 2, F.stageCount, F.stageSpeed);
    },
    onTurbo: () => {
      fired = true;
      tapHint.turboOn();
      const p = st.burst();
      turbo.burst(fx, front, st.width(), st.ui, p.x, p.y);
    },
  }, flick);
}

/** The wheel has stopped on `index`: the winner glows and the others dim; a won prize pops with sparks at `at` (its
 *  place on the screen), a miss stays quiet. Resolves when the window may open. */
export async function land(wheel: WheelView, index: number, prize: Prize, fx: Emitter, at: { x: number; y: number }): Promise<void> {
  const S = wheel.S, P = R.prize;
  const miss = prize.kind === "empty";
  S.win = index;
  S.winT = performance.now() / 1000;
  S.mode = miss ? "idle" : "win";
  S.lamps = miss ? "idle" : "win";
  gsap.to(S, { glow: P.glow.to, duration: P.glow.duration, ease: ease.out });
  gsap.to(S, { dim: P.dim.to, duration: P.dim.duration, ease: ease.wave });
  if (!miss) {
    gsap.fromTo(S, { pop: 0 }, { pop: P.pop.to, duration: P.pop.duration, ease: P.pop.ease });
    sparks(fx, at.x, at.y, P.sparks.count, P.sparks.speed);
  }
  await new Promise((res) => gsap.delayedCall(miss ? P.waitMiss : P.waitWin, res));
}

/** The window opens: a prize flies out of its cell; a miss's window drops its own box, so its cell keeps the one it has. */
export function take(wheel: WheelView, prize: Prize): void {
  wheel.S.taken = prize.kind !== "empty";
}

/** The window closed: the prize is back in its cell at once (popped up, it settles with the wheel), never an empty cell
 *  while the wheel comes back (owner 2026-12-14). */
export function giveBack(wheel: WheelView): void {
  wheel.S.taken = false;
}

/** A haptic tick for each sector edge the pointer passes above this speed. */
export const tickFast = (speed: number): boolean => speed > R.tick;

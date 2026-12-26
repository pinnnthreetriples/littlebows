// The sound of one spin: the wind that flies round the head, a click for each peg, the player's taps.
// The clicks follow the wheel's own timetable, not the frames: every frame asks where the wheel WILL be (`ahead`) and gives the clicks
// of the next moments their exact times, so they stay even on a slow phone and are heard as the peg meets the pointer.
import { mixer, playback as K } from "../design/parts/audioGraph";
import { wheelLook } from "../design/parts/wheel";
import { clamp01, lerp } from "../fx/curves";
import type { Engine, Sfx } from "./engine";

const W = K.wheel;
const PEGS: Sfx[] = ["tongue0", "tongue1", "tongue2", "tongue3", "tongue4"];
const TAPS: Sfx[] = ["tap0", "tap1", "tap2"];
const HALVINGS = 10;
/** the pointer's tremble on a border, s */
const SHAKE = (Math.PI * 2) / wheelLook.draw.update.k9;
/** a slow wheel's peg first bends the pointer and lets it go only this much of a sector later (games/wheel/view.ts): that is the click */
const BENDS = wheelLook.draw.update.k14, SLOW = wheelLook.draw.update.k15;

/** what the sound reads of the wheel */
export interface SpinState { theta: number; omega: number; energy: number }
export interface SpinSound {
  /** every frame of the spin */
  step(dt: number): void;
  /** the wheel starts; the camera is there in `peak` s */
  launch(peak: number): void;
  /** the wheel begins to roll out: the prize lights up in `lightIn` s; `nearIn`: before that it stops on a border in so many (0: it does not) */
  slowing(lightIn: number, nearIn: number): void;
  /** a tap was taken; `stage`: the meter's new stage with it (0: the same); `turboIn`: the turbo's blow comes in so many seconds */
  tap(stage: number, turboIn?: number): void;
  /** it turns no more: its prize lights up in `lightIn` s */
  stands(lightIn: number): void;
  land(): void;
}

/** The peg last passed at an angle (view.ts counts its ticks the same way). */
export const pegAt = (theta: number, step: number): number => Math.floor(theta / step - 0.5);

/** When (s from now, within `span`) the wheel meets the border `edge` (an angle) on its way `ahead`, which goes one way in that time. */
export function meets(ahead: (s: number) => number, edge: number, span: number): number {
  let a = 0, b = span;
  const up = ahead(span) > ahead(0);
  for (let i = 0; i < HALVINGS; i++) {
    const m = (a + b) / 2;
    if (ahead(m) > edge === up) b = m;
    else a = m;
  }
  return b;
}

export function makeSpin(E: Engine, S: SpinState, n: number, ahead: (s: number) => number): SpinSound {
  const pegStep = (Math.PI * 2) / n;
  const wind = E.wind(), axle = E.wind("axle"), bearing = mixer.wheel;
  let peg = -1;
  let passed = pegAt(S.theta, pegStep), clicks = 0, taps = 0, turn = 0, hot = false, last = false, hushed = false, lightLeft = 0, was = 1;
  /** how far the wind steps back for a blow (0: not at all), and how long it stays so and the plain taps are silent: the turbo's */
  let back = 0, held = 0, nearLeft = 0;
  return {
    step(dt) {
      const k = clamp01(Math.abs(S.omega) / W.full);
      // the clicks up to `span` from now: each once, in its turn
      // (only the way it turns: a guess ahead that came out a little short must not click back)
      const span = E.latency + W.peg.ahead, then = ahead(span), moves = then - ahead(0), way = moves > 0 ? 1 : -1;
      const lets = way > 0 && moves <= SLOW * span ? BENDS : 0, to = pegAt(then - lets * pegStep, pegStep);
      // turned back over a peg that still bends the pointer: that one lets it go now
      if (way < 0 && was > 0) passed = Math.max(passed, pegAt(S.theta, pegStep));
      if (moves) was = way;
      // (moved on at once by many pegs: nothing to click)
      if (Math.abs(to - passed) > W.peg.jump) {
        passed = to;
        return;
      }
      const end = last ? 1 - clamp01(Math.abs(S.omega) / W.last.below) : 0;
      while ((to - passed) * way > 0) {
        const edge = ((way > 0 ? passed + 1 + lets : passed) + 0.5) * pegStep;
        passed += way;
        peg = (peg + 1 + Math.floor(Math.random() * (PEGS.length - (peg < 0 ? 0 : 1)))) % PEGS.length;
        clicks++;
        E.play(PEGS[peg], meets(ahead, edge, span), lerp(lerp(W.peg.slow, W.peg.fast, Math.sqrt(k)), W.last.level, end), lerp(1, W.last.rate, end), Math.sin(clicks) * W.peg.sweep * k);
      }
      if (last && !hushed && (lightLeft -= dt) < W.still) {
        hushed = true;
        E.under("still");
      }
      const N = W.near;
      if (nearLeft > 0 && (nearLeft -= dt) <= E.latency + N.ahead) {
        for (let i = 0; i < N.clicks; i++) {
          peg = (peg + 1) % PEGS.length;
          clicks++;
          E.play(PEGS[peg], nearLeft + N.first + i * SHAKE, N.level + i * N.louder, N.rate);
        }
        nearLeft = 0;
      }
      const D = W.wind, e = hot ? 1 : S.energy;
      if (held > 0) held -= dt;
      else back *= Math.exp(-dt / D.back.over);
      turn += dt * Math.PI * 2 * (hot ? D.turbo : lerp(D.turns[0], D.turns[1], e));
      axle.set(bearing.axle * Math.sqrt(k) * (1 - back * bearing.inertia), bearing.low + k * bearing.lift, bearing.dark + k * bearing.open, 0);
      wind.set(D.level * (1 - back) * k ** D.power * (1 + D.near * Math.cos(turn)), lerp(D.rate[0], D.rate[1], (k + e) / 2), D.bright[0] * (D.bright[1] / D.bright[0]) ** ((k + e) / 2), turn);
    },
    launch(peak) {
      E.under("spin");
      E.play("launch", peak);
    },
    slowing(lightIn, nearIn) {
      hot = false;
      last = true;
      lightLeft = lightIn;
      nearLeft = nearIn;
      E.under("bed");
    },
    tap(stage, turboIn) {
      const D = W.wind;
      // one blow a tap: the one that fills the stage or the meter says only that
      if (turboIn !== undefined) {
        hot = true;
        back = D.back.turbo;
        held = turboIn + D.back.held;
        E.play("turbo", turboIn);
        return;
      }
      if (held > 0) return;
      back = D.back.tap;
      if (stage) E.play(stage > 1 ? "stage2" : "stage1");
      else {
        const T = W.tap, e = hot ? 1 : S.energy, s = e >= 1 ? 2 : Math.floor(e * TAPS.length);
        E.play(TAPS[s], 0, lerp(T.level[0], T.level[1], e) * (hot ? T.hot : 1), lerp(T.rate[0], T.rate[1], e), taps++ % 2 ? T.side : -T.side);
      }
    },
    stands: (lightIn) => {
      E.play("latch2", Math.max(lightIn, E.earliest) + bearing.release, bearing.final);
      E.play("stop", lightIn, bearing.return);
    },
    land: () => {
      wind.stop();
      axle.stop();
    },
  };
}

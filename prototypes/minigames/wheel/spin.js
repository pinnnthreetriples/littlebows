// The spin: launch, the camera move in, cruise at speed, then settle into a long decay that stops exactly on the prize
// chosen before the spin (sometimes hanging on a divider first). land.js takes over when the wheel stops.
import { D, E } from "../ds/tokens.js";
import { gsap, REDUCED } from "../ds/env.js";
import { sfx, hap } from "../ds/fx.js";
import { CX, STEP, DECAY, DECAY_T, BASE, ZOOM_AT, PRIZES, prizeAt, randomPrize } from "./config.js";
import { S, BULBS, btn, go, hintEl } from "./state.js";
import { setBtn } from "./bar.js";
import { STAGE } from "./turbo.js";
import { pay, refuse, payStars } from "./wallet.js";
import { land } from "./land.js";
import { REAL, ROOM_REAL } from "./config.js";
import { play, roomSpin } from "../net/live.js";
import { settled } from "./guard.js";
import { prepare } from "./chest.js";

// the decay curve: exponential, with a soft stop at the very end; tabulated once
const EASE = (() => {
  const n = 1200,
    v = [0];
  let sum = 0;
  for (let i = 1; i <= n; i++) {
    const t = (i - 0.5) / n;
    sum += Math.exp(-DECAY * t) * Math.pow(Math.min(1, (1 - t) / 0.1), 0.6);
    v.push(sum);
  }
  return (p) => {
    const f = Math.max(0, Math.min(1, p)) * n,
      i = Math.min(n - 1, Math.floor(f));
    return (v[i] + (v[i + 1] - v[i]) * (f - i)) / sum;
  };
})();
const SLOPE = EASE(0.001) / 0.001; // start speed of the decay, per unit of progress

// on the real server the prize is not ours to choose: the server draws it (the key too is its to take), and only then does the wheel start
let asking = false;
export function spin(prize, flick = 0) {
  if (!(REAL || ROOM_REAL) || S.spinning) return start(prize, flick);
  if (asking) return;
  asking = true;
  (ROOM_REAL ? roomSpin() : play(payStars() ? "stars" : undefined))
    .then((res) => {
      S.won = res;
      start(res.index, flick);
    })
    .catch((e) => refuse(e))
    .finally(() => (asking = false));
}
// the sheet «хватает» over the wheel: its row for one try asks for a spin paid with stars
addEventListener("message", (e) => {
  if (e.origin === location.origin && e.data === "almost-spin" && !S.spinning && settled()) spin(randomPrize());
});
// flick = the speed of the throw when the spin starts from a swipe
function start(prize, flick = 0) {
  if (S.spinning) {
    if (S.phase === "return") S.queued = prize;
    return;
  }
  if (!pay()) return;
  S.spinning = true;
  S.prize = prize;
  S.spins++;
  sfx.unlock();
  S.mode = "spin";
  S.spinT = S.t;
  S.boost = 0;
  S.energy = 0;
  S.turbo = false;
  S.popped = false;
  gsap.killTweensOf(S, "hubIn");
  S.hubIn = 0;
  S.stage = 0;
  S.warp = 0;
  S.taps = 0;
  S.lastTap = S.t;
  S.vel = 0;
  setBtn("УДАЧИ!", "off");
  go.classList.add("out");
  gsap.set(btn, { clearProps: "opacity" });
  if (REDUCED) {
    prepare(PRIZES[prize]);
    let I = Math.ceil(S.theta / STEP) + 6;
    while (prizeAt(I) !== prize) I++;
    S.phase = "decay";
    gsap.to(S, { z: 1, duration: D.medium4, ease: E.wave });
    gsap.to(S, { theta: I * STEP, duration: D.loop1, ease: E.out, onComplete: () => land(I, spin) });
    return;
  }
  S.phase = "launch";
  gsap.to(S, {
    theta: S.theta + (flick ? flick * 0.1 : -0.18),
    duration: flick ? 0.1 : 0.38,
    ease: flick ? E.linear : E.out,
    onComplete: () => {
      S.phase = "cruise";
      S.cruiseT = S.t;
      S.evT = S.t;
      setBtn(STAGE[0], "meter s0");
      sfx.launch();
      hap("heavy");
      for (const b of BULBS) b.lv = 1;
      S.fx = CX;
      S.fy = 250;
      gsap.fromTo(S, { punch: 0.04 }, { punch: 0, duration: D.long1, ease: E.spring, overwrite: "auto" });
      gsap.fromTo(S, { vel: Math.min(BASE, flick) }, { vel: BASE, duration: D.xlong2, ease: E.in });
    },
  });
  // CAMERA: a small breath back first, then a long weighted move in that runs a hair past and settles
  gsap
    .timeline({ delay: ZOOM_AT })
    .to(S, { z: -0.035, duration: D.medium1, ease: E.wave })
    .to(S, { z: 1.014, duration: D.xlong3, ease: E.inOut })
    .to(S, { z: 1, duration: D.long1, ease: E.wave });
}

// cruise is over: the extra speed bleeds off, then the decay starts from exactly the speed the wheel has
export function settle() {
  S.phase = "settle";
  hintEl.classList.remove("on");
  // turbo is over: the streaks cool off while the meter drains back down (the button keeps its state until the drain is done)
  S.turbo = false;
  gsap.to(S, { heat: 0, duration: D.xlong2, ease: E.inOut, overwrite: "auto" });
  gsap.to(S, { warp: 0, shake: 0, duration: D.xlong1, ease: E.out });
  gsap.to(S, {
    boost: 0,
    duration: D.long3,
    ease: E.out,
    onComplete: () => {
      const want = (S.vel * DECAY_T) / SLOPE,
        r = Math.random(),
        off = (r < 0.25 ? 0.4 + Math.random() * 0.06 : r < 0.45 ? -0.3 + Math.random() * 0.05 : -0.2 + Math.random() * 0.5) * STEP;
      let I = Math.ceil((S.theta + want) / STEP) - 5;
      while (prizeAt(I) !== S.prize) I++;
      const target = I * STEP + off,
        dur = ((target - S.theta) * SLOPE) / S.vel;
      S.phase = "decay";
      S.boost = 0;
      gsap.delayedCall(2, () => S.phase === "decay" && prepare(PRIZES[S.prize])); // the prize is known: its chest page loads while the wheel slows down, not at the first frames of it
      setBtn("УДАЧИ!", "off");
      const tl = (S.tl = gsap.timeline()),
        back = r < 0.25,
        over = !back && r < 0.45;
      if (back || over) {
        // hang on the divider: the pointer trembles, then the wheel slips back (missed the next prize) or falls over (just made it)
        const edge = I * STEP + (back ? 0.52 : -0.53) * STEP,
          rest = I * STEP + (back ? 0.36 : -0.3) * STEP;
        tl.to(S, { theta: edge, duration: ((edge - S.theta) * SLOPE) / S.vel, ease: EASE })
          .call(() => {
            S.tremble = back ? 0.08 : 0.02;
            sfx.near();
            hap("rigid");
          })
          .to({}, { duration: D.long2 })
          .call(() => {
            S.tremble = 0;
          })
          .to(S, { theta: rest, duration: back ? 0.55 : 0.6, ease: back ? E.out : E.pop })
          .to({}, { duration: D.long1 })
          .call(() => land(I, spin));
      } else
        tl.to(S, { theta: target, duration: dur, ease: EASE })
          .to({}, { duration: D.long4 })
          .call(() => land(I, spin));
    },
  });
}

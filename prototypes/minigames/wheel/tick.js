// The per-frame logic (GSAP ticker): idle sway and fireworks, the cruise and the turbo meter's drain, the pointer's
// physics over the pegs, tick sounds, the lamps, and the at-most-60-a-second painting of both canvases.
import { REDUCED, TAU, mod, smooth } from "../ds/env.js";
import { TURBO } from "../ds/shows.js";
import { sfx, hap } from "../ds/fx.js";
import { CX, STEP, N, CONTACT, CRUISE } from "./config.js";
import { S, LIT, BULBS, ROOT, COVER, hand, btn, hintEl, sparks, win } from "./state.js";
import { drawFrame } from "./frame.js";
import { drawFx, idleFirework } from "./fx-canvas.js";
import { setBtn } from "./bar.js";
import { STAGE, stageOf } from "./turbo.js";
import { settle } from "./spin.js";
import { aimHint, hintLoop, swipeLoop } from "./hints.js";
import { goLoop } from "./wallet.js";
import { painted } from "../ds/meter.js";

// Inside the home screen (html.home, until the game opens) the wheel is a small picture that is only looked at: no firework nobody can see,
// and the canvases are painted 30 times a second, not 60. The state still moves on every tick, so the motion is as fast as ever.
// The class is read once and again when it changes (the home page takes it off from outside when the game opens).
let homeMode = ROOT.contains("home");
new MutationObserver(() => (homeMode = ROOT.contains("home"))).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ["class"],
});
let drawnAt = -1,
  fxDt = 0,
  fingerAt = -9, // S.t of the last finger on the stage (any press, or a move with a button down)
  zAt = -9, // S.t when the camera last moved
  zSeen = 0;
for (const e of ["pointerdown", "pointermove"])
  addEventListener(e, (ev) => (e === "pointerdown" || ev.buttons) && (fingerAt = S.t), { capture: true, passive: true });

// Is the opened game's wheel standing still (nothing but the idle sway, the lamps and a firework)? Then 30 paintings a second show the same as 60.
// Anything that moves fast says no at once: a spin or its landing and return, the camera or the pedestal still moving, the game's entrance,
// a finger down or lifted less than 1.5 s ago, the win window, the heat of the turbo not yet cooled, the flash of a landing.
const calm = () =>
  !S.spinning &&
  S.mode === "idle" &&
  S.phase === "" &&
  S.ped > 0.99 &&
  S.flash < 0.01 &&
  S.heat < 0.01 &&
  !hand.drag &&
  !hand.grab &&
  !ROOT.contains("enter") &&
  !win.open() &&
  S.t - fingerAt > 1.5 &&
  S.t - S.lastTap > 1.5 &&
  S.t - zAt > 0.3;
export function tick(time, deltaMs) {
  const dt = Math.min(0.05, deltaMs / 1000);
  S.t += dt;
  if (S.z !== zSeen) {
    zSeen = S.z;
    zAt = S.t;
  }
  swipeLoop();
  if (S.mode === "idle" && !REDUCED && !S.spinning && !hand.grab) {
    S.idleT += dt;
    S.theta = S.base + 0.07 * Math.sin(S.idleT * 1.96);
    if (S.t > S.twT) {
      S.ptrV = -5;
      S.twT = S.t + 5 + Math.random() * 2;
    }
    if (S.t > S.fwT) {
      S.fwT = S.t + 1.6 + Math.random() * 1.6;
      if (!homeMode) idleFirework();
    }
  }
  if (S.phase === "cruise" || S.phase === "settle") cruise(dt);
  // ENERGY METER: the shown level glides to the real one (fast up, softer down) and drains right out when the cruise ends.
  // --e is the far end of the rounded nose: at full it runs past the glass, so the fill reaches the very end of the pill.
  // --h is the heat (0..1, grows late): the fill, the lamps and the word warm up with it.
  const eT = S.phase === "cruise" ? S.energy : -0.2;
  S.eVis += (eT - S.eVis) * Math.min(1, dt * (REDUCED ? 60 : eT > S.eVis ? 14 : 4.5));
  if (Math.abs(S.eVis - S.eShown) > 0.0004) {
    S.eShown = S.eVis;
    const h = Math.max(0, Math.min(1, S.eVis));
    btn.style.setProperty("--e", `${(14 + S.eVis * 92).toFixed(2)}%`);
    btn.style.setProperty("--h", (h * h).toFixed(3));
  }
  const step = S.theta - S.prev;
  S.omega = step / dt;
  S.blur += (Math.abs(step) - S.blur) * Math.min(1, dt * 10);
  // the sector under the pointer lights with the tension; the light is spread by distance and eased per slot, so it slides
  for (let k = 0; k < N; k++) {
    const d = Math.abs(mod(k * STEP - S.theta + Math.PI, TAU) - Math.PI) / STEP,
      want = S.mode === "spin" && S.win === null ? 0.6 * S.tense * smooth(1, 0, d) : 0;
    LIT[k] += (want - LIT[k]) * Math.min(1, dt * (want > LIT[k] ? 9 : 5));
  }
  pointer(dt, step);
  const want = S.phase === "decay" ? Math.max(0, Math.min(1, 1 - Math.abs(S.omega) / 1.1)) : 0;
  S.tense += (want - S.tense) * Math.min(1, dt * (want ? 1.6 : 7));
  S.chase += Math.max(2.5, Math.abs(S.omega) * 2.2) * dt;
  lamps(dt);
  // nothing of the stage shows while the win window's dark lies over it or the chest scene covers the page: the state runs on, nothing is drawn
  const hid = COVER.chest || win.covers();
  if (hid !== COVER.on) {
    COVER.on = hid;
    ROOT.toggle("under", hid);
  }
  // the canvases are painted at most 60 times a second (30 inside the home screen and while the wheel stands still): on a 120 Hz screen every second frame only moves the state on
  // (the picture a 60 Hz phone shows, half the painting). The fx particles get the time of the frames they skipped.
  fxDt = hid ? 0 : fxDt + dt;
  hintLoop();
  goLoop();
  const gap = homeMode || calm() ? 1 / 30 : 1 / 60;
  if (!hid && (time - drawnAt >= gap - 0.0025 || time < drawnAt)) {
    drawnAt = time - drawnAt > 2 * gap || time < drawnAt ? time : drawnAt + gap;
    drawFrame(step);
    drawFx(fxDt);
    fxDt = 0;
    painted(); // the hidden meter counts real paints
  }
}

// cruise and settle: the tap boost bleeds off, the meter drains when the taps stop, the heat follows the meter
function cruise(dt) {
  S.boost -= S.boost * Math.min(1, dt * (S.t - S.turboT < 1.7 ? 0 : 1.5));
  S.energy = Math.max(0, S.energy - dt * (S.turbo || S.t - S.lastTap < 0.45 ? 0 : 0.1));
  if (!S.turbo && S.phase === "cruise") {
    S.heat += (Math.max(0, S.energy - TURBO.stages[0]) * 0.7 - S.heat) * Math.min(1, dt * 6);
    const st = stageOf();
    if (st < S.stage) {
      S.stage = st;
      setBtn(STAGE[st], `meter s${st}`);
    }
  }
  S.theta += (S.vel + S.boost) * dt;
  if (S.phase === "cruise" && S.t - S.evT > 1) {
    S.evT = S.t;
    sparks(CX, 122, 8, 1);
    if (S.turbo && !REDUCED) sparks(CX + (Math.random() - 0.5) * 220, 600, 6, 0.7);
    for (const b of BULBS) b.lv = 1;
  }
  if (S.phase === "cruise" && S.t - S.cruiseT > CRUISE) settle();
  if (S.phase === "cruise" && !S.turbo && !hintEl.classList.contains("on") && S.z > 0.97 && S.t - S.lastTap > 1.6) {
    hintEl.classList.add("on");
    aimHint();
  }
}

// a divider passing the pointer: tick sound, haptics, the pointer kicked; then the pointer's own spring
function pointer(dt, step) {
  const crossed = Math.floor(S.theta / STEP - 0.5) !== Math.floor(S.prev / STEP - 0.5),
    fast = Math.abs(S.omega) > 2.4;
  if (crossed && S.mode === "spin") {
    if (S.t - S.sndT > 0.05) {
      S.sndT = S.t;
      sfx.tick(Math.min(1, Math.abs(S.omega) / 14));
    }
    if (S.phase === "decay") {
      hap("select");
      if (S.tense > 0.45) sfx.drum(S.tense);
    }
  }
  if (crossed) {
    S.tickT = S.t;
    if (fast) {
      S.ptr = -Math.min(0.5, 0.2 + Math.abs(S.omega) * 0.03) * Math.sign(step);
      S.ptrV = 0;
    }
  }
  S.prev = S.theta;
  const u = mod(S.theta / STEP - 0.5, 1);
  if (!fast && step > 0 && u < CONTACT) {
    S.ptr += ((u / CONTACT) * 0.46 - S.ptr) * Math.min(1, dt * 40);
    S.ptrV = 0;
  } else {
    const soft = fast ? 17 : 8;
    S.ptrV += (-300 * S.ptr - soft * S.ptrV) * dt;
    S.ptr += S.ptrV * dt;
  }
  if (S.tremble) S.ptr = S.tremble + 0.035 * Math.sin(S.t * 75);
}

function lamps(dt) {
  for (const b of BULBS) {
    let to;
    // turbo instant: a racing light runs round the rim three times; win: a quick running wave, then a calm alternating chase (no hard strobe)
    if (S.t - S.turboT < 0.9) to = 0.12 + 0.88 * Math.pow(0.5 + 0.5 * Math.cos((S.t - S.turboT) * 21 - b.k * 0.628), 6);
    else if (S.mode === "win") {
      const w = S.t - S.winT;
      to =
        w < 1.3
          ? 0.2 + 0.8 * Math.pow(0.5 + 0.5 * Math.cos(w * 12 - b.k * 0.42), 3)
          : 0.2 + 0.8 * Math.pow(0.5 + 0.5 * Math.cos(S.t * 3.2 + (b.k * Math.PI) / 2), 2);
    } else if (S.mode === "spin")
      to =
        (0.3 + 0.7 * Math.pow(0.5 + 0.5 * Math.cos(b.k * 2.0944 + S.chase), 3)) * (1 - S.tense) +
        S.tense * (Math.min(b.k, 29 - b.k) <= 1 ? 0.3 + 0.7 * Math.exp(-(S.t - S.tickT) * 4.5) : 0.03);
    else {
      const head = S.t * 8.5,
        d1 = mod(head - b.k, 30),
        d2 = mod(head + 15 - b.k, 30);
      to = Math.min(1, 0.2 + 0.1 * Math.sin(S.t * 1.3 + b.k * 0.42) + Math.exp(-d1 / 3.2) + 0.8 * Math.exp(-d2 / 3.2));
    }
    b.lv += (to - b.lv) * Math.min(1, dt * 22);
  }
}

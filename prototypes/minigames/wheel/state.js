// What every part of the wheel page shares: the page elements, the two canvases and their sizing, the one mutable
// state object S, the rim lamps, the tap rings, the particle engine, the win window and the text maker.
import { DPR, TDPR, REDUCED } from "../ds/env.js";
import { makeText } from "../ds/text.js";
import { makeParticles } from "../ds/particles.js";
import * as fly from "../ds/particles.js";
import { makeWin } from "../win.js";
import { art } from "./art.js";
import { W, H, CX, CY, HOME, RB, BSTEP, SLOTS, K_PHONE } from "./config.js";

export const ROOT = document.documentElement.classList;
const wheelCv = document.getElementById("wheel"),
  fxCv = document.getElementById("fx");
export const wrap = document.getElementById("wrap"),
  btn = document.getElementById("spin"),
  go = document.getElementById("go"),
  stageEl = document.getElementById("stage"),
  hintEl = document.querySelector(".hint"),
  btnText = btn.querySelector("span"),
  vigEl = document.querySelector(".vig"),
  hazeEl = document.querySelector(".haze"),
  burstEl = document.querySelector(".burst");
wheelCv.width = W * DPR;
wheelCv.height = H * DPR;

// The view: K0 = idle size of the wheel; camK, camY = the camera this frame (drawFrame).
// On a window wider than the stage the zoomed wheel must not be cut at the stage's sides: the wheel canvas grows by PX
// on each side to cover the whole window. The fx canvas covers the whole window too, PX to the sides and PY up and down,
// so a flash, a streak or a flying coin is never cut at the edge of the stage.
export const V = { PX: 0, PY: 0, K0: K_PHONE, camK: 1, camY: CY };
const sizeFx = (px, py) => {
  if (px === V.PX && py === V.PY && fxCv.width === (W + 2 * px) * DPR) return;
  V.PY = py;
  fxCv.width = (W + 2 * px) * DPR;
  fxCv.height = (H + 2 * py) * DPR;
  fxCv.style.cssText = `left:${-px}px;top:${-py}px;width:${W + 2 * px}px;height:${H + 2 * py}px`;
  stageEl.style.setProperty("--py", `${py}px`);
};
const sizeWheel = () => {
  // where stage-fit.js has put the stage: what is left of the window beside it, in the stage's own pixels
  const r = stageEl.getBoundingClientRect(),
    s = r.width / W || 1,
    px = Math.min(520, Math.max(0, Math.ceil(r.left / s))),
    py = Math.min(520, Math.max(0, Math.ceil(Math.max(r.top, innerHeight - r.bottom) / s)));
  V.K0 = Math.min(0.56, K_PHONE * (1 + (2 * px) / W));
  stageEl.style.setProperty("--gk", (V.K0 / K_PHONE).toFixed(4));
  sizeFx(px, py);
  if (px === V.PX && wheelCv.width === (W + 2 * V.PX) * DPR) return;
  V.PX = px;
  wheelCv.width = (W + 2 * V.PX) * DPR;
  wheelCv.style.left = `${-V.PX}px`;
  wheelCv.style.width = `${W + 2 * V.PX}px`;
  // the layers above the wheel (tension vignette) widen with it; beside the phone-wide column, where the glow under the
  // wheel does not reach, the wheel fades out before its drawn half ends
  stageEl.style.setProperty("--px", `${V.PX}px`);
};
sizeWheel();
addEventListener("resize", sizeWheel);
export const ctx = wheelCv.getContext("2d"),
  fxc = fxCv.getContext("2d");

export const S = {
  ped: HOME ? 0 : 1,
  theta: 0,
  prev: 0,
  omega: 0,
  mode: "idle",
  t: 0,
  ptr: 0,
  ptrV: 0,
  chase: 0,
  win: null,
  dim: 0,
  glow: 0,
  z: 0,
  zPrev: -1,
  hubIn: 0, // turbo: how far the hub has come out in the place of the burst bar
  tense: 0,
  punch: 0,
  flash: 0,
  tickT: -9,
  spinT: 0,
  look: -1,
  phase: "",
  vel: 0,
  boost: 0,
  energy: 0,
  eShown: -1,
  turbo: false,
  turboT: -9,
  taps: 0,
  lastTap: -9,
  cruiseT: 0,
  prize: 0,
  spinning: false,
  base: 0,
  idleT: 0,
  pop: 0,
  tremble: 0,
  evT: 0,
  fwT: 1,
  spins: 0,
  sndT: -9,
  twT: 4,
  fx: CX,
  fy: 250,
  tl: null,
  eVis: -0.2,
  heat: 0,
  shake: 0,
  blur: 0,
  queued: null,
};
// light under the pointer, per slot, eased so it slides from sector to sector instead of jumping at each divider
export const LIT = new Float32Array(SLOTS);
// the 30 lamps on the rim; lv = how lit each one is now
export const BULBS = [];
for (let k = 0; k < 30; k++) {
  const a = (k + 0.5) * BSTEP;
  BULBS.push({ k, a, x: RB * Math.sin(a), y: -RB * Math.cos(a), lv: 0 });
}
// rings of light running off a tap or a landing, drawn on the fx canvas
export const rips = [];
// the finger: drag = where the last tap was; grab = the wheel held by the finger in the idle state (swipe to spin)
export const hand = { drag: null, grab: null };
// what covers the stage: the chest scene (chest) and whether the stage is hidden under it or the win window right now (on)
export const COVER = { chest: false, on: false };

export const ps = makeParticles({ bottom: H + 40 });
export const sparks = (x, y, n, power) => fly.sparks(ps, art, x, y, n, power),
  burst = (x, y) => fly.coinBurst(ps, art, x, y);
export const win = makeWin(document.getElementById("stage"), art, DPR, REDUCED, TDPR);
export const TX = makeText(TDPR);

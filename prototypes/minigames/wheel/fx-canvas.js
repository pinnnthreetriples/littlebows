// The fx canvas over the wheel: tap rings, super-speed lines, the flash of light, and the particles; plus the salvos this
// page throws into it (the idle firework in the sky corners, the burst of the turbo bar).
import { color } from "../ds/tokens.js";
import { DPR } from "../ds/env.js";
import { art } from "./art.js";
import { halo, ringS } from "./bake.js";
import { W, H, CX } from "./config.js";
import { S, V, fxc, rips, ps } from "./state.js";

// the canvas is larger than the stage by V.PX to the sides and V.PY up and down; its zero stays the stage's corner
const wipe = () => {
  fxc.setTransform(DPR, 0, 0, DPR, V.PX * DPR, V.PY * DPR);
  fxc.clearRect(-V.PX, -V.PY, W + 2 * V.PX, H + 2 * V.PY);
};
let fxEmpty = false; // the fx layer is already blank: nothing to clear, nothing to send to the screen again
export function drawFx(dt) {
  if (!rips.length && !(S.flash > 0.005) && !ps.size && !(S.warp > 0.005)) {
    if (!fxEmpty) {
      wipe();
      fxEmpty = true;
    }
    return;
  }
  fxEmpty = false;
  wipe();
  if (rips.length) {
    fxc.globalCompositeOperation = "lighter";
    for (let n = rips.length - 1; n >= 0; n--) {
      const r = rips[n];
      r.a += dt * (r.v || 2.6);
      if (r.a >= 1) {
        rips.splice(n, 1);
        continue;
      }
      if (r.a < 0) continue;
      const d = (40 + r.a * 150) * (r.k || 1);
      fxc.globalAlpha = (1 - r.a) * 0.9;
      fxc.drawImage(ringS, r.x - d / 2, r.y - d / 2, d, d);
    }
    fxc.globalAlpha = 1;
    fxc.globalCompositeOperation = "source-over";
  }
  if (S.warp > 0.005) {
    // SUPER SPEED: lines of light rush from the middle of the screen to its edges, the faster the further out
    fxc.globalCompositeOperation = "lighter";
    fxc.lineCap = "round";
    for (let k = 0; k < 52; k++) {
      const a = k * 2.399,
        ph = (S.t * (1.9 + (k % 5) * 0.22) + k * 0.37) % 1,
        r0 = 120 + ph * ph * 520,
        len = 50 + ph * 230,
        c = Math.cos(a),
        sn = Math.sin(a);
      fxc.globalAlpha = S.warp * Math.sin(Math.PI * ph);
      fxc.strokeStyle = k % 3 ? color("gold-1") : color("gold-8");
      fxc.lineWidth = 2 + (k % 4) * 1.7;
      fxc.beginPath();
      fxc.moveTo(CX + c * r0, 300 + sn * r0);
      fxc.lineTo(CX + c * (r0 + len), 300 + sn * (r0 + len));
      fxc.stroke();
    }
    fxc.globalAlpha = 1;
    fxc.globalCompositeOperation = "source-over";
  }
  if (S.flash > 0.005) {
    fxc.globalCompositeOperation = "lighter";
    fxc.globalAlpha = Math.min(1, S.flash);
    const d = 620;
    fxc.drawImage(halo, S.fx - d / 2, S.fy - d / 2, d, d);
    fxc.globalAlpha = 1;
    fxc.globalCompositeOperation = "source-over";
  }
  ps.step(dt);
  ps.draw(fxc, { dpr: DPR, ox: V.PX, oy: V.PY });
}

// FIREWORK in the sky corners: a rocket climbs with a sparkling trail, then bursts into a ring of stars, each trailed by
// two fading followers. Burst point and spread are kept so that every spark stays inside the stage.
export function idleFirework() {
  const left = Math.random() < 0.5,
    fx0 = left ? 80 + Math.random() * 26 : 284 + Math.random() * 26,
    fy0 = 80 + Math.random() * 24,
    up = 0.42;
  for (let i = 0; i < 7; i++)
    ps.add({
      fade: 3,
      x: fx0 + (left ? -8 : 8),
      y: fy0 + 70,
      vx: left ? 19 : -19,
      vy: -167,
      g: 0,
      rot: 0,
      vr: 0,
      flip: 0,
      vf: 0,
      s: i ? 9 - i : 16,
      img: i ? art.fx_glint : art.fx_star,
      life: up,
      delay: i * 0.035,
    });
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * 6.28 + Math.random() * 0.2,
      v = 42 + Math.random() * 14;
    for (let f = 0; f < 3; f++)
      ps.add({
        fade: 3,
        x: fx0,
        y: fy0,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        g: 40,
        rot: 0,
        vr: 0,
        flip: 0,
        vf: 0,
        s: f ? 9 - f * 2.5 : 11 + Math.random() * 8,
        img: i % 3 && !f ? art.fx_star : art.fx_glint,
        life: 0.8 + Math.random() * 0.3 - f * 0.1,
        delay: up + f * 0.05,
      });
  }
}

const CONF = ["c0", "c1", "c2", "c3", "c4", "c5"].map((k) => art[k]).filter(Boolean);
// the turbo bar bursts at (bx, by): its lamps, shards of light and stars fly apart, confetti cannons fire from both corners
export function barBurst(bx, by) {
  for (let i = 0; i < 38; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.7,
      v = 260 + Math.random() * 480,
      k = i % 3;
    ps.add({
      fade: 3,
      x: bx + (Math.random() - 0.5) * 300,
      y: by + (Math.random() - 0.5) * 40,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      g: 900,
      rot: Math.random() * 6,
      vr: (Math.random() - 0.5) * 10,
      flip: 0,
      vf: 0,
      s: k === 0 ? 20 : k === 1 ? 22 + Math.random() * 16 : 16 + Math.random() * 14,
      img: k === 0 ? art.bulb_on : k === 1 ? art.fx_glint : art.fx_star,
      life: 1.5 + Math.random() * 0.4,
      delay: 0,
    });
  }
  // confetti cannons from both lower corners, crossing over the wheel
  if (CONF.length)
    for (const side of [-1, 1])
      for (let i = 0; i < 26; i++) {
        const a = -Math.PI / 2 - side * (0.3 + Math.random() * 0.62),
          v = 430 + Math.random() * 430,
          im = CONF[i % CONF.length];
        ps.add({
          fade: 3,
          x: side < 0 ? -10 - V.PX : W + 10 + V.PX,
          y: 640 + Math.random() * 50,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          g: 330,
          rot: Math.random() * 6,
          vr: (Math.random() - 0.5) * 7,
          flip: Math.random() * 6,
          vf: 4 + Math.random() * 6,
          s: 26 + Math.random() * 16,
          img: im,
          life: 2.7,
          delay: Math.random() * 0.12,
        });
      }
}

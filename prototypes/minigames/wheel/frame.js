// One picture of the wheel canvas: camera, pedestal, sectors with motion blur, turbo streaks, idle beams, the hub, the rim
// with its lamps and studs, the tension beam, the pointer, and the CSS layers that follow the camera (haze, burst, shake).
import { color } from "../ds/tokens.js";
import { DPR, REDUCED, TAU, smooth } from "../ds/env.js";
import { art } from "./art.js";
import { HB, STUD, PP, fade, halo, seg, beam, wedge } from "./bake.js";
import { W, H, CX, CY, CY0, RS, RB, BSTEP, HUBK, WSP, SEGW, SEGH, SEGY, WGW, RO } from "./config.js";
import { S, V, ctx, BULBS, wrap, vigEl, hazeEl, burstEl } from "./state.js";
import { cam, putPart, drawSectors } from "./sectors.js";
import { drawPedestal } from "./pedestal.js";

const rimShade = ctx.createRadialGradient(0, 0, RO - 84, 0, 0, RO + 16);
for (const [r, al] of [
  [RO - 84, 0],
  [RO - 62, 0.3],
  [RO - 48, 0.72],
  [RO - 2, 0.72],
  [RO + 2, 0.4],
  [RO + 16, 0],
])
  rimShade.addColorStop((r - RO + 84) / 100, color("ink-5", al));

export function drawFrame(step) {
  V.camK = V.K0 + (1 - V.K0) * S.z;
  V.camY = CY0 + (CY - CY0) * S.z;
  const PX = V.PX;
  ctx.setTransform(DPR, 0, 0, DPR, PX * DPR, 0);
  ctx.clearRect(-PX, 0, W + 2 * PX, H);
  // everything that is skipped once the camera is in (S.z >= .98) fades out before that, so nothing pops
  const zc = Math.max(0, Math.min(1, S.z)),
    farA = 1 - smooth(0.8, 0.975, S.z);
  if (S.z < 0.98 && S.ped > 0.01) drawPedestal(zc);
  cam();
  ctx.fillStyle = color("red-9");
  ctx.beginPath();
  ctx.arc(0, 0, RS - 3, 0, 7);
  ctx.fill();
  // motion blur: the number of ghosts and their spacing follow a smoothed speed, and the newest ghost fades in by its fraction,
  // so the blur grows and melts continuously instead of jumping between layer counts from frame to frame (that read as blinking)
  const gf = REDUCED ? 0 : S.blur / 0.012,
    ghosts = Math.max(1, Math.min(14, Math.ceil(gf))),
    dir = Math.sign(step) || 1,
    gsp = (gf <= 14 ? 0.0084 : (0.7 * S.blur) / 14) * dir;
  for (let g = 0; g < ghosts; g++) drawSectors(S.theta - gsp * g, g ? (g === ghosts - 1 ? gf - g : 1) / (g + 1) : 1, g % 2 === 1);
  if (S.heat > 0.01 && !REDUCED) {
    // TURBO: streaks of hot light race round the face of the wheel, faster than the sectors, each with a bright head and a fading tail
    cam();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    for (let k = 0; k < 28; k++) {
      const r = 120 + ((k * 97) % 280),
        a0 = k * 2.39 - S.theta * (1.3 + (k % 3) * 0.18) - S.t * 1.2,
        len = 0.24 + (k % 4) * 0.08,
        gr = ctx.createConicGradient(a0, 0, 0);
      gr.addColorStop(0, k % 2 ? color("gold-1") : color("gold-6"));
      gr.addColorStop(len / TAU, color("orange-3", 0));
      gr.addColorStop(1, color("orange-3", 0));
      ctx.globalAlpha = S.heat * (0.7 + 0.3 * Math.sin(S.t * 5 + k * 1.7));
      ctx.strokeStyle = gr;
      ctx.lineWidth = 3 + (k % 3) * 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, r, a0, a0 + len);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  }
  const far = S.z < 0.98;
  if (far && !S.spinning && !REDUCED) {
    ctx.globalCompositeOperation = "lighter";
    for (const [sp, off, al] of [
      [WSP, 0, 0.3],
      [WSP, Math.PI, 0.2],
    ]) {
      cam();
      ctx.rotate(S.t * sp + off);
      ctx.globalAlpha = al;
      ctx.drawImage(wedge, -WGW / 2, -RS, WGW, RS);
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  }
  if (far) drawHub(1 - smooth(0.55, 0.95, S.z));
  if (zc > 0.005) {
    ctx.setTransform(DPR, 0, 0, DPR, PX * DPR, 0);
    ctx.globalCompositeOperation = "destination-out";
    ctx.globalAlpha = smooth(0, 1, zc);
    ctx.drawImage(fade, -PX, 0, W + 2 * PX, H);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  }
  // TURBO: the bar under the wheel has burst and the hub stands in the hole it left, over the faded bottom of the wheel
  if (S.hubIn > 0.01) drawHub(S.hubIn * smooth(0.55, 0.95, S.z), 0.72);
  drawRim(far, farA);
  // tension beam: under the pointer (it used to be added on top and washed the ruby out to pink)
  if (S.tense > 0.03) {
    ctx.setTransform(DPR, 0, 0, DPR, PX * DPR, 0);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.7 * S.tense * (0.86 + 0.14 * Math.sin(S.t * 9));
    ctx.drawImage(beam, CX - 110, 92, 220, 430);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    cam();
  }
  drawPointer(far, farA);
  ctx.setTransform(DPR, 0, 0, DPR, PX * DPR, 0);
  const zk = S.z + S.hubIn * 9;
  if (zk !== S.zPrev) {
    S.zPrev = zk;
    hazeEl.style.opacity = smooth(0.15, 1, zc) * (1 - 0.7 * S.hubIn);
    burstEl.style.transform = `translateY(${(1 - zc) * 52}px)`;
  }
  // TURBO shake: a short decaying jolt of the whole wheel on top of the punch scale
  const sh = S.shake,
    sx = sh * 7 * Math.sin(S.t * 83),
    sy = sh * 5 * Math.sin(S.t * 67 + 1.3),
    sc = 1 + 0.055 * S.tense + S.punch,
    look = sc + sx * 1e3 + sy * 1e6;
  if (look !== S.look) {
    S.look = look;
    wrap.style.transform = sh > 0.001 ? `translate(${sx.toFixed(2)}px,${sy.toFixed(2)}px) scale(${sc})` : `scale(${sc})`;
    vigEl.style.opacity = S.tense * 0.85;
  }
}

// k: the hub in the place of the burst bar is smaller, so all of it stands above the bottom edge of the stage
function drawHub(hubA, k = 1) {
  cam();
  ctx.globalCompositeOperation = "lighter";
  ctx.rotate(S.t * 0.52);
  ctx.globalAlpha = 0.42 * hubA;
  ctx.drawImage(halo, -170, -170, 340, 340);
  // HUB in layers: sunburst collar turns against the wheel, the bulb ring and the claws ride with it, the ruby floats and beats on every tick
  // as the camera comes in, the hub sinks back (shrinks a touch) and fades out before the bottom fade takes it
  cam();
  ctx.scale((1 - 0.12 * (1 - hubA)) * HUBK * k, (1 - 0.12 * (1 - hubA)) * HUBK * k);
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = hubA;
  const mv = REDUCED ? 0 : 1,
    beat = Math.exp(-Math.max(0, S.t - (S.tickT || -9)) * 9) * mv,
    br = Math.sin(S.t * 2.2) * mv;
  putPart(HB.sun, 0, 0, -S.theta * 0.5 + S.t * 0.22 * mv, 1 + 0.025 * br + 0.05 * beat);
  putPart(HB.ring, 0, 0, S.theta, 1);
  const rr = S.theta * 0.2 + 0.1 * Math.sin(S.t * 0.9) * mv,
    rs = 1 + 0.03 * Math.sin(S.t * 2.2 + 1) * mv + 0.08 * beat;
  putPart(HB.ruby, 0, 0, rr, rs);
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = hubA * (0.1 + 0.1 * Math.sin(S.t * 3.5) * mv + 0.45 * beat);
  putPart(HB.ruby, 0, 0, rr, rs);
  if (mv) {
    const gl = 60 * Math.pow(Math.max(0, Math.sin(S.t * 1.3)), 12);
    if (gl > 1) {
      ctx.globalAlpha = hubA;
      ctx.drawImage(art.fx_glint, -28 - gl / 2, -30 - gl / 2, gl, gl);
    }
  }
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = hubA;
  putPart(HB.prong, 0, 0, S.theta + Math.PI / 4, 1 + 0.02 * br - 0.03 * beat);
  ctx.globalAlpha = 1;
}

// the rim: its six segments, the 30 lamps, the ruby studs between them and the glints that wander round it
function drawRim(far, farA) {
  const PX = V.PX;
  // the shadow the rim casts on the glass and on the sky: one whole ring. (Baked into the six segments it doubled where
  // two of them meet and showed as a dark stroke across the glass.)
  cam();
  ctx.fillStyle = rimShade;
  ctx.beginPath();
  ctx.arc(0, 0, RO + 16, 0, TAU);
  ctx.arc(0, 0, RO - 84, 0, TAU, true);
  ctx.fill();
  for (let m = 0; m < 6; m++) {
    if (!far && !PX && m > 0 && m < 5) continue;
    cam();
    ctx.rotate((m * Math.PI) / 3);
    if (m % 2) ctx.scale(-1, 1);
    ctx.drawImage(seg, -SEGW / 2, -RO - SEGY, SEGW, SEGH);
  }
  cam();
  for (const b of BULBS) if (far || PX || (b.x * b.x < 62500 && b.y < 0)) ctx.drawImage(art.bulb_off, b.x - 39, b.y - 39, 78, 78);
  ctx.globalCompositeOperation = "lighter";
  for (const b of BULBS)
    if (b.lv > 0.01 && (far || PX || (b.x * b.x < 62500 && b.y < 0))) {
      ctx.globalAlpha = Math.min(1, b.lv);
      ctx.drawImage(art.bulb_on, b.x - 39, b.y - 39, 78, 78);
    }
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  // rim studs: a small ruby between every two lamps, each one flashing as a slow wave runs round against the lamps
  for (let k = 0; k < 30; k++) {
    const an = k * BSTEP,
      sx = RB * Math.sin(an),
      sy = -RB * Math.cos(an);
    if (!(far || PX || (sx * sx < 62500 && sy < 0))) continue;
    const lv = REDUCED ? 0 : Math.pow(Math.max(0, Math.sin(S.t * 1.5 + an * 2)), 10);
    putPart(STUD, sx, sy, an, 1 + 0.3 * lv);
    if (lv > 0.03) {
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = lv;
      putPart(STUD, sx, sy, an, 1 + 0.3 * lv);
      const g = 70 * lv;
      ctx.drawImage(art.fx_glint, sx - g / 2, sy - g / 2, g, g);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
    }
  }
  if (far && !REDUCED) {
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = farA;
    for (const [sp, off, sz] of [
      [0.55, 0, 74],
      [-0.38, 2.4, 56],
      [0.31, 4.4, 44],
    ]) {
      const an = S.t * sp + off,
        g = sz * (0.55 + 0.45 * Math.sin(S.t * 3.1 + off));
      ctx.drawImage(art.fx_glint, 437 * Math.sin(an) - g / 2, -437 * Math.cos(an) - g / 2, g, g);
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  }
}

// expects the camera transform (cam) to be set
function drawPointer(far, farA) {
  ctx.translate(0, 112 - CY + (S.mode === "idle" && !REDUCED ? 2.2 * Math.sin(S.t * 2.4) : 0));
  {
    // POINTER in layers: the mount and crown stay on the rim, the gold frame swings on the hinge pin, the ruby lags behind inside it and flashes on a tick
    const mv = REDUCED ? 0 : 1,
      beat = Math.exp(-Math.max(0, S.t - (S.tickT || -9)) * 10) * mv;
    // the crown sits down in the top of the mount (its base overlaps it), rocks on that base and only hops clear on a tick
    putPart(
      PP.crown,
      0,
      -36 - 0.8 * (0.5 + 0.5 * Math.sin(S.t * 2.4 + 1)) * mv - 5 * beat,
      0.07 * Math.sin(S.t * 1.7) * mv - S.ptr * 0.5,
      1 + 0.12 * beat,
      0.5,
      0.9,
    );
    ctx.save();
    ctx.rotate(S.ptr);
    putPart(PP.frame, 0, -18, 0, 1, 0.5, 0);
    const lag = S.ptr * 0.45 + 0.05 * Math.sin(S.t * 2.1) * mv,
      ps = 1 + 0.03 * Math.sin(S.t * 3) * mv + 0.1 * beat;
    putPart(PP.ruby, 0, 2, lag, ps, 0.5, 0.22);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.08 + 0.5 * beat;
    putPart(PP.ruby, 0, 2, lag, ps, 0.5, 0.22);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.restore();
    putPart(PP.mount, 0, -18, -S.ptr * 0.12, 1, 0.5, 0.5);
    ctx.rotate(S.ptr);
  }
  ctx.globalCompositeOperation = "lighter";
  let g = 54 * Math.pow(Math.max(0, Math.sin(S.t * 1.9)), 10);
  if (g > 1) ctx.drawImage(art.fx_glint, -14 - g / 2, 14 - g / 2, g, g);
  g = 30 * Math.pow(Math.max(0, Math.sin(S.t * 1.9 + 2)), 10);
  if (g > 1) ctx.drawImage(art.fx_glint, 16 - g / 2, 44 - g / 2, g, g);
  if (far) {
    cam();
    g = 90 * Math.pow(Math.max(0, Math.sin(S.t * 1.4 + 1)), 10);
    if (g > 1) {
      ctx.globalAlpha = farA;
      ctx.drawImage(art.fx_glint, -24 - g / 2, -28 - g / 2, g, g);
      ctx.globalAlpha = 1;
    }
  }
  ctx.globalCompositeOperation = "source-over";
}

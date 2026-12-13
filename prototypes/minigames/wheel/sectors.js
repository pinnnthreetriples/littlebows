// Drawing the face of the wheel: the camera transform, baked parts, the sectors with their prizes and numbers, the idle
// light beams that make one prize at a time perform, the light under the pointer and the win glow.
import { DPR, REDUCED, TAU, mod, outBack } from "../ds/env.js";
import { rigs } from "./art.js";
import { sectorOf, sheen, shade, blit } from "./bake.js";
import { icons, nums } from "./labels.js";
import { sectorLayer, putLayer } from "./layers.js";
import { CX, CY0, RS, LW, LH, LY, STEP, N, WSP, NUM_POP, ICON_K, WIDE, PRIZES, prizeAt } from "./config.js";
import { S, V, ctx, LIT, sparks } from "./state.js";

export const cam = () => ctx.setTransform(DPR * V.camK, 0, 0, DPR * V.camK, (CX + V.PX) * DPR, V.camY * DPR);

// (x, y) = where the part's pivot goes; (px, py) = pivot inside the part
export function putPart(c, x, y, rot = 0, sc = 1, px = 0.5, py = 0.5) {
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  if (sc !== 1) ctx.scale(sc, sc);
  ctx.drawImage(c, -c.w * px - c.m, -c.h * py - c.m, c.w + c.m * 2, c.h + c.m * 2);
  ctx.restore();
}

// Idle choreography. Two beams of light turn over the wheel; when a beam crosses a sector, that prize performs its own
// short number once (hop, swing, flip, spin, jump...) and settles. Between its turns a prize only floats a little. So the eye is
// led round the wheel, one prize at a time, instead of everything wobbling at once. All of it fades out as the wheel speeds up.
const tauOf = (i) => {
  const ang = i * STEP - S.theta;
  return Math.min(mod(S.t * WSP - ang, TAU), mod(S.t * WSP + Math.PI - ang, TAU)) / WSP;
};
const NEAR = Math.min(Math.floor(N / 2), Math.round((2.5 * (Math.PI / 4)) / STEP - 0.5)); // sectors either side of the top that the zoomed camera sees
const lastTau = new Float32Array(N);
function drawLabel(i, k, top) {
  const pi = prizeAt(i),
    ic = icons[pi],
    nm = nums[pi],
    slot = mod(i, N),
    y0 = -RS + LY;
  const a = REDUCED || S.spinning ? 0 : Math.max(0, 1 - Math.abs(S.omega) / 2),
    tau = a ? tauOf(i) : 99;
  ctx.save();
  ctx.translate(0, y0 + ic.cy);
  ctx.scale(k * ICON_K, k * ICON_K);
  // the sharp pass draws the living rig (its idle motion never stops, even mid-spin); blur ghosts use the baked rest pose
  if (S.taken && mod(i - S.win, N) === 0) {
    // the prize is out in the win window
  } else if (rigs.ready && top && !REDUCED) rigs.draw(ctx, PRIZES[pi].r, tau, 1, S.t + slot * 1.3);
  else ctx.drawImage(ic, -LW / 2, -ic.cy, LW, LH);
  ctx.restore();
  if (top && a > 0.9) {
    // the moment the beam arrives: sparks fly from the prize (more for the chest)
    if (tau < lastTau[slot] - 1 && S.z < 0.02) {
      const an = S.theta - i * STEP,
        r = (RS - LY - ic.cy) * V.K0;
      const kind = PRIZES[pi].kind;
      sparks(CX + r * Math.sin(an), CY0 - r * Math.cos(an), kind === "chest" ? 12 : kind === "empty" ? 0 : 4, kind === "chest" ? 0.8 : 0.5);
    }
    lastTau[slot] = tau;
  }
  if (nm) {
    // the number answers a beat later: pops with an overshoot and tilts
    const tn = tau - 0.16,
      n = a && tn > 0 && tn < 0.9 ? (tn < 0.22 ? outBack(tn / 0.22) : 1) * Math.exp(-Math.max(0, tn - 0.22) * 5) * a : 0;
    ctx.save();
    ctx.translate(0, y0 + nm.ty);
    ctx.rotate((slot % 2 ? -0.12 : 0.12) * n);
    ctx.scale(k * (1 + NUM_POP * n), k * (1 + NUM_POP * n));
    ctx.translate(0, -4 * n);
    ctx.drawImage(nm, -LW / 2, -nm.ty, LW, LH);
    ctx.restore();
  }
}

export function drawSectors(theta, alpha, plain) {
  const c = Math.round(theta / STEP),
    far = S.z < 0.98;
  ctx.globalAlpha = alpha;
  // Without a prize in the win window every sector is its rest picture, so the whole disc is one blit turned by theta (layers.js); the sheen,
  // the prizes and the light go over it afterwards. (Neighbours only meet at their edges, so painting all sectors first changes nothing.)
  // In the win window a sector may glow or be dimmed on its own, and that keeps the per-sector path below.
  const disc = S.win === null,
    // the sharp idle pass has the constant 0.04 of light baked into the disc; every other pass (spinning, still pictures, ghosts) has not
    lit = disc && alpha === 1 && !S.spinning && !REDUCED;
  if (disc) {
    cam();
    ctx.rotate(theta);
    putLayer(ctx, sectorLayer(lit));
  }
  // the whole ring (all N sectors) from afar or in a wide window; zoomed in, a phone sees about 225 degrees round the top of it
  const lo = far || V.PX ? -Math.floor(N / 2) : -NEAR,
    hi = far || V.PX ? lo + N - 1 : NEAR;
  for (let i = c + lo; i <= c + hi; i++) {
    // zoomed in, a phone sees only the top sectors; a wide window (PX) sees them all
    cam();
    ctx.rotate(theta - i * STEP);
    if (!disc) blit(ctx, sectorOf(i));
    if (alpha === 1 && !S.spinning && S.win === null && !REDUCED) {
      const sl = mod(i, N),
        u = mod(S.t * (0.3 + sl * 0.011) + sl * 0.283, 1.6);
      if (u < 1) {
        const r = 110 + u * 262,
          w = 0.62 * r * WIDE,
          h = 96;
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = Math.sin(Math.PI * u) * 0.42;
        ctx.drawImage(sheen, -w / 2, -r - h / 2, w, h);
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = alpha;
      }
    }
    if (!plain) drawLabel(i, S.win !== null && S.pop > 0.001 && mod(i - S.win, N) === 0 ? 1 + S.pop : 1, alpha === 1);
    if (alpha === 1) {
      let l = LIT[mod(i, N)];
      if (S.win === null && !S.spinning && !REDUCED) {
        const tau = tauOf(i);
        l += (lit ? 0 : 0.04) + 0.3 * Math.exp(-tau * 2.2) * Math.min(1, tau * 12);
      }
      // with the 0.04 in the disc only the beam and the tension light are left, and below a 255th of a level there is nothing to add
      if (l > (lit ? 0.004 : 0.01)) {
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = l;
        blit(ctx, sectorOf(i));
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = alpha;
      }
    }
    if (S.win !== null && alpha === 1) {
      if (mod(i - S.win, N) === 0) {
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = S.glow;
        blit(ctx, sectorOf(i));
        ctx.globalCompositeOperation = "source-over";
      } else {
        ctx.globalAlpha = S.dim;
        blit(ctx, shade);
      }
      ctx.globalAlpha = alpha;
    }
  }
  ctx.globalAlpha = 1;
}

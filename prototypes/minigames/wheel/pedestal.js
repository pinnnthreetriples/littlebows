// The pedestal under the wheel: the stand with its own lamps, two coin heaps and the coins that flip out of them.
// Drawn first, under the wheel, and only while the camera is out.
import { REDUCED, smooth } from "../ds/env.js";
import { art } from "./art.js";
import { ST } from "./bake.js";
import { LAMP_ON, standLampsOff, lampX, lampY } from "./layers.js";
import { RO } from "./config.js";
import { S, ctx } from "./state.js";
import { cam, putPart } from "./sectors.js";

// zc = the camera move, clamped to 0…1
export function drawPedestal(zc) {
  // PEDESTAL in layers under the wheel: the stand takes every tick, two coin heaps bounce on their own, single coins flip out and glints wander.
  // As the camera comes in it sinks a little faster than the wheel and fades, so it leaves instead of being cut off by the bottom fade.
  cam();
  ctx.globalAlpha = (1 - smooth(0.35, 0.9, S.z)) * Math.min(1, S.ped * 1.6);
  const mv = REDUCED ? 0 : 1,
    beat = Math.exp(-Math.max(0, S.t - (S.tickT || -9)) * 9) * mv,
    by = RO + 172 + 110 * zc * zc + (1 - S.ped) * 150;
  putPart(ST.base, 0, by, 0, 1, 0.5, 1);
  if (mv) {
    ctx.globalCompositeOperation = "lighter";
    const pa = ctx.globalAlpha;
    ctx.globalAlpha = pa * (0.1 + 0.1 * Math.sin(S.t * 2.6) + 0.3 * beat);
    putPart(ST.base, 0, by, 0, 1, 0.5, 1);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = pa;
  }
  {
    // the stand's own lamps: each painted bulb gets a real lamp on top; a light runs along them and back, all flash on a tick.
    // The seven unlit lamps are one sprite; each lit one is drawn from a sprite of the size it has here
    const pa = ctx.globalAlpha,
      off = standLampsOff();
    ctx.drawImage(off.c, off.x, by + off.y, off.w, off.h);
    for (let j = 0; j < 7; j++) {
      const lx = lampX(j),
        ly = by + lampY(j);
      const head = 6 * (1 - Math.abs(((S.t * 0.5) % 2) - 1)),
        run = mv ? Math.exp((-(j - head) * (j - head)) / 0.7) : 0.4;
      const lv = Math.min(1, 0.12 + 0.88 * run + 0.6 * beat);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = pa * lv;
      ctx.drawImage(LAMP_ON, lx - 17, ly - 17, 34, 34);
      ctx.drawImage(LAMP_ON, lx - 25 * lv, ly - 25 * lv, 50 * lv, 50 * lv);
      if (lv > 0.45) {
        const g = 110 * (lv - 0.35);
        ctx.globalAlpha = pa * Math.min(1, (lv - 0.35) * 1.6);
        ctx.drawImage(art.fx_glint, lx - g / 2, ly - g / 2, g, g);
      }
      ctx.globalCompositeOperation = "source-over";
    }
    ctx.globalAlpha = pa;
  }
  for (const [hp, hx, hw, ph, dir] of [
    [ST.heap, -318, 250, 0, 1],
    [ST.heap2, 322, 210, 1.7, -1],
  ]) {
    const bob = mv * (0.012 * Math.sin(S.t * 2 + ph) + 0.05 * beat),
      hy = by + 14;
    // a coin flips out of the heap and drops back
    const u = mv ? ((S.t * 0.31 + ph * 0.4) % 1) / 0.32 : 2;
    if (u < 1) {
      ctx.save();
      ctx.translate(hx + dir * (20 + 70 * u), hy - hw * 0.5 - 190 * u + 210 * u * u);
      ctx.rotate(u * 5 * dir);
      ctx.scale(1, Math.abs(Math.cos(u * 11)) * 0.9 + 0.1);
      ctx.drawImage(ST.coin, -ST.coin.w / 2 - ST.coin.m, -ST.coin.h / 2 - ST.coin.m, ST.coin.w + ST.coin.m * 2, ST.coin.h + ST.coin.m * 2);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(hx, hy);
    ctx.scale(1 + bob, 1 - bob);
    ctx.drawImage(hp, -hp.w / 2 - hp.m, -hp.h - hp.m, hp.w + hp.m * 2, hp.h + hp.m * 2);
    ctx.restore();
    if (mv) {
      ctx.globalCompositeOperation = "lighter";
      for (const [gx, gy, gp] of [
        [-0.22, 0.55, 0],
        [0.2, 0.78, 2.1],
        [0.02, 0.3, 4.2],
      ]) {
        const g = 90 * Math.pow(Math.max(0, Math.sin(S.t * 1.7 + gp + ph)), 14);
        if (g > 2) ctx.drawImage(art.fx_glint, hx + gx * hw - g / 2, hy - gy * hp.h - g / 2, g, g);
      }
      ctx.globalCompositeOperation = "source-over";
    }
  }
  ctx.globalAlpha = 1;
}

// The rigs of the boxes: the locked prize chest that knocks from inside, and the empty gift box of a miss.
import { TAU, clamp01 } from "../env.js";
import { D2R, outCubic, inCubic, ring, bell } from "./kit.js";

export function boxRigs({ P, put, glowOn, glowOff, twinkles }) {
  // CHEST: shut and locked - it is opened later, by the player. It lands with a bounce, then every couple of seconds something
  // inside knocks: the box rattles, the lid jumps a crack and light leaks from the seam, the lock swings, the crown hops.
  function chest(ctx, tau, a, t) {
    const live = a && tau < 5,
      land = live ? ring(tau, 11, 3.2) * clamp01(tau * 9) : 0,
      jump = live ? Math.abs(Math.sin(tau * 7.2)) * Math.exp(-tau * 2) * clamp01(tau * 9) : 0;
    const k = a ? (t % 2.3) / 2.3 : 1,
      kn = a && k < 0.3 ? Math.sin((k / 0.3) * Math.PI * 5) * (1 - k / 0.3) : 0,
      gap = a ? Math.max(0, kn) * 5 + 4 * Math.abs(land) : 0,
      br = a ? Math.sin(t * 1.7) : 0;
    const bot = 60,
      top = bot - P.box.h,
      sq = 0.05 * land * a + 0.012 * br;
    ctx.save();
    ctx.translate(1.6 * kn, -6 * jump * a);
    ctx.rotate(0.022 * kn);
    put(ctx, P.box, 0, bot, 0, 1 + sq, 1 - sq, 0.5, 1);
    // light from the seam when the lid jumps
    if (gap > 0.3) {
      glowOn(ctx, Math.min(1, gap / 4));
      put(ctx, P.spark, 0, top + 24, 0, 3.4, 0.5 + gap * 0.05);
      put(ctx, P.spark, 0, top + 22, t * 0.7, 1.1 + gap * 0.1);
      glowOff(ctx);
    }
    const ly = top + 30 - gap - 3 * sq * P.box.h * 0.1,
      la = (-0.9 * Math.max(0, kn) - 2 * land * a) * D2R * 3;
    put(ctx, P.lid, -P.lid.w * 0.42, ly, la, 1 + sq * 0.6, 1, 0.08, 1);
    // the crown sits on the lid and hops a beat after it
    const k2 = a ? ((t - 0.08) % 2.3) / 2.3 : 1,
      ch = a && k2 > 0 && k2 < 0.3 ? Math.abs(Math.sin((k2 / 0.3) * Math.PI * 3)) * (1 - k2 / 0.3) : 0,
      cj = live ? bell(tau / 0.62) : 0;
    put(
      ctx,
      P.crown,
      1,
      top - 9 - gap - 7 * ch - 30 * cj * a - (a ? 0.8 * br : 0),
      (live ? TAU * outCubic(tau / 0.62) : 0) * a + 0.1 * kn,
      1 + 0.2 * cj * a,
      1 + 0.2 * cj * a,
      0.5,
      1,
    );
    // the lock hangs on the front and swings from its shackle
    const sw = a ? 0.5 * kn + 0.06 * Math.sin(t * 2.3) + 0.5 * land : 0;
    ctx.save();
    ctx.translate(0, top + 24 - gap * 0.5);
    ctx.rotate(sw);
    put(ctx, P.lks, 0, 0, 0, 1, 1, 0.5, 0);
    put(ctx, P.lkb, 0, 7, 0, 1, 1, 0.5, 0);
    put(ctx, P.lkh, 0, 14, 0, 1, 1, 0.5, 0);
    ctx.restore();
    ctx.restore();
    twinkles(ctx, a, t, [
      [-46, -30, 0],
      [48, -6, 2.2],
      [-30, 52, 4.1],
      [34, -52, 1.2],
    ]);
  }

  // EMPTY BOX (lose screen): the lid jumps off, a puff of dust comes out, and a moth flutters out of the empty box
  function emptybox(ctx, tau, a, t) {
    const live = a && tau < 3.2,
      hop = live ? ring(tau, 10, 3.4) * clamp01(tau * 9) : 0,
      by = 62;
    const lift = live ? bell(tau / 1.5) : 0,
      lidY = by - P.ebox.h * 0.86 - 6 - 46 * lift * a - (a ? 3 * Math.sin(t * 1.8) : 0);
    // dust behind the box front
    if (live && tau > 0.1 && tau < 1.5) {
      const u = (tau - 0.1) / 1.4;
      put(
        ctx,
        P.puff,
        -6 + 16 * u,
        by - P.ebox.h * 0.7 - 54 * outCubic(u),
        -0.2 * u,
        0.45 + 0.8 * outCubic(u),
        0.45 + 0.8 * outCubic(u),
        0.5,
        0.5,
        0.9 * (1 - inCubic(u)),
      );
    }
    put(ctx, P.ebox, 0, by, 0, 1 + 0.06 * hop * a, 1 - 0.07 * hop * a, 0.5, 1);
    // moth: loops out of the box, wings beat (it is one sprite squeezed sideways around its body)
    if (a) {
      const m = live ? clamp01((tau - 0.25) / 2.4) : 1,
        out = live ? outCubic(m * 1.6) : 1,
        an = t * 2.3,
        flap = 0.35 + 0.65 * Math.abs(Math.sin(t * 17));
      const mx = 46 * Math.sin(an) * out,
        my = by - P.ebox.h * 0.8 - 62 * out + 14 * Math.sin(an * 2) * out;
      if (!live || tau > 0.25) put(ctx, P.moth, mx, my, 0.35 * Math.cos(an), flap * (0.4 + 0.6 * out), 0.4 + 0.6 * out);
    }
    put(ctx, P.elid, 20 * lift * a, lidY, -0.12 - 0.5 * lift * a + (a ? 0.04 * Math.sin(t * 1.3) : 0), 1, 1, 0.5, 0.8);
  }

  return { chest, emptybox };
}

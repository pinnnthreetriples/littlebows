// The rigs of the star wheel: the big gold star, the star ticket, one and three stars, and the heaps of star coins.
import { TAU, clamp01, outBack } from "../env.js";
import { D2R, outCubic, inCubic, ring, bell } from "./kit.js";

export function starRigs({ P, put, glowOn, glowOff, twinkles }) {
  // BIG STAR: breathes and rocks; called, it leaps, turns once and flashes
  function bigstar(ctx, x, y, tau, a, t, sc = 1, ph = 0) {
    const live = a && tau < 4,
      j = live ? bell(tau / 0.6) : 0,
      k = live ? ring(tau - 0.6, 14, 4) * clamp01((tau - 0.6) * 20) : 0;
    const rot = (a ? 0.1 * Math.sin(t * 1.5 + ph) : 0) + (live ? TAU * outCubic(tau / 0.6) * a : 0),
      s = sc * (1 + (a ? 0.05 * Math.sin(t * 2.3 + ph) : 0) + 0.22 * j * a + 0.1 * k * a);
    put(ctx, P.bstar, x, y - 22 * j * a, rot, s);
    if (a) {
      glowOn(ctx, 0.12 + 0.1 * Math.sin(t * 2.3 + ph) + 0.5 * j);
      put(ctx, P.bstar, x, y - 22 * j * a, rot, s);
      glowOff(ctx);
    }
  }
  // STAR TICKET: the violet ticket snaps like the plain one, and its gold star leaps out and turns
  function starticket(ctx, tau, a, t) {
    const live = a && tau < 5,
      snap = live ? ring(tau, 12, 4) * clamp01(tau * 10) : 0;
    ctx.save();
    ctx.translate(0, 4);
    ctx.rotate(-9 * D2R + 0.09 * snap * a);
    ctx.scale(1 + 0.1 * snap * a, 1 + 0.1 * snap * a);
    put(ctx, P.sticket, 0, 0);
    bigstar(ctx, 0, -2, tau, a, t, 0.62);
    const sp = live ? outBack((tau - 0.2) / 0.3, 3) * Math.exp(-Math.max(0, tau - 0.5) * 1.6) : 0;
    put(
      ctx,
      P.star,
      P.sticket.w * 0.38,
      -P.sticket.h * 0.42,
      (a ? 0.2 * Math.sin(t * 1.8) : 0) + sp * 1.2,
      0.3 + (a ? 0.2 * Math.sin(t * 2.6) : 0.4) + 0.9 * sp * a,
    );
    ctx.restore();
    twinkles(ctx, a, t, [
      [-52, -34, 0],
      [54, 30, 2.3],
    ]);
  }
  const star1 = (ctx, tau, a, t) => {
    bigstar(ctx, 0, 6, tau, a, t, 1.05);
    twinkles(ctx, a, t, [
      [-40, -30, 0],
      [42, 24, 2.3],
    ]);
  };
  function star3(ctx, tau, a, t) {
    for (const [x, y, sc, d, ph] of [
      [-34, -14, 0.66, 0.12, 1.7],
      [34, -14, 0.66, 0.24, 3.1],
    ])
      bigstar(ctx, x, y, a && tau - d >= 0 ? tau - d : 99, a, t, sc, ph);
    bigstar(ctx, 0, 16, tau, a, t, 0.92);
    twinkles(ctx, a, t, [
      [-58, 10, 0],
      [58, -34, 2.3],
      [0, -50, 4.2],
    ]);
  }
  // HEAP OF STAR COINS: the heap jumps, coins burst out, the star rides on top; the jackpot one also wears a crown
  function heap(ctx, tau, a, t, jack) {
    const live = a && tau < 5,
      jump = live ? Math.abs(Math.sin(tau * 7.2)) * Math.exp(-tau * 2) * clamp01(tau * 9) : 0,
      hp = jack ? P.sheap2 : P.sheap,
      by = 62;
    if (a) {
      glowOn(ctx, 0.3 + 0.2 * Math.sin(t * 2.4) + 0.4 * jump);
      put(ctx, P.spark, 0, 0, t * 0.5, 2 + 0.5 * jump);
      glowOff(ctx);
    }
    put(ctx, hp, 0, by - 8 * jump * a, 0, 1 + 0.06 * jump * a, 1 + 0.1 * jump * a, 0.5, 1);
    bigstar(ctx, 0, by - hp.h * 0.82, tau, a, t, jack ? 0.7 : 0.62);
    if (jack) {
      const cj = live ? bell(tau / 0.62) : 0;
      put(
        ctx,
        P.crown,
        34,
        by - hp.h * 0.9 - 30 * cj * a - (a ? 2 * Math.sin(t * 2.1) : 0),
        0.25 + (live ? TAU * outCubic(tau / 0.62) : 0) * a,
        1 + 0.25 * cj * a,
      );
    }
    if (live && tau < 1.1)
      for (let n = 0; n < (jack ? 7 : 4); n++) {
        const u = clamp01((tau - n * 0.05) / 0.9),
          dir = (n - (jack ? 3 : 1.5)) / 2;
        if (u <= 0 || u >= 1) continue;
        put(
          ctx,
          P.scoin,
          dir * 60 * u,
          by - 40 - 120 * u + 150 * u * u,
          u * 8 + n,
          0.95,
          0.95 * Math.abs(Math.cos(u * 10 + n)) + 0.05,
          0.5,
          0.5,
          1 - inCubic(u),
        );
      }
    twinkles(ctx, a, t, [
      [-50, 20, 0],
      [52, 6, 2.2],
      [0, 66, 4.1],
    ]);
  }

  return { starticket, star1, star3, heap };
}

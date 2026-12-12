// The rigs of the shop prizes: the video clapper and the stack of three, the price tag of a discount, and the tickets.
import { TAU, clamp01, outBack } from "../env.js";
import { D2R, outCubic, inCubic, ring, bell } from "./kit.js";

export function shopRigs({ P, put, glowOn, glowOff }) {
  // CLAPPER: the stick lifts, slams shut, the body takes the hit, the play sign jumps, a spark flies off the tip
  function clapper(ctx, tau, a, t, ph = 0) {
    const HIT = 0.25,
      x0 = -P.body.w / 2,
      by = 16,
      top = by - P.body.h / 2;
    let ang = -20;
    if (a && tau < 3)
      ang =
        tau < 0.17
          ? -20 - 24 * outCubic(tau / 0.17)
          : tau < HIT
            ? -44 + 44 * inCubic((tau - 0.17) / (HIT - 0.17))
            : -20 + 20 * ring(tau - HIT, 13, 4.6);
    else if (a) ang += 2.2 * Math.sin(t * 1.9 + ph);
    const hit = a && tau >= HIT ? ring(tau - HIT, 21, 6.5) : 0;
    ctx.save();
    ctx.translate(0, 4 * hit * a);
    put(ctx, P.body, 0, by + P.body.h / 2, 0, 1 + 0.07 * hit * a, 1 - 0.08 * hit * a, 0.5, 1);
    const pop = a && tau >= HIT ? Math.exp(-(tau - HIT) * 4.5) * Math.abs(Math.cos((tau - HIT) * 9)) : 0,
      idle = a ? 0.05 * Math.sin(t * 3.1 + ph) : 0;
    put(ctx, P.play, 3, by + P.body.h * 0.12, 0.1 * ring(tau - HIT, 16, 5) * a, 1 + idle + 0.42 * pop * a);
    if (pop > 0.04) {
      glowOn(ctx, pop * 0.8 * a);
      put(ctx, P.play, 3, by + P.body.h * 0.12, 0, 1 + 0.42 * pop);
      glowOff(ctx);
    }
    put(ctx, P.stick, x0 + P.body.w * 0.11, top - 5, ang * D2R, 1, 1, 0.11, 0.5);
    ctx.restore();
    if (a && tau >= HIT - 0.02 && tau < HIT + 0.4) {
      const u = (tau - HIT + 0.02) / 0.42;
      glowOn(ctx, bell(u));
      put(ctx, P.spark, x0 + P.body.w * 0.92, top - 14 - 14 * u, u * 2.4, 1.5 * bell(u));
      glowOff(ctx);
    } else if (a) {
      const tw = Math.pow(Math.max(0, Math.sin(t * 1.25 + ph * 3)), 18);
      if (tw > 0.03) {
        glowOn(ctx, tw);
        put(ctx, P.spark, x0 + P.body.w * 0.8, by + 4, t, 0.55 * tw);
        glowOff(ctx);
      }
    }
  }

  // PRICE TAG: hangs on its own gold ring and swings like a real pendulum; the percent sign bounces on it
  function tag(ctx, tau, a, t, big) {
    const px = 4,
      py = -36,
      live = a && tau < 6;
    const sw = live
      ? (big ? 0.66 : 0.5) * Math.sin(tau * (big ? 7 : 6.3) + (big ? 0.5 : 0)) * Math.exp(-tau * (big ? 1.3 : 1.2)) * clamp01(tau * 9)
      : 0;
    const ang = 8 * D2R + sw * a + (a ? 0.045 * Math.sin(t * 1.6 + (big ? 2 : 0)) : 0);
    const hop = big && live ? 12 * bell(tau / 0.36) * a : 0;
    ctx.save();
    ctx.translate(0, -hop);
    put(ctx, P.ringp, px + 8, py - 16, -sw * 0.35 * a, 1, 1, 0.5, 0.5);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(ang);
    put(ctx, P.tag, 0, 0, 0, 1, 1, 0.5, 0.19);
    const pop = live ? ring(tau - 0.12, 15, 4.2) * clamp01((tau - 0.12) * 20) : 0;
    put(ctx, P.pct, 0, P.tag.h * 0.43, -0.12 + 0.3 * pop * a, 1 + (big ? 0.34 : 0.24) * Math.abs(pop) * a);
    if (a && Math.abs(pop) > 0.08) {
      glowOn(ctx, Math.abs(pop) * 0.6 * a);
      put(ctx, P.pct, 0, P.tag.h * 0.43, -0.12 + 0.3 * pop, 1 + 0.3 * Math.abs(pop));
      glowOff(ctx);
    }
    ctx.restore();
    // ring again, only its lower front arc, so it reads as passing through the hole
    ctx.save();
    ctx.beginPath();
    ctx.rect(px - 30, py - 16, 34, 30);
    ctx.clip();
    put(ctx, P.ringp, px + 8, py - 16, -sw * 0.35 * a);
    ctx.restore();
    if (big && live && tau < 0.95)
      for (let n = 0; n < 3; n++) {
        const u = clamp01((tau - n * 0.07) / 0.8),
          dir = n - 1;
        if (u <= 0 || u >= 1) continue;
        put(
          ctx,
          P.coin,
          px + dir * 58 * u,
          py + 40 - 92 * u + 120 * u * u,
          u * 9 * (dir || 1),
          (0.5 + 0.5 * bell(u)) * Math.abs(Math.cos(u * 9 + n)) * 0.9 + 0.1,
          0.9,
          0.5,
          0.5,
          1 - inCubic(u),
        );
      }
    ctx.restore();
    if (a) {
      const tw = Math.pow(Math.max(0, Math.sin(t * 1.1 + (big ? 1 : 4))), 20);
      if (tw > 0.03) {
        glowOn(ctx, tw);
        put(ctx, P.spark, px - 24, py + 30, t * 0.8, 0.5 * tw);
        glowOff(ctx);
      }
    }
  }

  // TICKET: the replay arrow really turns; called, the ticket snaps, the arrow whips round, the star pops. x3 = a fan that opens
  function ticket(ctx, tau, a, t, three) {
    const live = a && tau < 5,
      snap = live ? ring(tau, 12, 4) * clamp01(tau * 10) : 0,
      base = -9 * D2R;
    if (three) {
      const fan = 0.55 + (live ? 0.75 * Math.exp(-tau * 2.1) * Math.abs(Math.sin(tau * 6.5)) * a : 0) + (a ? 0.05 * Math.sin(t * 1.4) : 0);
      for (const dir of [-1, 1]) put(ctx, P.ticket, dir * 10, -2, base + dir * 26 * fan * D2R, 0.86, 0.86, 0.5, 1.1);
    }
    ctx.save();
    ctx.translate(0, three ? 10 : 2);
    ctx.rotate(base + 0.09 * snap * a);
    ctx.scale(1 + 0.1 * snap * a, 1 + 0.1 * snap * a);
    put(ctx, P.ticket, 0, 0);
    const spin = (a ? t * 0.9 : 0) + (live ? TAU * outBack(tau / 0.75, 1.3) * a : 0);
    put(ctx, P.arrow, 0, -1, spin, 1 + 0.16 * Math.abs(snap) * a);
    if (live && tau < 0.8) {
      glowOn(ctx, bell(tau / 0.8) * 0.55 * a);
      put(ctx, P.arrow, 0, -1, spin, 1.08);
      glowOff(ctx);
    }
    const sp = live ? outBack((tau - 0.2) / 0.3, 3) * Math.exp(-Math.max(0, tau - 0.5) * 1.6) : 0,
      tw = a ? 0.25 + 0.2 * Math.sin(t * 2.6) : 0.3;
    put(ctx, P.star, P.ticket.w * 0.36, -P.ticket.h * 0.4, (a ? 0.2 * Math.sin(t * 1.8) : 0) + sp * 1.2, tw + 0.9 * sp * a + (a ? 0 : 0.45));
    ctx.restore();
  }

  // STACK x5: three clappers, each claps in its turn
  function stack(ctx, tau, a, t) {
    const lift = a && tau < 3 ? 5 * bell(tau / 0.5) * a : 0;
    for (const [x, y, rot, sc, d, ph] of [
      [-33, -20, -13, 0.68, 0.13, 1.7],
      [33, -20, 13, 0.68, 0.26, 3.1],
      [0, 14, 0, 0.84, 0, 0],
    ]) {
      ctx.save();
      ctx.translate(x * (1 + lift * 0.03), y - lift * (sc < 0.8 ? 1.4 : 0.4));
      ctx.rotate((rot + (a ? 1.5 * Math.sin(t * 1.3 + ph) : 0)) * D2R);
      ctx.scale(sc, sc);
      clapper(ctx, a ? (tau - d < 0 ? 99 : tau - d) : 99, a, t, ph);
      ctx.restore();
    }
  }

  return { clapper, tag, ticket, stack };
}

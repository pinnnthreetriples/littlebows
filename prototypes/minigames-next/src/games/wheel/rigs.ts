// Prize rigs: every prize is assembled from separately drawn parts and each part has its own motion (old ds/rigs/*).
// draw(p, rig, tau, a, t): tau = seconds since the prize was "called" (99 = at rest), a = 0..1 life, t = running time.
// The prize is drawn around (0,0) in a box of about 160 px.
import type { Rig } from "../../design/catalog";
import { rigScale } from "../../design/catalog";
import { bakeParts, type Painter, type Part } from "../../ui/pixi/painter";
import { bell, clamp01, D2R, inCubic, outBack, outCubic, ring, TAU } from "../../fx/curves";

const LIST = {
  body: ["pc_body", 124], stick: ["pc_stick", 124], play: ["pc_play", 34], spark: ["pc_spark", 44],
  tag: ["pt_tag", 84], ringp: ["pt_ring", 46], pct: ["pt_pct", 46], coin: ["pt_coin", 26],
  box: ["ch_box", 126], lid: ["ch_lid", 126], crown: ["ch_crown", 40], lkb: ["lk_body", 22], lks: ["lk_shackle", 15], lkh: ["lk_hole", 9],
  ticket: ["tk_body", 136], arrow: ["tk_arrow", 54], star: ["tk_star", 28], sticket: ["tks_body", 136], bstar: ["rb_star", 92],
  sheap: ["st_heap", 150], sheap2: ["st_heap2", 150], scoin: ["st_coin", 34],
  ebox: ["eb_box", 120], elid: ["eb_lid", 112], puff: ["eb_puff", 70], moth: ["eb_moth", 64],
} as const;
type K = keyof typeof LIST;
let P: Record<K, Part> | null = null;
/** Bakes the parts once (needs the core bundle). */
export function rigParts(): Record<K, Part> {
  if (!P) P = bakeParts(LIST as unknown as Record<K, [import("../../design/art").ArtName, number]>);
  return P;
}

type Fn = (c: Painter, tau: number, a: number, t: number) => void;

function twinkles(c: Painter, a: number, t: number, pts: number[][]): void {
  const p = P!;
  if (a)
    for (const [sx, sy, ph] of pts) {
      const tw = Math.pow(Math.max(0, Math.sin(t * 1.5 + ph)), 14);
      if (tw > 0.03) {
        c.glowOn(tw);
        c.put(p.spark, sx, sy, t, 0.55 * tw);
        c.glowOff();
      }
    }
}

function clapper(c: Painter, tau: number, a: number, t: number, ph = 0): void {
  const p = P!;
  const HIT = 0.25, x0 = -p.body.w / 2, by = 16, top = by - p.body.h / 2;
  let ang = -20;
  if (a && tau < 3)
    ang = tau < 0.17 ? -20 - 24 * outCubic(tau / 0.17) : tau < HIT ? -44 + 44 * inCubic((tau - 0.17) / (HIT - 0.17)) : -20 + 20 * ring(tau - HIT, 13, 4.6);
  else if (a) ang += 2.2 * Math.sin(t * 1.9 + ph);
  const hit = a && tau >= HIT ? ring(tau - HIT, 21, 6.5) : 0;
  c.save();
  c.translate(0, 4 * hit * a);
  c.put(p.body, 0, by + p.body.h / 2, 0, 1 + 0.07 * hit * a, 1 - 0.08 * hit * a, 0.5, 1);
  const pop = a && tau >= HIT ? Math.exp(-(tau - HIT) * 4.5) * Math.abs(Math.cos((tau - HIT) * 9)) : 0;
  const idle = a ? 0.05 * Math.sin(t * 3.1 + ph) : 0;
  c.put(p.play, 3, by + p.body.h * 0.12, 0.1 * ring(tau - HIT, 16, 5) * a, 1 + idle + 0.42 * pop * a);
  if (pop > 0.04) {
    c.glowOn(pop * 0.8 * a);
    c.put(p.play, 3, by + p.body.h * 0.12, 0, 1 + 0.42 * pop);
    c.glowOff();
  }
  c.put(p.stick, x0 + p.body.w * 0.11, top - 5, ang * D2R, 1, 1, 0.11, 0.5);
  c.restore();
  if (a && tau >= HIT - 0.02 && tau < HIT + 0.4) {
    const u = (tau - HIT + 0.02) / 0.42;
    c.glowOn(bell(u));
    c.put(p.spark, x0 + p.body.w * 0.92, top - 14 - 14 * u, u * 2.4, 1.5 * bell(u));
    c.glowOff();
  } else if (a) {
    const tw = Math.pow(Math.max(0, Math.sin(t * 1.25 + ph * 3)), 18);
    if (tw > 0.03) {
      c.glowOn(tw);
      c.put(p.spark, x0 + p.body.w * 0.8, by + 4, t, 0.55 * tw);
      c.glowOff();
    }
  }
}

function tag(c: Painter, tau: number, a: number, t: number, big: boolean): void {
  const p = P!;
  const px = 4, py = -36, live = a && tau < 6;
  const sw = live ? (big ? 0.66 : 0.5) * Math.sin(tau * (big ? 7 : 6.3) + (big ? 0.5 : 0)) * Math.exp(-tau * (big ? 1.3 : 1.2)) * clamp01(tau * 9) : 0;
  const ang = 8 * D2R + sw * a + (a ? 0.045 * Math.sin(t * 1.6 + (big ? 2 : 0)) : 0);
  const hop = big && live ? 12 * bell(tau / 0.36) * a : 0;
  c.save();
  c.translate(0, -hop);
  c.put(p.ringp, px + 8, py - 16, -sw * 0.35 * a);
  c.save();
  c.translate(px, py);
  c.rotate(ang);
  c.put(p.tag, 0, 0, 0, 1, 1, 0.5, 0.19);
  const pop = live ? ring(tau - 0.12, 15, 4.2) * clamp01((tau - 0.12) * 20) : 0;
  c.put(p.pct, 0, p.tag.h * 0.43, -0.12 + 0.3 * pop * a, 1 + (big ? 0.34 : 0.24) * Math.abs(pop) * a);
  if (a && Math.abs(pop) > 0.08) {
    c.glowOn(Math.abs(pop) * 0.6 * a);
    c.put(p.pct, 0, p.tag.h * 0.43, -0.12 + 0.3 * pop, 1 + 0.3 * Math.abs(pop));
    c.glowOff();
  }
  c.restore();
  if (big && live && tau < 0.95)
    for (let n = 0; n < 3; n++) {
      const u = clamp01((tau - n * 0.07) / 0.8), dir = n - 1;
      if (u <= 0 || u >= 1) continue;
      c.put(p.coin, px + dir * 58 * u, py + 40 - 92 * u + 120 * u * u, u * 9 * (dir || 1), (0.5 + 0.5 * bell(u)) * Math.abs(Math.cos(u * 9 + n)) * 0.9 + 0.1, 0.9, 0.5, 0.5, 1 - inCubic(u));
    }
  c.restore();
  if (a) {
    const tw = Math.pow(Math.max(0, Math.sin(t * 1.1 + (big ? 1 : 4))), 20);
    if (tw > 0.03) {
      c.glowOn(tw);
      c.put(p.spark, px - 24, py + 30, t * 0.8, 0.5 * tw);
      c.glowOff();
    }
  }
}

function ticket(c: Painter, tau: number, a: number, t: number, three: boolean): void {
  const p = P!;
  const live = a && tau < 5, snap = live ? ring(tau, 12, 4) * clamp01(tau * 10) : 0, base = -9 * D2R;
  if (three) {
    const fan = 0.55 + (live ? 0.75 * Math.exp(-tau * 2.1) * Math.abs(Math.sin(tau * 6.5)) * a : 0) + (a ? 0.05 * Math.sin(t * 1.4) : 0);
    for (const dir of [-1, 1]) c.put(p.ticket, dir * 10, -2, base + dir * 26 * fan * D2R, 0.86, 0.86, 0.5, 1.1);
  }
  c.save();
  c.translate(0, three ? 10 : 2);
  c.rotate(base + 0.09 * snap * a);
  c.scale(1 + 0.1 * snap * a);
  c.put(p.ticket, 0, 0);
  const spin = (a ? t * 0.9 : 0) + (live ? TAU * outBack(tau / 0.75, 1.3) * a : 0);
  c.put(p.arrow, 0, -1, spin, 1 + 0.16 * Math.abs(snap) * a);
  if (live && tau < 0.8) {
    c.glowOn(bell(tau / 0.8) * 0.55 * a);
    c.put(p.arrow, 0, -1, spin, 1.08);
    c.glowOff();
  }
  const sp = live ? outBack((tau - 0.2) / 0.3, 3) * Math.exp(-Math.max(0, tau - 0.5) * 1.6) : 0;
  const tw = a ? 0.25 + 0.2 * Math.sin(t * 2.6) : 0.3;
  c.put(p.star, p.ticket.w * 0.36, -p.ticket.h * 0.4, (a ? 0.2 * Math.sin(t * 1.8) : 0) + sp * 1.2, tw + 0.9 * sp * a + (a ? 0 : 0.45));
  c.restore();
}

function stack(c: Painter, tau: number, a: number, t: number): void {
  const lift = a && tau < 3 ? 5 * bell(tau / 0.5) * a : 0;
  for (const [x, y, rot, sc, d, ph] of [[-33, -20, -13, 0.68, 0.13, 1.7], [33, -20, 13, 0.68, 0.26, 3.1], [0, 14, 0, 0.84, 0, 0]]) {
    c.save();
    c.translate(x * (1 + lift * 0.03), y - lift * (sc < 0.8 ? 1.4 : 0.4));
    c.rotate((rot + (a ? 1.5 * Math.sin(t * 1.3 + ph) : 0)) * D2R);
    c.scale(sc);
    clapper(c, a ? (tau - d < 0 ? 99 : tau - d) : 99, a, t, ph);
    c.restore();
  }
}

function chest(c: Painter, tau: number, a: number, t: number): void {
  const p = P!;
  const live = a && tau < 5, land = live ? ring(tau, 11, 3.2) * clamp01(tau * 9) : 0;
  const jump = live ? Math.abs(Math.sin(tau * 7.2)) * Math.exp(-tau * 2) * clamp01(tau * 9) : 0;
  const k = a ? (t % 2.3) / 2.3 : 1;
  const kn = a && k < 0.3 ? Math.sin((k / 0.3) * Math.PI * 5) * (1 - k / 0.3) : 0;
  const gap = a ? Math.max(0, kn) * 5 + 4 * Math.abs(land) : 0;
  const br = a ? Math.sin(t * 1.7) : 0;
  const bot = 60, top = bot - p.box.h, sq = 0.05 * land * a + 0.012 * br;
  c.save();
  c.translate(1.6 * kn, -6 * jump * a);
  c.rotate(0.022 * kn);
  c.put(p.box, 0, bot, 0, 1 + sq, 1 - sq, 0.5, 1);
  if (gap > 0.3) {
    c.glowOn(Math.min(1, gap / 4));
    c.put(p.spark, 0, top + 24, 0, 3.4, 0.5 + gap * 0.05);
    c.put(p.spark, 0, top + 22, t * 0.7, 1.1 + gap * 0.1);
    c.glowOff();
  }
  const ly = top + 30 - gap - 3 * sq * p.box.h * 0.1, la = (-0.9 * Math.max(0, kn) - 2 * land * a) * D2R * 3;
  c.put(p.lid, -p.lid.w * 0.42, ly, la, 1 + sq * 0.6, 1, 0.08, 1);
  const k2 = a ? ((t - 0.08) % 2.3) / 2.3 : 1;
  const ch = a && k2 > 0 && k2 < 0.3 ? Math.abs(Math.sin((k2 / 0.3) * Math.PI * 3)) * (1 - k2 / 0.3) : 0;
  const cj = live ? bell(tau / 0.62) : 0;
  c.put(p.crown, 1, top - 9 - gap - 7 * ch - 30 * cj * a - (a ? 0.8 * br : 0), (live ? TAU * outCubic(tau / 0.62) : 0) * a + 0.1 * kn, 1 + 0.2 * cj * a, 1 + 0.2 * cj * a, 0.5, 1);
  const sw = a ? 0.5 * kn + 0.06 * Math.sin(t * 2.3) + 0.5 * land : 0;
  c.save();
  c.translate(0, top + 24 - gap * 0.5);
  c.rotate(sw);
  c.put(p.lks, 0, 0, 0, 1, 1, 0.5, 0);
  c.put(p.lkb, 0, 7, 0, 1, 1, 0.5, 0);
  c.put(p.lkh, 0, 14, 0, 1, 1, 0.5, 0);
  c.restore();
  c.restore();
  twinkles(c, a, t, [[-46, -30, 0], [48, -6, 2.2], [-30, 52, 4.1], [34, -52, 1.2]]);
}

function emptybox(c: Painter, tau: number, a: number, t: number): void {
  const p = P!;
  const live = a && tau < 3.2, hop = live ? ring(tau, 10, 3.4) * clamp01(tau * 9) : 0, by = 62;
  const lift = live ? bell(tau / 1.5) : 0;
  const lidY = by - p.ebox.h * 0.86 - 6 - 46 * lift * a - (a ? 3 * Math.sin(t * 1.8) : 0);
  if (live && tau > 0.1 && tau < 1.5) {
    const u = (tau - 0.1) / 1.4;
    c.put(p.puff, -6 + 16 * u, by - p.ebox.h * 0.7 - 54 * outCubic(u), -0.2 * u, 0.45 + 0.8 * outCubic(u), 0.45 + 0.8 * outCubic(u), 0.5, 0.5, 0.9 * (1 - inCubic(u)));
  }
  c.put(p.ebox, 0, by, 0, 1 + 0.06 * hop * a, 1 - 0.07 * hop * a, 0.5, 1);
  if (a) {
    const m = live ? clamp01((tau - 0.25) / 2.4) : 1, out = live ? outCubic(m * 1.6) : 1, an = t * 2.3;
    const flap = 0.35 + 0.65 * Math.abs(Math.sin(t * 17));
    const mx = 46 * Math.sin(an) * out, my = by - p.ebox.h * 0.8 - 62 * out + 14 * Math.sin(an * 2) * out;
    if (!live || tau > 0.25) c.put(p.moth, mx, my, 0.35 * Math.cos(an), flap * (0.4 + 0.6 * out), 0.4 + 0.6 * out);
  }
  c.put(p.elid, 20 * lift * a, lidY, -0.12 - 0.5 * lift * a + (a ? 0.04 * Math.sin(t * 1.3) : 0), 1, 1, 0.5, 0.8);
}

function bigstar(c: Painter, x: number, y: number, tau: number, a: number, t: number, sc = 1, ph = 0): void {
  const p = P!;
  const live = a && tau < 4, j = live ? bell(tau / 0.6) : 0, k = live ? ring(tau - 0.6, 14, 4) * clamp01((tau - 0.6) * 20) : 0;
  const rot = (a ? 0.1 * Math.sin(t * 1.5 + ph) : 0) + (live ? TAU * outCubic(tau / 0.6) * a : 0);
  const s = sc * (1 + (a ? 0.05 * Math.sin(t * 2.3 + ph) : 0) + 0.22 * j * a + 0.1 * k * a);
  c.put(p.bstar, x, y - 22 * j * a, rot, s);
  if (a) {
    c.glowOn(0.12 + 0.1 * Math.sin(t * 2.3 + ph) + 0.5 * j);
    c.put(p.bstar, x, y - 22 * j * a, rot, s);
    c.glowOff();
  }
}
function starticket(c: Painter, tau: number, a: number, t: number): void {
  const p = P!;
  const live = a && tau < 5, snap = live ? ring(tau, 12, 4) * clamp01(tau * 10) : 0;
  c.save();
  c.translate(0, 4);
  c.rotate(-9 * D2R + 0.09 * snap * a);
  c.scale(1 + 0.1 * snap * a);
  c.put(p.sticket, 0, 0);
  bigstar(c, 0, -2, tau, a, t, 0.62);
  const sp = live ? outBack((tau - 0.2) / 0.3, 3) * Math.exp(-Math.max(0, tau - 0.5) * 1.6) : 0;
  c.put(p.star, p.sticket.w * 0.38, -p.sticket.h * 0.42, (a ? 0.2 * Math.sin(t * 1.8) : 0) + sp * 1.2, 0.3 + (a ? 0.2 * Math.sin(t * 2.6) : 0.4) + 0.9 * sp * a);
  c.restore();
  twinkles(c, a, t, [[-52, -34, 0], [54, 30, 2.3]]);
}
function star1(c: Painter, tau: number, a: number, t: number): void {
  bigstar(c, 0, 6, tau, a, t, 1.05);
  twinkles(c, a, t, [[-40, -30, 0], [42, 24, 2.3]]);
}
function star3(c: Painter, tau: number, a: number, t: number): void {
  for (const [x, y, sc, d, ph] of [[-34, -14, 0.66, 0.12, 1.7], [34, -14, 0.66, 0.24, 3.1]]) bigstar(c, x, y, a && tau - d >= 0 ? tau - d : 99, a, t, sc, ph);
  bigstar(c, 0, 16, tau, a, t, 0.92);
  twinkles(c, a, t, [[-58, 10, 0], [58, -34, 2.3], [0, -50, 4.2]]);
}
function heap(c: Painter, tau: number, a: number, t: number, jack: boolean): void {
  const p = P!;
  const live = a && tau < 5, jump = live ? Math.abs(Math.sin(tau * 7.2)) * Math.exp(-tau * 2) * clamp01(tau * 9) : 0;
  const hp = jack ? p.sheap2 : p.sheap, by = 62;
  if (a) {
    c.glowOn(0.3 + 0.2 * Math.sin(t * 2.4) + 0.4 * jump);
    c.put(p.spark, 0, 0, t * 0.5, 2 + 0.5 * jump);
    c.glowOff();
  }
  c.put(hp, 0, by - 8 * jump * a, 0, 1 + 0.06 * jump * a, 1 + 0.1 * jump * a, 0.5, 1);
  bigstar(c, 0, by - hp.h * 0.82, tau, a, t, jack ? 0.7 : 0.62);
  if (jack) {
    const cj = live ? bell(tau / 0.62) : 0;
    c.put(p.crown, 34, by - hp.h * 0.9 - 30 * cj * a - (a ? 2 * Math.sin(t * 2.1) : 0), 0.25 + (live ? TAU * outCubic(tau / 0.62) : 0) * a, 1 + 0.25 * cj * a);
  }
  if (live && tau < 1.1)
    for (let n = 0; n < (jack ? 7 : 4); n++) {
      const u = clamp01((tau - n * 0.05) / 0.9), dir = (n - (jack ? 3 : 1.5)) / 2;
      if (u <= 0 || u >= 1) continue;
      c.put(p.scoin, dir * 60 * u, by - 40 - 120 * u + 150 * u * u, u * 8 + n, 0.95, 0.95 * Math.abs(Math.cos(u * 10 + n)) + 0.05, 0.5, 0.5, 1 - inCubic(u));
    }
  twinkles(c, a, t, [[-50, 20, 0], [52, 6, 2.2], [0, 66, 4.1]]);
}

const RIGS: Record<Rig, Fn> = {
  clapper: (c, u, a, t) => clapper(c, u, a, t),
  ticketFan: (c, u, a, t) => ticket(c, u, a, t, true),
  tag: (c, u, a, t) => tag(c, u, a, t, false),
  emptyBox: emptybox,
  stack,
  ticket: (c, u, a, t) => ticket(c, u, a, t, false),
  tagBig: (c, u, a, t) => tag(c, u, a, t, true),
  chest,
  starTicket: starticket,
  star: star1,
  stars3: star3,
  heap: (c, u, a, t) => heap(c, u, a, t, false),
  jackpot: (c, u, a, t) => heap(c, u, a, t, true),
};

/** Draws one prize rig at the painter's current origin. */
export function drawRig(c: Painter, rig: Rig, tau: number, a: number, t: number): void {
  rigParts();
  c.save();
  if (rig === "chest") c.translate(0, -6);
  if (rig === "emptyBox") c.translate(0, -8);
  c.scale(rigScale[rig]);
  RIGS[rig](c, tau, a, t);
  c.restore();
}

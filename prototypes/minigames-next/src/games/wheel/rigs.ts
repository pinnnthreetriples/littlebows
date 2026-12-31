// Prize rigs: every prize is assembled from separately drawn parts and each part has its own motion (old ds/rigs/*).
// draw(p, rig, tau, a, t): tau = seconds since the prize was "called" (99 = at rest), a = 0..1 life, t = running time.
// The prize is drawn around (0,0) in a box of about 160 px.
import type { Rig } from "../../design/catalog";
import { rigScale } from "../../design/catalog";
import { Container } from "pixi.js";
import { bakeParts, Painter, type Part } from "../../ui/pixi/painter";
import { rigsLook } from "../../design/parts/rigs";
import { bell, clamp01, D2R, inCubic, outBack, outCubic, ring, TAU } from "../../fx/curves";
import { probeHook } from "../../core/probe";
import type { StarRigs } from "./starRigs";
import type { StarRig } from "../../design/parts/starRigs";
const LK = rigsLook;

const LIST = rigsLook.parts;
type K = keyof typeof LIST;
type Src = Record<K, [import("../../design/art").ArtName, number]>;
/** the parts the rig being drawn takes: the wheel's own (`BASE`), or the set of a prize shown bigger (`fineParts`) */
let P: Record<K, Part> | null = null;
let BASE: Record<K, Part> | null = null;
/** Bakes the parts once (needs the core bundle). */
export function rigParts(): Record<K, Part> {
  if (!BASE) BASE = bakeParts(LIST as unknown as Src);
  return BASE;
}

// A prize shown bigger than on the wheel (the win window's: 1.2–1.45 times) stretched the wheel's parts over more
// pixels than they have, and every edge of it was soft (owner 2026-12-20: «подарки нечёткие»). Such a prize takes its
// parts from a set baked at its own size. A set starts as the wheel's own parts and its rig's parts are replaced one
// by one (`fineSteps`: a step a frame while nothing moves, or all at once as the window is built), so a part is never
// baked in the middle of the show: one not replaced yet is drawn from the wheel's.
// The atlas cannot give a piece back, so the sets stay for the session: one per size step, only the parts of the rigs
// that were won (all of them at one size: about one atlas page).
/** every part a rig draws at any moment of its show (tests/e2e/rig-parts.spec.ts holds the lists to the code) */
const RIG_PARTS: Record<Exclude<Rig, StarRig>, readonly K[]> = {
  clapper: ["body", "play", "stick", "spark"],
  stack: ["body", "play", "stick", "spark"],
  tag: ["ringp", "tag", "pct", "spark"],
  tagBig: ["ringp", "tag", "pct", "coin", "spark"],
  ticket: ["ticket", "arrow", "star"],
  ticketFan: ["ticket", "arrow", "star"],
  chest: ["box", "lid", "crown", "lks", "lkb", "lkh", "spark"],
  emptyBox: ["ebox", "elid", "puff", "moth"],
  starTicket: ["sticket", "bstar", "star", "spark"],
  star: ["bstar", "spark"],
  stars3: ["bstar", "spark"],
  heap: ["sheap", "bstar", "scoin", "spark"],
};
/** The regular-size parts, including the ones a closed chest has not drawn yet. */
export function baseRigParts(rig: Exclude<Rig, StarRig>): Part[] {
  const parts = rigParts();
  return RIG_PARTS[rig].map((key) => parts[key]);
}

/** The star prizes' own code and data come with the secret room's script, not with the start (`plugStars` in
 *  scenes/room.ts): until then, and until their pictures are here, such a prize stands as the plain heap. */
let stars: StarRigs | null = null;
export const plugStars = (s: StarRigs): void => void (stars = s);
const isStarRig = (rig: Rig): rig is StarRig => !(rig in RIG_PARTS);
/** the star prizes' part when `rig` is one of them and can be drawn as itself */
export const starsFor = (rig: Rig): StarRigs | null => (isStarRig(rig) && stars?.ready(rig) ? stars : null);
const shown = (rig: Rig): Rig => (isStarRig(rig) && !starsFor(rig) ? "heap" : rig);
const fine = new Map<number, { parts: Record<K, Part>; done: Set<K> }>();
function fineSet(k: number): { parts: Record<K, Part>; done: Set<K> } {
  let set = fine.get(k);
  if (!set) fine.set(k, (set = { parts: { ...rigParts() }, done: new Set() }));
  return set;
}
/** The size a prize's parts are baked at for a prize drawn `scale` times its wheel size: the next step up from it (a
 *  few sets, not one for every window size), never under the wheel's own; each part then goes as far as its art has. */
export const fineStep = (scale: number): number => Math.max(1, Math.min(LK.fine.max, Math.ceil(scale / LK.fine.grain - LK.fine.slack) * LK.fine.grain));
/** What is left to bake of a rig's parts at size `k`, one part a step. */
export function fineSteps(asked: Rig, k: number): (() => void)[] {
  if (k <= 1) return [];
  const rig = shown(asked);
  if (isStarRig(rig)) return stars!.steps(rig, k);
  const set = fineSet(k), src = LIST as unknown as Src;
  return RIG_PARTS[rig].filter((key) => !set.done.has(key)).map((key) => () => {
    if (set.done.has(key)) return;
    set.done.add(key);
    set.parts[key] = bakeParts({ [key]: src[key] } as Src, k)[key];
  });
}

type Fn = (c: Painter, tau: number, a: number, t: number) => void;

function twinkles(c: Painter, a: number, t: number, pts: readonly (readonly number[])[]): void {
  const p = P!;
  if (a)
    for (const [sx, sy, ph] of pts) {
      const tw = Math.pow(Math.max(0, Math.sin(t * LK.if.k2 + ph)), LK.if.k1);
      if (tw > LK.if.k3) {
        c.glowOn(tw);
        c.put(p.spark, sx, sy, t, LK.if.k4 * tw);
        c.glowOff();
      }
    }
}

function clapper(c: Painter, tau: number, a: number, t: number, ph = 0): void {
  const p = P!;
  const HIT = LK.clapper.k1, x0 = -p.body.w / 2, by = 16, top = by - p.body.h / 2;
  let ang = -LK.clapper.k2;
  if (a && tau < 3)
    ang = tau < LK.if.k9 ? -LK.if.k7 - LK.if.k14 * outCubic(tau / LK.if.k9) : tau < HIT ? -LK.if.k11 + LK.if.k11 * inCubic((tau - LK.if.k9) / (HIT - LK.if.k9)) : -LK.if.k7 + LK.if.k7 * ring(tau - HIT, LK.if.k6, LK.if.k5);
  else if (a) ang += LK.if.k18 * Math.sin(t * LK.if.k17 + ph);
  const hit = a && tau >= HIT ? ring(tau - HIT, LK.if.k20, LK.if.k19) : 0;
  c.save();
  c.translate(0, 4 * hit * a);
  c.put(p.body, 0, by + p.body.h / 2, 0, 1 + LK.if.k22 * hit * a, 1 - LK.if.k21 * hit * a, 0.5, 1);
  const pop = a && tau >= HIT ? Math.exp(-(tau - HIT) * LK.if.k24) * Math.abs(Math.cos((tau - HIT) * LK.if.k23)) : 0;
  const idle = a ? LK.if.k26 * Math.sin(t * LK.if.k25 + ph) : 0;
  c.put(p.play, 3, by + p.body.h * LK.if.k30, LK.if.k29 * ring(tau - HIT, 16, LK.if.k28) * a, 1 + idle + LK.if.k27 * pop * a);
  if (pop > LK.if.k31) {
    c.glowOn(pop * LK.if.k32 * a);
    c.put(p.play, 3, by + p.body.h * LK.if.k30, 0, 1 + LK.if.k27 * pop);
    c.glowOff();
  }
  c.put(p.stick, x0 + p.body.w * LK.if.k35, top - LK.if.k28, ang * D2R, 1, 1, LK.if.k35, 0.5);
  c.restore();
  if (a && tau >= HIT - LK.if.k39 && tau < HIT + LK.if.k38) {
    const u = (tau - HIT + LK.if.k39) / LK.if.k27;
    c.glowOn(bell(u));
    c.put(p.spark, x0 + p.body.w * LK.if.k46, top - LK.if.k1 - LK.if.k1 * u, u * LK.if.k43, LK.if.k2 * bell(u));
    c.glowOff();
  } else if (a) {
    const tw = Math.pow(Math.max(0, Math.sin(t * LK.if.k48 + ph * 3)), LK.if.k47);
    if (tw > LK.if.k3) {
      c.glowOn(tw);
      c.put(p.spark, x0 + p.body.w * LK.if.k32, by + 4, t, LK.if.k4 * tw);
      c.glowOff();
    }
  }
}

function tag(c: Painter, tau: number, a: number, t: number, big: boolean): void {
  const p = P!;
  const px = 4, py = -LK.tag.k2, live = a && tau < LK.tag.k1;
  const sw = live ? (big ? LK.tag.k8 : 0.5) * Math.sin(tau * (big ? LK.tag.k7 : LK.tag.k6) + (big ? 0.5 : 0)) * Math.exp(-tau * (big ? LK.tag.k5 : LK.tag.k4)) * clamp01(tau * LK.tag.k3) : 0;
  const ang = LK.tag.k11 * D2R + sw * a + (a ? LK.tag.k10 * Math.sin(t * LK.tag.k9 + (big ? 2 : 0)) : 0);
  const hop = big && live ? LK.tag.k13 * bell(tau / LK.tag.k12) * a : 0;
  c.save();
  c.translate(0, -hop);
  c.put(p.ringp, px + LK.tag.k11, py - LK.tag.ringLift, -sw * LK.tag.k14 * a);
  c.save();
  c.translate(px, py);
  c.rotate(ang);
  c.put(p.tag, 0, 0, 0, 1, 1, 0.5, LK.tag.k16);
  const pop = live ? ring(tau - LK.tag.k18, LK.tag.k20, LK.tag.k19) * clamp01((tau - LK.tag.k18) * LK.tag.k17) : 0;
  c.put(p.pct, 0, p.tag.h * LK.tag.k26, -LK.tag.k18 + LK.tag.k24 * pop * a, 1 + (big ? LK.tag.k23 : LK.tag.k22) * Math.abs(pop) * a);
  if (a && Math.abs(pop) > LK.if.k21) {
    c.glowOn(Math.abs(pop) * LK.if.k53 * a);
    c.put(p.pct, 0, p.tag.h * LK.if.k57, -LK.if.k30 + LK.if.k54 * pop, 1 + LK.if.k54 * Math.abs(pop));
    c.glowOff();
  }
  c.restore();
  if (big && live && tau < LK.if.k58)
    for (let n = 0; n < 3; n++) {
      const u = clamp01((tau - n * LK.if.k22) / LK.if.k32), dir = n - 1;
      if (u <= 0 || u >= 1) continue;
      c.put(p.coin, px + dir * LK.if.k69 * u, py + LK.if.k68 - LK.if.k67 * u + LK.if.k66 * u * u, u * LK.if.k23 * (dir || 1), (0.5 + 0.5 * bell(u)) * Math.abs(Math.cos(u * LK.if.k23 + n)) * LK.if.k61 + LK.if.k29, LK.if.k61, 0.5, 0.5, 1 - inCubic(u));
    }
  c.restore();
  if (a) {
    const tw = Math.pow(Math.max(0, Math.sin(t * LK.if.k71 + (big ? 1 : 4))), LK.if.k7);
    if (tw > LK.if.k3) {
      c.glowOn(tw);
      c.put(p.spark, px - LK.if.k14, py + LK.if.k74, t * LK.if.k32, 0.5 * tw);
      c.glowOff();
    }
  }
}

function ticket(c: Painter, tau: number, a: number, t: number, three: boolean): void {
  const p = P!;
  const live = a && tau < LK.ticket.k3, snap = live ? ring(tau, LK.ticket.k2, 4) * clamp01(tau * 10) : 0, base = -LK.ticket.k1 * D2R;
  if (three) {
    const fan = LK.if.k4 + (live ? LK.if.k80 * Math.exp(-tau * LK.if.k79) * Math.abs(Math.sin(tau * LK.if.k19)) * a : 0) + (a ? LK.if.k26 * Math.sin(t * LK.if.k76) : 0);
    for (const dir of [-1, 1]) c.put(p.ticket, dir * 10, -2, base + dir * LK.if.k85 * fan * D2R, LK.if.k83, LK.if.k83, 0.5, LK.if.k71);
  }
  c.save();
  c.translate(0, three ? 10 : 2);
  c.rotate(base + LK.if.k86 * snap * a);
  c.scale(1 + LK.if.k29 * snap * a);
  c.put(p.ticket, 0, 0);
  const spin = (a ? t * LK.if.k61 : 0) + (live ? TAU * outBack(tau / LK.if.k80, LK.if.k88) * a : 0);
  c.put(p.arrow, 0, -1, spin, 1 + LK.if.k91 * Math.abs(snap) * a);
  if (live && tau < LK.if.k32) {
    c.glowOn(bell(tau / LK.if.k32) * LK.if.k4 * a);
    c.put(p.arrow, 0, -1, spin, LK.if.k95);
    c.glowOff();
  }
  const sp = live ? outBack((tau - LK.if.k98) / LK.if.k54, 3) * Math.exp(-Math.max(0, tau - 0.5) * LK.if.k96) : 0;
  const tw = a ? LK.if.k102 + LK.if.k98 * Math.sin(t * LK.if.k100) : LK.if.k54;
  c.put(p.star, p.ticket.w * LK.if.k109, -p.ticket.h * LK.if.k38, (a ? LK.if.k98 * Math.sin(t * LK.if.k106) : 0) + sp * LK.if.k105, tw + LK.if.k61 * sp * a + (a ? 0 : LK.if.k103));
  c.restore();
}

function stack(c: Painter, tau: number, a: number, t: number): void {
  const lift = a && tau < 3 ? LK.stack.k1 * bell(tau / 0.5) * a : 0;
  for (const [x, y, rot, sc, d, ph] of rigsLook.tables.stack.items) {
    c.save();
    c.translate(x * (1 + lift * LK.for.k4), y - lift * (sc < LK.for.k3 ? LK.for.k2 : LK.for.k1));
    c.rotate((rot + (a ? LK.for.k6 * Math.sin(t * LK.for.k5 + ph) : 0)) * D2R);
    c.scale(sc);
    clapper(c, a ? (tau - d < 0 ? LK.for.k7 : tau - d) : LK.for.k7, a, t, ph);
    c.restore();
  }
}

function chest(c: Painter, tau: number, a: number, t: number): void {
  const p = P!;
  const live = a && tau < LK.chest.k4, land = live ? ring(tau, LK.chest.k3, LK.chest.k2) * clamp01(tau * LK.chest.k1) : 0;
  const jump = live ? Math.abs(Math.sin(tau * LK.chest.k6)) * Math.exp(-tau * 2) * clamp01(tau * LK.chest.k1) : 0;
  const k = a ? (t % LK.chest.k7) / LK.chest.k7 : 1;
  const kn = a && k < LK.chest.k9 ? Math.sin((k / LK.chest.k9) * Math.PI * LK.chest.k4) * (1 - k / LK.chest.k9) : 0;
  const gap = a ? Math.max(0, kn) * LK.chest.k4 + 4 * Math.abs(land) : 0;
  const br = a ? Math.sin(t * LK.chest.k14) : 0;
  const bot = 60, top = bot - p.box.h, sq = LK.chest.k16 * land * a + LK.chest.k15 * br;
  c.save();
  c.translate(LK.chest.k18 * kn, -LK.chest.k17 * jump * a);
  c.rotate(LK.chest.k19 * kn);
  c.put(p.box, 0, bot, 0, 1 + sq, 1 - sq, 0.5, 1);
  if (gap > LK.if.k54) {
    c.glowOn(Math.min(1, gap / 4));
    c.put(p.spark, 0, top + LK.if.k14, 0, LK.if.k112, 0.5 + gap * LK.if.k26);
    c.put(p.spark, 0, top + LK.if.k117, t * LK.if.k116, LK.if.k71 + gap * LK.if.k29);
    c.glowOff();
  }
  const ly = top + LK.if.k74 - gap - 3 * sq * p.box.h * LK.if.k29, la = (-LK.if.k61 * Math.max(0, kn) - 2 * land * a) * D2R * 3;
  c.put(p.lid, -p.lid.w * LK.if.k27, ly, la, 1 + sq * LK.if.k53, 1, LK.if.k21, 1);
  const k2 = a ? ((t - LK.if.k21) % LK.if.k124) / LK.if.k124 : 1;
  const ch = a && k2 > 0 && k2 < LK.if.k54 ? Math.abs(Math.sin((k2 / LK.if.k54) * Math.PI * 3)) * (1 - k2 / LK.if.k54) : 0;
  const cj = live ? bell(tau / LK.if.k130) : 0;
  c.put(p.crown, 1, top - LK.if.k23 - gap - LK.if.k137 * ch - LK.if.k74 * cj * a - (a ? LK.if.k32 * br : 0), (live ? TAU * outCubic(tau / LK.if.k130) : 0) * a + LK.if.k29 * kn, 1 + LK.if.k98 * cj * a, 1 + LK.if.k98 * cj * a, 0.5, 1);
  const sw = a ? 0.5 * kn + LK.if.k140 * Math.sin(t * LK.if.k124) + 0.5 * land : 0;
  c.save();
  c.translate(0, top + LK.if.k14 - gap * 0.5);
  c.rotate(sw);
  c.put(p.lks, 0, 0, 0, 1, 1, 0.5, 0);
  c.put(p.lkb, 0, LK.if.k137, 0, 1, 1, 0.5, 0);
  c.put(p.lkh, 0, LK.if.k1, 0, 1, 1, 0.5, 0);
  c.restore();
  c.restore();
  twinkles(c, a, t, rigsLook.tables.chest.twinkles);
}

function emptybox(c: Painter, tau: number, a: number, t: number): void {
  const p = P!;
  const live = a && tau < LK.emptybox.k4, hop = live ? ring(tau, 10, LK.emptybox.k3) * clamp01(tau * LK.emptybox.k2) : 0, by = LK.emptybox.k1;
  const lift = live ? bell(tau / LK.emptybox.k5) : 0;
  const lidY = by - p.ebox.h * LK.emptybox.k9 - LK.emptybox.k8 - LK.emptybox.k7 * lift * a - (a ? 3 * Math.sin(t * LK.emptybox.k6) : 0);
  if (live && tau > LK.if.k29 && tau < LK.if.k2) {
    const u = (tau - LK.if.k29) / LK.if.k76;
    c.put(p.puff, -LK.if.k156 + LK.if.puffDrift * u, by - p.ebox.h * LK.if.k116 - LK.if.k154 * outCubic(u), -LK.if.k98 * u, LK.if.k103 + LK.if.k32 * outCubic(u), LK.if.k103 + LK.if.k32 * outCubic(u), 0.5, 0.5, LK.if.k61 * (1 - inCubic(u)));
  }
  c.put(p.ebox, 0, by, 0, 1 + LK.if.k140 * hop * a, 1 - LK.if.k22 * hop * a, 0.5, 1);
  if (a) {
    const m = live ? clamp01((tau - LK.if.k102) / LK.if.k43) : 1, out = live ? outCubic(m * LK.if.k96) : 1, an = t * LK.if.k124;
    const flap = LK.if.k165 + LK.if.k164 * Math.abs(Math.sin(t * LK.if.k163));
    const mx = LK.if.k169 * Math.sin(an) * out, my = by - p.ebox.h * LK.if.k32 - LK.if.k167 * out + LK.if.k1 * Math.sin(an * 2) * out;
    if (!live || tau > LK.if.k102) c.put(p.moth, mx, my, LK.if.k165 * Math.cos(an), flap * (LK.if.k38 + LK.if.k53 * out), LK.if.k38 + LK.if.k53 * out);
  }
  c.put(p.elid, LK.if.k7 * lift * a, lidY, -LK.if.k30 - 0.5 * lift * a + (a ? LK.if.k31 * Math.sin(t * LK.if.k88) : 0), 1, 1, 0.5, LK.if.k32);
}

function bigstar(c: Painter, x: number, y: number, tau: number, a: number, t: number, sc = 1, ph = 0): void {
  const p = P!;
  const live = a && tau < 4, j = live ? bell(tau / LK.bigstar.k2) : 0, k = live ? ring(tau - LK.bigstar.k2, LK.bigstar.k3, 4) * clamp01((tau - LK.bigstar.k2) * LK.bigstar.k1) : 0;
  const rot = (a ? LK.bigstar.k8 * Math.sin(t * LK.bigstar.k7 + ph) : 0) + (live ? TAU * outCubic(tau / LK.bigstar.k2) * a : 0);
  const s = sc * (1 + (a ? LK.bigstar.k12 * Math.sin(t * LK.bigstar.k11 + ph) : 0) + LK.bigstar.k10 * j * a + LK.bigstar.k8 * k * a);
  c.put(p.bstar, x, y - LK.bigstar.k13 * j * a, rot, s);
  if (a) {
    c.glowOn(LK.if.k30 + LK.if.k29 * Math.sin(t * LK.if.k124 + ph) + 0.5 * j);
    c.put(p.bstar, x, y - LK.if.k117 * j * a, rot, s);
    c.glowOff();
  }
}
function starticket(c: Painter, tau: number, a: number, t: number): void {
  const p = P!;
  const live = a && tau < LK.starticket.k2, snap = live ? ring(tau, LK.starticket.k1, 4) * clamp01(tau * 10) : 0;
  c.save();
  c.translate(0, 4);
  c.rotate(-LK.starticket.k4 * D2R + LK.starticket.k3 * snap * a);
  c.scale(1 + LK.starticket.k5 * snap * a);
  c.put(p.sticket, 0, 0);
  bigstar(c, 0, -2, tau, a, t, LK.bigstar.k14);
  const sp = live ? outBack((tau - LK.bigstar.k17) / LK.bigstar.k16, 3) * Math.exp(-Math.max(0, tau - 0.5) * LK.bigstar.k15) : 0;
  c.put(p.star, p.sticket.w * LK.bigstar.k27, -p.sticket.h * LK.bigstar.k26, (a ? LK.bigstar.k17 * Math.sin(t * LK.bigstar.k24) : 0) + sp * LK.bigstar.k23, LK.bigstar.k16 + (a ? LK.bigstar.k17 * Math.sin(t * LK.bigstar.k20) : LK.bigstar.k19) + LK.bigstar.k18 * sp * a);
  c.restore();
  twinkles(c, a, t, rigsLook.tables.starTicket.twinkles);
}
function star1(c: Painter, tau: number, a: number, t: number): void {
  bigstar(c, 0, LK.bigstar.k29, tau, a, t, LK.bigstar.k28);
  twinkles(c, a, t, rigsLook.tables.star.twinkles);
}
function star3(c: Painter, tau: number, a: number, t: number): void {
  for (const [x, y, sc, d, ph] of rigsLook.tables.stars3.items) bigstar(c, x, y, a && tau - d >= 0 ? tau - d : LK.for.k7, a, t, sc, ph);
  bigstar(c, 0, 16, tau, a, t, LK.bigstar.k30);
  twinkles(c, a, t, rigsLook.tables.stars3.twinkles);
}
function heap(c: Painter, tau: number, a: number, t: number): void {
  const p = P!;
  const live = a && tau < LK.heap.k3, jump = live ? Math.abs(Math.sin(tau * LK.heap.k2)) * Math.exp(-tau * 2) * clamp01(tau * LK.heap.k1) : 0;
  const hp = p.sheap, by = LK.heap.k4;
  if (a) {
    c.glowOn(LK.if.k54 + LK.if.k98 * Math.sin(t * LK.if.k43) + LK.if.k38 * jump);
    c.put(p.spark, 0, 0, t * 0.5, 2 + 0.5 * jump);
    c.glowOff();
  }
  c.put(hp, 0, by - LK.if.k191 * jump * a, 0, 1 + LK.if.k140 * jump * a, 1 + LK.if.k29 * jump * a, 0.5, 1);
  bigstar(c, 0, by - hp.h * LK.bigstar.k33, tau, a, t, LK.bigstar.k14);
  if (live && tau < LK.if.k71)
    for (let n = 0; n < 4; n++) {
      const u = clamp01((tau - n * LK.if.k26) / LK.if.k61), dir = (n - LK.if.k2) / 2;
      if (u <= 0 || u >= 1) continue;
      c.put(p.scoin, dir * LK.if.coinSpread * u, by - LK.if.k68 - LK.if.k66 * u + LK.if.k209 * u * u, u * LK.if.k191 + n, LK.if.k58, LK.if.k58 * Math.abs(Math.cos(u * LK.if.coinSpin + n)) + LK.if.k26, 0.5, 0.5, 1 - inCubic(u));
    }
  twinkles(c, a, t, rigsLook.tables.heap.twinkles);
}

const RIGS: Record<Exclude<Rig, StarRig>, Fn> = {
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
  heap,
};

/** Draws one prize rig at the painter's current origin. `k`: with parts baked this many times finer (`fineStep`), for a
 *  prize shown bigger than on the wheel. */
export function drawRig(c: Painter, rig: Rig, tau: number, a: number, t: number, k = 1): void {
  c.save();
  if (rig === "chest") c.translate(0, -LK.if.k156);
  if (rig === "emptyBox") c.translate(0, -LK.if.k191);
  const own = shown(rig);
  c.scale(rigScale[own]);
  if (isStarRig(own)) stars!.draw(c, own, rigParts().spark, tau, a, t, k);
  else {
    P = k > 1 ? fineSet(k).parts : rigParts();
    RIGS[own](c, tau, a, t);
  }
  c.restore();
}

/** The check of RIG_PARTS (tests/e2e/rig-parts.spec.ts): every rig's whole show is played into nothing and the parts it
 *  took that its list does not name are returned («chest: coin»). Empty: the lists are whole. */
function unlistedParts(): string[] {
  const out = new Set<string>();
  const n = new Container(), g = new Container();
  const p = new Painter(n, g), base = rigParts();
  for (const rig of Object.keys(RIG_PARTS) as Exclude<Rig, StarRig>[]) {
    const seen = new Proxy(base, { get: (o, key) => (RIG_PARTS[rig].includes(key as K) || out.add(`${rig}: ${String(key)}`), o[key as K]) });
    for (let tau = 0; tau <= LK.fine.show; tau += LK.fine.tick) {
      p.begin();
      P = seen;
      c0(p, rig, tau, tau * LK.fine.clock);
    }
  }
  n.destroy({ children: true });
  g.destroy({ children: true });
  return [...out];
}
// a check of the demo build only (tests/e2e/rig-parts.spec.ts): not in the script the players get
if (import.meta.env.MODE !== "bot") probeHook("unlistedRigParts", unlistedParts);
const c0 = (c: Painter, rig: Exclude<Rig, StarRig>, tau: number, t: number): void => {
  c.save();
  c.scale(rigScale[rig]);
  RIGS[rig](c, tau, 1, t);
  c.restore();
};

/** The box a rig really covers at rest (its parts without their shadows), in the units it is drawn in. Measured once. */
const boxes = new Map<Rig, { x: number; y: number; w: number; h: number }>();
export function rigBox(rig: Rig): { x: number; y: number; w: number; h: number } {
  let b = boxes.get(rig);
  if (!b) {
    const n = new Container(), g = new Container();
    const p = new Painter(n, g);
    p.box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    p.begin();
    drawRig(p, rig, LK.rest, 1, 0);
    const k = p.box;
    b = { x: k.x0, y: k.y0, w: k.x1 - k.x0, h: k.y1 - k.y0 };
    // the heap standing in for a star prize is not that prize's size: measured again once its pictures are here
    if (!isStarRig(rig) || starsFor(rig)) boxes.set(rig, b);
    n.destroy({ children: true });
    g.destroy({ children: true });
  }
  return b;
}

// Prize pictures: the layers of every rig (picture and size), their twinkle spots and the idle/win motion tables
// (design system; every value of its look lives here). The numbers inside each rig's drawing code are grouped by the
// drawing function that uses them, in the order they appear there.
export const rigsLook = {
  /** the time since a prize was called that means "at rest" (as the wheel's idle prizes) */
  rest: 99,
  /** every layer: [picture, size in px] */
  /** a prize shown bigger than on the wheel takes parts baked at its size: the next step of `grain` up (`slack` of a
   *  step over is let go), at most `max` times the wheel's. The parts' lists are checked by playing every rig's show of
   *  `show` s in ticks of `tick` s, its running clock `clock` times faster (every twinkle comes up) */
  fine: { grain: 0.05, slack: 0.1, max: 1.6, show: 6, tick: 0.04, clock: 7.3 },
  parts: {
    body: ["pc_body", 124], stick: ["pc_stick", 124], play: ["pc_play", 34], spark: ["pc_spark", 44],
    tag: ["pt_tag", 84], ringp: ["pt_ring", 46], pct: ["pt_pct", 46], coin: ["pt_coin", 26],
    box: ["ch_box", 126], lid: ["ch_lid", 126], crown: ["ch_crown", 40], lkb: ["lk_body", 22], lks: ["lk_shackle", 15], lkh: ["lk_hole", 9],
    ticket: ["tk_body", 136], arrow: ["tk_arrow", 54], star: ["tk_star", 28], sticket: ["tks_body", 136], bstar: ["rb_star", 92],
    sheap: ["st_heap", 150], scoin: ["st_coin", 34],
    ebox: ["eb_box", 120], elid: ["eb_lid", 112], puff: ["eb_puff", 70], moth: ["eb_moth", 64],
  },
  tables: {
  chest: { twinkles: [[-46, -30, 0], [48, -6, 2.2], [-30, 52, 4.1], [34, -52, 1.2]] as const },
  starTicket: { twinkles: [[-52, -34, 0], [54, 30, 2.3]] as const },
  star: { twinkles: [[-40, -30, 0], [42, 24, 2.3]] as const },
  stars3: { twinkles: [[-58, 10, 0], [58, -34, 2.3], [0, -50, 4.2]] as const, items: [[-34, -14, 0.66, 0.12, 1.7], [34, -14, 0.66, 0.24, 3.1]] as const },
  heap: { twinkles: [[-50, 20, 0], [52, 6, 2.2], [0, 66, 4.1]] as const },
  stack: { items: [[-33, -20, -13, 0.68, 0.13, 1.7], [33, -20, 13, 0.68, 0.26, 3.1], [0, 14, 0, 0.84, 0, 0]] as const },
  },
  if: {
    k1: 14, // const tw = Math.pow(Math.max(0, Math.sin(t * 1.5 + ph)), 14);
    k2: 1.5, // const tw = Math.pow(Math.max(0, Math.sin(t * 1.5 + ph)), 14);
    k3: 0.03, // if (tw > 0.03) {
    k4: 0.55, // c.put(p.spark, sx, sy, t, 0.55 * tw);
    k5: 4.6, // ang = tau < 0.17 ? -20 - 24 * outCubic(tau / 0.17) : tau < HIT ? -44 + 4
    k6: 13, // ang = tau < 0.17 ? -20 - 24 * outCubic(tau / 0.17) : tau < HIT ? -44 + 4
    k7: 20, // ang = tau < 0.17 ? -20 - 24 * outCubic(tau / 0.17) : tau < HIT ? -44 + 4
    k9: 0.17, // ang = tau < 0.17 ? -20 - 24 * outCubic(tau / 0.17) : tau < HIT ? -44 + 4
    k11: 44, // ang = tau < 0.17 ? -20 - 24 * outCubic(tau / 0.17) : tau < HIT ? -44 + 4
    k14: 24, // ang = tau < 0.17 ? -20 - 24 * outCubic(tau / 0.17) : tau < HIT ? -44 + 4
    k17: 1.9, // else if (a) ang += 2.2 * Math.sin(t * 1.9 + ph);
    k18: 2.2, // else if (a) ang += 2.2 * Math.sin(t * 1.9 + ph);
    k19: 6.5, // const hit = a && tau >= HIT ? ring(tau - HIT, 21, 6.5) : 0;
    k20: 21, // const hit = a && tau >= HIT ? ring(tau - HIT, 21, 6.5) : 0;
    k21: 0.08, // c.put(p.body, 0, by + p.body.h / 2, 0, 1 + 0.07 * hit * a, 1 - 0.08 * hi
    k22: 0.07, // c.put(p.body, 0, by + p.body.h / 2, 0, 1 + 0.07 * hit * a, 1 - 0.08 * hi
    k23: 9, // const pop = a && tau >= HIT ? Math.exp(-(tau - HIT) * 4.5) * Math.abs(Ma
    k24: 4.5, // const pop = a && tau >= HIT ? Math.exp(-(tau - HIT) * 4.5) * Math.abs(Ma
    k25: 3.1, // const idle = a ? 0.05 * Math.sin(t * 3.1 + ph) : 0;
    k26: 0.05, // const idle = a ? 0.05 * Math.sin(t * 3.1 + ph) : 0;
    k27: 0.42, // c.put(p.play, 3, by + p.body.h * 0.12, 0.1 * ring(tau - HIT, 16, 5) * a,
    k28: 5, // c.put(p.play, 3, by + p.body.h * 0.12, 0.1 * ring(tau - HIT, 16, 5) * a,
    k29: 0.1, // c.put(p.play, 3, by + p.body.h * 0.12, 0.1 * ring(tau - HIT, 16, 5) * a,
    k30: 0.12, // c.put(p.play, 3, by + p.body.h * 0.12, 0.1 * ring(tau - HIT, 16, 5) * a,
    k31: 0.04, // if (pop > 0.04) {
    k32: 0.8, // c.glowOn(pop * 0.8 * a);
    k35: 0.11, // c.put(p.stick, x0 + p.body.w * 0.11, top - 5, ang * D2R, 1, 1, 0.11, 0.5
    k38: 0.4, // if (a && tau >= HIT - 0.02 && tau < HIT + 0.4) {
    k39: 0.02, // if (a && tau >= HIT - 0.02 && tau < HIT + 0.4) {
    k43: 2.4, // c.put(p.spark, x0 + p.body.w * 0.92, top - 14 - 14 * u, u * 2.4, 1.5 * b
    k46: 0.92, // c.put(p.spark, x0 + p.body.w * 0.92, top - 14 - 14 * u, u * 2.4, 1.5 * b
    k47: 18, // const tw = Math.pow(Math.max(0, Math.sin(t * 1.25 + ph * 3)), 18);
    k48: 1.25, // const tw = Math.pow(Math.max(0, Math.sin(t * 1.25 + ph * 3)), 18);
    k53: 0.6, // c.glowOn(Math.abs(pop) * 0.6 * a);
    k54: 0.3, // c.put(p.pct, 0, p.tag.h * 0.43, -0.12 + 0.3 * pop, 1 + 0.3 * Math.abs(po
    k57: 0.43, // c.put(p.pct, 0, p.tag.h * 0.43, -0.12 + 0.3 * pop, 1 + 0.3 * Math.abs(po
    k58: 0.95, // if (big && live && tau < 0.95)
    k61: 0.9, // c.put(p.coin, px + dir * 58 * u, py + 40 - 92 * u + 120 * u * u, u * 9 *
    k66: 120, // c.put(p.coin, px + dir * 58 * u, py + 40 - 92 * u + 120 * u * u, u * 9 *
    k67: 92, // c.put(p.coin, px + dir * 58 * u, py + 40 - 92 * u + 120 * u * u, u * 9 *
    k68: 40, // c.put(p.coin, px + dir * 58 * u, py + 40 - 92 * u + 120 * u * u, u * 9 *
    k69: 58, // c.put(p.coin, px + dir * 58 * u, py + 40 - 92 * u + 120 * u * u, u * 9 *
    k71: 1.1, // const tw = Math.pow(Math.max(0, Math.sin(t * 1.1 + (big ? 1 : 4))), 20);
    k74: 30, // c.put(p.spark, px - 24, py + 30, t * 0.8, 0.5 * tw);
    k76: 1.4, // const fan = 0.55 + (live ? 0.75 * Math.exp(-tau * 2.1) * Math.abs(Math.s
    k79: 2.1, // const fan = 0.55 + (live ? 0.75 * Math.exp(-tau * 2.1) * Math.abs(Math.s
    k80: 0.75, // const fan = 0.55 + (live ? 0.75 * Math.exp(-tau * 2.1) * Math.abs(Math.s
    k83: 0.86, // for (const dir of [-1, 1]) c.put(p.ticket, dir * 10, -2, base + dir * 26
    k85: 26, // for (const dir of [-1, 1]) c.put(p.ticket, dir * 10, -2, base + dir * 26
    k86: 0.09, // c.rotate(base + 0.09 * snap * a);
    k88: 1.3, // const spin = (a ? t * 0.9 : 0) + (live ? TAU * outBack(tau / 0.75, 1.3) 
    k91: 0.16, // c.put(p.arrow, 0, -1, spin, 1 + 0.16 * Math.abs(snap) * a);
    k95: 1.08, // c.put(p.arrow, 0, -1, spin, 1.08);
    k96: 1.6, // const sp = live ? outBack((tau - 0.2) / 0.3, 3) * Math.exp(-Math.max(0, 
    k98: 0.2, // const sp = live ? outBack((tau - 0.2) / 0.3, 3) * Math.exp(-Math.max(0, 
    k100: 2.6, // const tw = a ? 0.25 + 0.2 * Math.sin(t * 2.6) : 0.3;
    k102: 0.25, // const tw = a ? 0.25 + 0.2 * Math.sin(t * 2.6) : 0.3;
    k103: 0.45, // c.put(p.star, p.ticket.w * 0.36, -p.ticket.h * 0.4, (a ? 0.2 * Math.sin(
    k105: 1.2, // c.put(p.star, p.ticket.w * 0.36, -p.ticket.h * 0.4, (a ? 0.2 * Math.sin(
    k106: 1.8, // c.put(p.star, p.ticket.w * 0.36, -p.ticket.h * 0.4, (a ? 0.2 * Math.sin(
    k109: 0.36, // c.put(p.star, p.ticket.w * 0.36, -p.ticket.h * 0.4, (a ? 0.2 * Math.sin(
    k112: 3.4, // c.put(p.spark, 0, top + 24, 0, 3.4, 0.5 + gap * 0.05);
    k116: 0.7, // c.put(p.spark, 0, top + 22, t * 0.7, 1.1 + gap * 0.1);
    k117: 22, // c.put(p.spark, 0, top + 22, t * 0.7, 1.1 + gap * 0.1);
    k124: 2.3, // const k2 = a ? ((t - 0.08) % 2.3) / 2.3 : 1;
    k130: 0.62, // const cj = live ? bell(tau / 0.62) : 0;
    k137: 7, // c.put(p.crown, 1, top - 9 - gap - 7 * ch - 30 * cj * a - (a ? 0.8 * br :
    k140: 0.06, // const sw = a ? 0.5 * kn + 0.06 * Math.sin(t * 2.3) + 0.5 * land : 0;
    k154: 54, // c.put(p.puff, -6 + 16 * u, by - p.ebox.h * 0.7 - 54 * outCubic(u), -0.2 
    k156: 6, // c.put(p.puff, -6 + 16 * u, by - p.ebox.h * 0.7 - 54 * outCubic(u), -0.2 
    k163: 17, // const flap = 0.35 + 0.65 * Math.abs(Math.sin(t * 17));
    k164: 0.65, // const flap = 0.35 + 0.65 * Math.abs(Math.sin(t * 17));
    k165: 0.35, // const flap = 0.35 + 0.65 * Math.abs(Math.sin(t * 17));
    k167: 62, // const mx = 46 * Math.sin(an) * out, my = by - p.ebox.h * 0.8 - 62 * out 
    k169: 46, // const mx = 46 * Math.sin(an) * out, my = by - p.ebox.h * 0.8 - 62 * out 
    k191: 8, // c.put(hp, 0, by - 8 * jump * a, 0, 1 + 0.06 * jump * a, 1 + 0.1 * jump *
    k209: 150, // c.put(p.scoin, dir * 60 * u, by - 40 - 120 * u + 150 * u * u, u * 8 + n,
    /** the puff drifts this far sideways; a coin flies out this far to each side; the coin's flip speed */
    puffDrift: 16, coinSpread: 60, coinSpin: 10,
  },
  clapper: {
    k1: 0.25, // const HIT = 0.25, x0 = -p.body.w / 2, by = 16, top = by - p.body.h / 2;
    k2: 20, // let ang = -20;
  },
  tag: {
    k1: 6, // const px = 4, py = -36, live = a && tau < 6;
    k2: 36, // const px = 4, py = -36, live = a && tau < 6;
    k3: 9, // const sw = live ? (big ? 0.66 : 0.5) * Math.sin(tau * (big ? 7 : 6.3) + 
    k4: 1.2, // const sw = live ? (big ? 0.66 : 0.5) * Math.sin(tau * (big ? 7 : 6.3) + 
    k5: 1.3, // const sw = live ? (big ? 0.66 : 0.5) * Math.sin(tau * (big ? 7 : 6.3) + 
    k6: 6.3, // const sw = live ? (big ? 0.66 : 0.5) * Math.sin(tau * (big ? 7 : 6.3) + 
    k7: 7, // const sw = live ? (big ? 0.66 : 0.5) * Math.sin(tau * (big ? 7 : 6.3) + 
    k8: 0.66, // const sw = live ? (big ? 0.66 : 0.5) * Math.sin(tau * (big ? 7 : 6.3) + 
    k9: 1.6, // const ang = 8 * D2R + sw * a + (a ? 0.045 * Math.sin(t * 1.6 + (big ? 2 
    k10: 0.045, // const ang = 8 * D2R + sw * a + (a ? 0.045 * Math.sin(t * 1.6 + (big ? 2 
    k11: 8, // const ang = 8 * D2R + sw * a + (a ? 0.045 * Math.sin(t * 1.6 + (big ? 2 
    k12: 0.36, // const hop = big && live ? 12 * bell(tau / 0.36) * a : 0;
    k13: 12, // const hop = big && live ? 12 * bell(tau / 0.36) * a : 0;
    k14: 0.35, // c.put(p.ringp, px + 8, py - 16, -sw * 0.35 * a);
    /** the ring hangs this far above the tag's hook */
    ringLift: 16,
    k16: 0.19, // c.put(p.tag, 0, 0, 0, 1, 1, 0.5, 0.19);
    k17: 20, // const pop = live ? ring(tau - 0.12, 15, 4.2) * clamp01((tau - 0.12) * 20
    k18: 0.12, // const pop = live ? ring(tau - 0.12, 15, 4.2) * clamp01((tau - 0.12) * 20
    k19: 4.2, // const pop = live ? ring(tau - 0.12, 15, 4.2) * clamp01((tau - 0.12) * 20
    k20: 15, // const pop = live ? ring(tau - 0.12, 15, 4.2) * clamp01((tau - 0.12) * 20
    k22: 0.24, // c.put(p.pct, 0, p.tag.h * 0.43, -0.12 + 0.3 * pop * a, 1 + (big ? 0.34 :
    k23: 0.34, // c.put(p.pct, 0, p.tag.h * 0.43, -0.12 + 0.3 * pop * a, 1 + (big ? 0.34 :
    k24: 0.3, // c.put(p.pct, 0, p.tag.h * 0.43, -0.12 + 0.3 * pop * a, 1 + (big ? 0.34 :
    k26: 0.43, // c.put(p.pct, 0, p.tag.h * 0.43, -0.12 + 0.3 * pop * a, 1 + (big ? 0.34 :
  },
  ticket: {
    k1: 9, // const live = a && tau < 5, snap = live ? ring(tau, 12, 4) * clamp01(tau 
    k2: 12, // const live = a && tau < 5, snap = live ? ring(tau, 12, 4) * clamp01(tau 
    k3: 5, // const live = a && tau < 5, snap = live ? ring(tau, 12, 4) * clamp01(tau 
  },
  stack: {
    k1: 5, // const lift = a && tau < 3 ? 5 * bell(tau / 0.5) * a : 0;
  },
  for: {
    k1: 0.4, // c.translate(x * (1 + lift * 0.03), y - lift * (sc < 0.8 ? 1.4 : 0.4));
    k2: 1.4, // c.translate(x * (1 + lift * 0.03), y - lift * (sc < 0.8 ? 1.4 : 0.4));
    k3: 0.8, // c.translate(x * (1 + lift * 0.03), y - lift * (sc < 0.8 ? 1.4 : 0.4));
    k4: 0.03, // c.translate(x * (1 + lift * 0.03), y - lift * (sc < 0.8 ? 1.4 : 0.4));
    k5: 1.3, // c.rotate((rot + (a ? 1.5 * Math.sin(t * 1.3 + ph) : 0)) * D2R);
    k6: 1.5, // c.rotate((rot + (a ? 1.5 * Math.sin(t * 1.3 + ph) : 0)) * D2R);
    k7: 99, // clapper(c, a ? (tau - d < 0 ? 99 : tau - d) : 99, a, t, ph);
  },
  chest: {
    k1: 9, // const live = a && tau < 5, land = live ? ring(tau, 11, 3.2) * clamp01(ta
    k2: 3.2, // const live = a && tau < 5, land = live ? ring(tau, 11, 3.2) * clamp01(ta
    k3: 11, // const live = a && tau < 5, land = live ? ring(tau, 11, 3.2) * clamp01(ta
    k4: 5, // const live = a && tau < 5, land = live ? ring(tau, 11, 3.2) * clamp01(ta
    k6: 7.2, // const jump = live ? Math.abs(Math.sin(tau * 7.2)) * Math.exp(-tau * 2) *
    k7: 2.3, // const k = a ? (t % 2.3) / 2.3 : 1;
    k9: 0.3, // const kn = a && k < 0.3 ? Math.sin((k / 0.3) * Math.PI * 5) * (1 - k / 0
    k14: 1.7, // const br = a ? Math.sin(t * 1.7) : 0;
    k15: 0.012, // const bot = 60, top = bot - p.box.h, sq = 0.05 * land * a + 0.012 * br;
    k16: 0.05, // const bot = 60, top = bot - p.box.h, sq = 0.05 * land * a + 0.012 * br;
    k17: 6, // c.translate(1.6 * kn, -6 * jump * a);
    k18: 1.6, // c.translate(1.6 * kn, -6 * jump * a);
    k19: 0.022, // c.rotate(0.022 * kn);
  },
  emptybox: {
    k1: 62, // const live = a && tau < 3.2, hop = live ? ring(tau, 10, 3.4) * clamp01(t
    k2: 9, // const live = a && tau < 3.2, hop = live ? ring(tau, 10, 3.4) * clamp01(t
    k3: 3.4, // const live = a && tau < 3.2, hop = live ? ring(tau, 10, 3.4) * clamp01(t
    k4: 3.2, // const live = a && tau < 3.2, hop = live ? ring(tau, 10, 3.4) * clamp01(t
    k5: 1.5, // const lift = live ? bell(tau / 1.5) : 0;
    k6: 1.8, // const lidY = by - p.ebox.h * 0.86 - 6 - 46 * lift * a - (a ? 3 * Math.si
    k7: 46, // const lidY = by - p.ebox.h * 0.86 - 6 - 46 * lift * a - (a ? 3 * Math.si
    k8: 6, // const lidY = by - p.ebox.h * 0.86 - 6 - 46 * lift * a - (a ? 3 * Math.si
    k9: 0.86, // const lidY = by - p.ebox.h * 0.86 - 6 - 46 * lift * a - (a ? 3 * Math.si
  },
  bigstar: {
    k1: 20, // const live = a && tau < 4, j = live ? bell(tau / 0.6) : 0, k = live ? ri
    k2: 0.6, // const live = a && tau < 4, j = live ? bell(tau / 0.6) : 0, k = live ? ri
    k3: 14, // const live = a && tau < 4, j = live ? bell(tau / 0.6) : 0, k = live ? ri
    k7: 1.5, // const rot = (a ? 0.1 * Math.sin(t * 1.5 + ph) : 0) + (live ? TAU * outCu
    k8: 0.1, // const rot = (a ? 0.1 * Math.sin(t * 1.5 + ph) : 0) + (live ? TAU * outCu
    k10: 0.22, // const s = sc * (1 + (a ? 0.05 * Math.sin(t * 2.3 + ph) : 0) + 0.22 * j *
    k11: 2.3, // const s = sc * (1 + (a ? 0.05 * Math.sin(t * 2.3 + ph) : 0) + 0.22 * j *
    k12: 0.05, // const s = sc * (1 + (a ? 0.05 * Math.sin(t * 2.3 + ph) : 0) + 0.22 * j *
    k13: 22, // c.put(p.bstar, x, y - 22 * j * a, rot, s);
    k14: 0.62, // bigstar(c, 0, -2, tau, a, t, 0.62);
    k15: 1.6, // const sp = live ? outBack((tau - 0.2) / 0.3, 3) * Math.exp(-Math.max(0, 
    k16: 0.3, // const sp = live ? outBack((tau - 0.2) / 0.3, 3) * Math.exp(-Math.max(0, 
    k17: 0.2, // const sp = live ? outBack((tau - 0.2) / 0.3, 3) * Math.exp(-Math.max(0, 
    k18: 0.9, // c.put(p.star, p.sticket.w * 0.38, -p.sticket.h * 0.42, (a ? 0.2 * Math.s
    k19: 0.4, // c.put(p.star, p.sticket.w * 0.38, -p.sticket.h * 0.42, (a ? 0.2 * Math.s
    k20: 2.6, // c.put(p.star, p.sticket.w * 0.38, -p.sticket.h * 0.42, (a ? 0.2 * Math.s
    k23: 1.2, // c.put(p.star, p.sticket.w * 0.38, -p.sticket.h * 0.42, (a ? 0.2 * Math.s
    k24: 1.8, // c.put(p.star, p.sticket.w * 0.38, -p.sticket.h * 0.42, (a ? 0.2 * Math.s
    k26: 0.42, // c.put(p.star, p.sticket.w * 0.38, -p.sticket.h * 0.42, (a ? 0.2 * Math.s
    k27: 0.38, // c.put(p.star, p.sticket.w * 0.38, -p.sticket.h * 0.42, (a ? 0.2 * Math.s
    k28: 1.05, // bigstar(c, 0, 6, tau, a, t, 1.05);
    k29: 6, // bigstar(c, 0, 6, tau, a, t, 1.05);
    k30: 0.92, // bigstar(c, 0, 16, tau, a, t, 0.92);
    k33: 0.82, // bigstar(c, 0, by - hp.h * 0.82, tau, a, t, 0.62);
  },
  starticket: {
    k1: 12, // const live = a && tau < 5, snap = live ? ring(tau, 12, 4) * clamp01(tau 
    k2: 5, // const live = a && tau < 5, snap = live ? ring(tau, 12, 4) * clamp01(tau 
    k3: 0.09, // c.rotate(-9 * D2R + 0.09 * snap * a);
    k4: 9, // c.rotate(-9 * D2R + 0.09 * snap * a);
    k5: 0.1, // c.scale(1 + 0.1 * snap * a);
  },
  heap: {
    k1: 9, // const live = a && tau < 5, jump = live ? Math.abs(Math.sin(tau * 7.2)) *
    k2: 7.2, // const live = a && tau < 5, jump = live ? Math.abs(Math.sin(tau * 7.2)) *
    k3: 5, // const live = a && tau < 5, jump = live ? Math.abs(Math.sin(tau * 7.2)) *
    k4: 62, // const hp = p.sheap, by = 62;
  },
} as const;

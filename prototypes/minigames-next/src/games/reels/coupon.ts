// A won coupon: each mask of the line throws a torn piece of the voucher up out of itself; the pieces wind into one, and out of the blow leaps the whole coupon. Its percent is stamped on it,
// the seal slams down, two capsules slide out from behind it (what it is for, how long it lives). It stands to be read, is folded with a snap and flies to the way back: it waits on the main
// screen. Nothing is pressed and nothing is bought here. Every value is a function of the time since something happened; made once with the reels.
import { Container, type Sprite } from "pixi.js";
import { accent } from "./sound";
import { haptic } from "../../core/telegram";
import { reelsLook } from "../../design/parts/reels";
import { couponLook } from "../../design/parts/reelsCoupon";
import { winLook } from "../../design/parts/reelsWin";
import { bell, clamp01, hump, inQuad, lerp, outBack, outCubic, smooth, springStep, TAU } from "../../fx/curves";
import { type Emitter, fly, scaled } from "../../fx/particles";
import { Caps } from "./couponCaps";
import { Card } from "./couponCard";
import { spr } from "./parts";

const L = couponLook, P = L.pieces, T = L.thrown, U = L.wind, B = L.blow, S = L.sum, Z = L.seal, H = L.hang, C = L.caps, Q = L.stand, F = L.fold, Y = L.fly, N = L.behind, SPARK = winLook.streak, MID = reelsLook.stage.w / 2;
const OFF = -1, NEVER = Infinity;
const between = (a: number, b: number): number => a + Math.random() * (b - a);

export interface CouponHost {
  sparks: Emitter; coins: Emitter;
  quake: (k: number) => void; lamps: (k: number) => void; camera: (k: number, x: number, y: number) => void;
  /** the pieces have struck together: the winners step back; the percent is on it; it goes: the light comes back to the reels; it has flown into the way back */
  blown: () => void; sealed: (percent: number) => void; goes: () => void; taken: () => void;
}
/** a torn piece: s since it was thrown (below 0: not yet), from where, its last spark's place */
interface Piece { s: Sprite; t: number; x: number; y: number; lx: number; ly: number; way: number }

export class Coupon {
  /** what it hangs before; the pieces, the capsules, the voucher; the lights over all */
  readonly back = new Container({ label: "couponBack" });
  readonly body = new Container({ label: "couponBody" });
  readonly lights = new Container({ label: "couponLights" });
  private readonly pieces: Piece[] = P.art.map((art) => ({ s: spr(art), t: OFF, x: 0, y: 0, lx: 0, ly: 0, way: 0 }));
  private readonly caps = new Caps();
  private readonly card = new Card();
  private readonly dusk = spr("rl_glow");
  private readonly glow = spr("rl_glow");
  private readonly rays = spr("rl_bw_rays");
  private readonly star = spr("rl_vd_burst");
  private readonly core = spr("rl_glow");
  private readonly flash = spr("rl_glow");
  private readonly tail = spr("rl_fm_streak");
  private readonly hoops = B.hoops.map(() => spr("rl_bw_hoop"));
  private percent = 0;
  private quick = false;
  private hurried = false;
  /** s since the line was struck; since the pieces set off for the middle; since their blow (of its own clock: the quick mode's and a hurried one's run quicker), a frame ago */
  private t = OFF;
  private wound = OFF;
  private b = OFF;
  private was = OFF;
  /** s it has stood, on the clock of the wall; s since it goes; what that was a frame ago */
  private stood = 0;
  private out = OFF;
  private before = OFF;
  /** when the seal strikes, when all of it is there, s after the blow; how long its folding takes */
  private sealAt = 0;
  private whole = 0;
  private readonly folds = F.at + F.s + F.snapS;
  private pull = 0;
  private glint = 0;
  /** it hangs by springs: how far down, how far leaned, how fast */
  private dy = 0;
  private vy = 0;
  private a = 0;
  private va = 0;
  private x = MID;
  private y = 0;
  private k = 1;
  /** the way back */
  private toX = 0;
  private toY = 0;
  private way = 0;
  private lx = 0;
  private ly = 0;
  private done: (() => void) | null = null;
  constructor(private readonly h: CouponHost) {
    this.dusk.tint = N.dusk.tint;
    this.glow.tint = N.glow.tint;
    this.rays.tint = N.rays.tint;
    this.star.tint = N.star.tint;
    this.core.tint = this.tail.tint = this.flash.tint = B.flash.tint;
    this.tail.anchor.x = Y.tail.ax;
    for (const s of this.hoops) s.tint = B.hoop;
    for (const s of [this.core, this.flash, this.tail, ...this.hoops]) s.blendMode = "add";
    this.back.addChild(this.dusk, this.glow, this.rays, this.star);
    this.body.addChild(...this.pieces.map((p) => p.s), this.caps, this.card);
    this.lights.addChild(this.core, this.tail, this.card.shine, ...this.hoops, this.flash);
    this.back.eventMode = this.body.eventMode = this.lights.eventMode = "none";
    this.show(false);
  }
  steps(): (() => void)[] {
    return this.caps.steps();
  }
  /** the reels are seen from `top` to `bottom` */
  place(top: number, bottom: number): void {
    const R = L.place;
    this.k = Math.min(1, (bottom - top - 2 * R.room) / R.tall);
    this.y = (top + bottom) / 2 - R.up * this.k;
  }
  /** its middle, its upper edge */
  get mid(): number {
    return this.y;
  }
  get roof(): number {
    return this.y - (L.h / 2) * this.k;
  }
  /** the way back stands here */
  seat(x: number, y: number): void {
    this.toX = x;
    this.toY = y;
  }
  private show(on: boolean): void {
    this.back.visible = this.body.visible = this.lights.visible = on;
  }
  get on(): boolean {
    return this.t >= 0;
  }
  /** its pieces are in the air, or it is whole already */
  get blown(): boolean {
    return this.b >= 0;
  }
  /** The beam runs along the line: the pieces come out of its masks (`piece`). */
  begin(percent: number, quick: boolean): void {
    this.percent = percent;
    this.quick = quick;
    this.hurried = false;
    this.t = this.stood = this.pull = this.glint = this.dy = this.vy = this.a = this.va = 0;
    this.wound = this.b = this.was = this.out = this.before = OFF;
    for (const p of this.pieces) {
      p.t = OFF;
      p.s.visible = false;
    }
    this.card.write(percent);
    this.card.visible = this.caps.visible = false;
    this.caps.still();
    this.sealAt = S.at + (this.card.used - 1) * S.lag + S.s + Z.at + Z.s;
    this.whole = this.sealAt + C.life.at + C.inS;
    this.show(true);
    this.step(0);
  }
  /** The mask `i` has leapt, it stands at x, y: a piece flies up out of it. */
  piece(i: number, x: number, y: number): void {
    const p = this.pieces[i];
    if (!this.on || !p || p.t >= 0) return;
    p.t = p.way = 0;
    p.x = p.lx = x;
    p.y = p.ly = y;
    accent("tick");
    haptic("tick");
    fly(this.h.sparks, SPARK, x, y, T.streaks);
    this.throwBits(x, y, T.bits, 0);
  }
  /** It has flown away (or never came). */
  shown(): Promise<void> {
    return this.on ? new Promise((done) => (this.done = done)) : Promise.resolve();
  }
  /** a tap: what still comes comes quicker; it stands: it goes, once it has been seen */
  hurry(): void {
    this.hurried = true;
  }
  stop(): void {
    this.t = OFF;
    this.show(false);
    this.h.camera(0, 0, 0);
    const { done } = this;
    this.done = null;
    done?.();
  }

  // ---- every frame ----
  step(real: number): void {
    if (!this.on) return;
    const pace = this.quick ? Q.quick : 1, comes = this.b < this.whole, dt = real * pace * (this.hurried && comes ? Q.hurry : 1);
    this.t += dt;
    if (!this.blown) {
      this.gather(dt);
      // the pieces have met in this very frame: the coupon stands where they were, not where the last one ended
      if (this.blown) this.hang(0);
      return this.light(dt);
    }
    this.was = this.b;
    this.b += dt;
    this.blows();
    if (!comes && this.out < 0 && (this.stood += real) >= (this.hurried ? Q.least : this.quick ? Q.quickS : Q.s)) this.leave();
    if (this.out >= 0) {
      this.before = this.out;
      this.out += real * pace;
    }
    if (this.out < 0) this.beats();
    this.hang(real);
    this.light(dt);
    this.glints(real);
    if (this.out >= this.folds + Y.crouch + Y.s) this.land();
  }
  private passed(at: number): boolean {
    return this.was < at && this.b >= at;
  }

  // ---- three pieces ----
  private gather(dt: number): void {
    let out = 0, last = NEVER;
    for (const p of this.pieces) {
      if (p.t < 0) {
        if (this.t > T.late) this.piece(this.pieces.indexOf(p), this.x, this.y + T.up);
        continue;
      }
      p.t += dt;
      out++;
      last = Math.min(last, p.t);
    }
    if (this.wound < 0 && out === this.pieces.length && last >= T.s + T.hang) this.wound = 0;
    else if (this.wound >= 0) this.wound += dt;
    const w = clamp01(this.wound / U.s), go = w ** U.pow, back = U.back * hump(this.wound / U.backS / 2) * (1 - w), turn = U.turns * TAU * go, round = turn - U.turns * TAU, c = Math.cos(turn), n = Math.sin(turn), rc = Math.cos(round), rn = Math.sin(round); // not-look: the draw back is the first half of its bell
    for (let i = 0; i < this.pieces.length; i++) {
      const p = this.pieces[i], { s } = p;
      if (p.t < 0) continue;
      const v = clamp01(p.t / T.s), up = outBack(v, T.over), sway = Math.sin(this.t * T.hz + i * 2) * (1 - go), px = p.x - this.x, py = p.y - T.up * up + T.bob * sway - this.y, far = (1 + back) * (1 - go); // not-look: each in its own time
      const slot = P.x[i] * U.end * this.k * lerp(U.gap, 1, smooth(0.5, 1, go)) * go, x = this.x + (px * c - py * n) * far + slot * rc, y = this.y + (px * n + py * c) * far + slot * rn; // not-look: they close up in the last half
      s.visible = true;
      s.position.set(x, y);
      s.rotation = (P.lean[i] + T.sway * sway) * (1 - go) + (go > 0 ? round * smooth(0, 0.25, go) : 0) - T.spin * (1 - v) ** 2; // not-look: it takes up the common turn at once
      s.scale.set(this.k * (lerp(T.from, T.k, up) * (1 - go) + U.end * go + U.grow * bell(w) * (1 - go)));
      if (w > 0) this.trail(p, x, y);
    }
    if (w > 0) this.draw(dt);
    if (this.wound >= U.s) this.blow();
  }
  /** a comet's tail along the way of a piece */
  private trail(p: Piece, x: number, y: number): void {
    const D = U.tail, mx = x - p.lx, my = y - p.ly, way = Math.hypot(mx, my) || 1;
    p.way += way;
    p.lx = x;
    p.ly = y;
    if (p.way < D.step) return;
    p.way = 0;
    this.h.sparks.add({ art: "rl_fm_streak", x: x - (mx / way) * D.size * 0.3, y: y - (my / way) * D.size * 0.3, vx: (mx / way) * D.v, vy: (my / way) * D.v, g: 0, size: D.size, life: D.life, fade: D.fade, alpha: D.a, align: true }); // not-look: a third of it behind
  }
  /** light is drawn in from all sides */
  private draw(dt: number): void {
    const G = U.pull, a = Math.random() * TAU, r = G.r * between(0.6, 1); // not-look: they come from not one ring
    this.pull -= dt;
    if (this.pull > 0) return;
    this.pull = G.every;
    this.h.sparks.add({ art: "rl_fm_streak", x: this.x + Math.cos(a) * r, y: this.y + Math.sin(a) * r, vx: (-Math.cos(a) * r) / G.life, vy: (-Math.sin(a) * r) / G.life, g: 0, size: G.size, life: G.life, fade: G.fade, align: true });
  }
  private blow(): void {
    const { h, x, y } = this;
    for (const p of this.pieces) p.s.visible = false;
    this.b = this.was = 0;
    this.card.visible = this.caps.visible = true;
    accent("paper");
    haptic("big");
    fly(h.sparks, SPARK, x, y, B.streaks);
    this.throwBits(x, y, L.paper.n, L.paper.wide * this.k);
    h.quake(B.quake);
    h.lamps(B.lamps);
    h.blown();
  }
  /** paper and small stars thrown up; they fall down behind the coupon; `wide`: from how wide a line */
  private throwBits(x: number, y: number, n: number, wide: number): void {
    const R = L.paper, stars = wide ? R.stars : 0;
    for (let i = 0, m = scaled(n + stars); i < m; i++) {
      const star = i < stars;
      this.h.coins.add({ art: star ? "rl_star" : "rl_w_bit", x: x + between(-wide, wide), y, vx: between(-R.v, R.v), vy: -between(R.up / 3, R.up), g: R.g, drag: R.drag, size: star ? between(R.star, R.starMax) : between(R.size, R.sizeMax), life: R.life, fade: R.fade, sway: star ? 0 : R.sway, vf: star ? 0 : between(R.flip, R.flipMax), tint: star ? R.tints[3] : R.tints[i % R.tints.length] });
    }
  }

  // ---- the coupon ----
  /** what strikes it: the signs, the seal, the capsules' hooks */
  private blows(): void {
    const { h, k, y } = this;
    for (let i = 0; i < this.card.used; i++) {
      if (!this.passed(S.at + i * S.lag + S.s)) continue;
      const last = i === this.card.used - 1, at = this.card.signX(i);
      accent(last ? "seal" : "lock");
      haptic(last ? "land" : "tick");
      this.vy += S.kick;
      this.va += (at / L.w) * S.lean;
      fly(h.sparks, SPARK, this.x + at * k, y, last ? S.last : S.streaks);
      h.quake(S.quake);
    }
    if (this.passed(this.sealAt)) {
      const G = Z.glow, x = this.x + Z.x * k, sy = y + Z.y * k;
      accent("land");
      haptic("big");
      this.vy += Z.kick;
      this.va += Z.lean;
      this.caps.kick(-C.life.throws);
      fly(h.sparks, SPARK, x, sy, Z.streaks);
      h.sparks.add({ art: "rl_glow", x, y: sy, vx: 0, vy: 0, g: 0, size: G.size, grow: G.grow, life: G.life, fade: G.fade, tint: B.hoop }); // frame-ok: once
      h.quake(Z.quake);
      h.lamps(Z.lamps);
      h.sealed(this.percent);
    }
    if (this.passed(this.sealAt + C.word.at + C.inS / 2)) this.clack(C.word.y, C.word.w); // not-look: as it goes over its place
    if (this.passed(this.sealAt + C.life.at + C.inS / 2)) this.clack(C.life.y, C.life.w); // not-look: as above
  }
  /** it stands: with each sheet of light that crosses it (its signs leap, couponCard.ts) all of it gives */
  private beats(): void {
    const { first, every } = L.gleam, from = this.whole + first + L.beat.seal.at, n = Math.floor((this.b - from) / every);
    if (n < 0 || n === Math.floor((this.was - from) / every)) return;
    this.vy += L.beat.kick;
    this.va += L.beat.lean;
    this.caps.kick(L.beat.swing);
  }
  private clack(y: number, w: number): void {
    accent("tick");
    haptic("tick");
    this.vy += C.clack.v;
    this.caps.kick(C.life.throws);
    for (let d = -1; d < 2; d += 2) fly(this.h.sparks, SPARK, this.x + (d * w * this.k) / 2, this.y + y * this.k, C.clack.streaks);
  }
  private leave(): void {
    this.out = this.before = 0;
    this.lx = this.x;
    this.ly = this.y;
    this.way = 0;
    accent("throw");
    haptic("press");
    this.h.goes();
  }
  /** where it hangs, how it is folded and how far it has flown */
  private hang(real: number): void {
    const { card, b, out, t } = this, d = springStep(real);
    this.vy += (-this.dy * H.y[0] - this.vy * H.y[1]) * d;
    this.dy = Math.max(-H.most, Math.min(H.most, this.dy + this.vy * d));
    this.va += (-this.a * H.a[0] - this.va * H.a[1]) * d;
    this.a = Math.max(-H.lean, Math.min(H.lean, this.a + this.va * d));
    const go = out - this.folds, f = clamp01((out - F.at) / F.s), snap = clamp01((out - F.at - F.s) / F.snapS), crouch = bell(clamp01(go / Y.crouch / 2)), u = clamp01((go - Y.crouch) / Y.s), p = u ** Y.pow, still = out < 0 ? 1 : 1 - clamp01(out / F.at); // not-look: it lets go of its crouch as it flies
    const born = lerp(B.from, 1, outBack(b / B.s, B.over)), grown = born * (1 + H.breath * Math.sin(t * H.hz) * still) * lerp(1, Y.end, p) * this.k, squash = F.squash * bell(snap), long = Y.stretch * bell(u);
    card.stamp(b - S.at);
    card.press(b - this.sealAt + Z.s, Z.sway * Math.sin(t * Z.hz) - this.a);
    card.fold(f * f);
    if (this.before < F.at + F.s && out >= F.at + F.s) this.snap();
    card.position.set(lerp(this.x, this.toX, p) + Y.arc * hump(u) + Y.back * crouch, lerp(this.y - F.up * f, this.toY, p) + this.dy + H.float * Math.sin(t * H.swayHz) * still + Y.back * crouch);
    card.rotation = this.a + H.sway * Math.sin(t * H.hz * H.swayHz / 2) * still + B.turn * (1 - clamp01(b / B.s)) ** 2 + Y.turn * p;
    card.scale.set(grown * (1 + squash + long), grown * (1 - squash - long));
    card.live(b - this.whole, out < 0);
    card.follow();
    this.caps.position.set(this.x, this.y + this.dy / 2); // not-look: they give half as much
    this.caps.scale.set(this.k);
    this.caps.pose(b - this.sealAt, out, real);
    if (go > Y.crouch) this.fly(u);
  }
  /** it is shut: dust out of the fold */
  private snap(): void {
    accent("seal");
    haptic("land");
    fly(this.h.sparks, SPARK, this.x, this.y + (L.h / 4) * this.k, F.dust);
    this.h.quake(F.quake);
  }
  /** its light after it, sparks along the way */
  private fly(u: number): void {
    const { card, tail } = this, D = U.tail, A = Y.tail, dx = card.x - this.lx, dy = card.y - this.ly, way = Math.hypot(dx, dy);
    this.lx = card.x;
    this.ly = card.y;
    tail.visible = way > 0 && u < 1;
    if (!tail.visible) return;
    tail.position.set(card.x, card.y);
    tail.rotation = Math.atan2(dy, dx);
    tail.scale.set(A.long * smooth(0, 0.7, u), A.wide * (1 - u / 1.5)); // not-look: it is thinner as the coupon gets smaller
    tail.alpha = A.a * smooth(0, 0.3, u); // not-look: it comes softly
    this.way += way;
    if (this.way < Y.step) return;
    this.way = 0;
    this.h.sparks.add({ art: "rl_fm_streak", x: card.x - dx, y: card.y - dy, vx: (dx / way) * D.v, vy: (dy / way) * D.v, g: 0, size: D.size, life: D.life, fade: D.fade, alpha: D.a, align: true });
    this.h.sparks.add({ art: "fx_glint", x: card.x + between(-Y.step, Y.step), y: card.y + between(-Y.step, Y.step), vx: 0, vy: 0, g: 0, size: winLook.glint.size, grow: winLook.glint.grow, life: winLook.glint.life, fade: winLook.glint.fade, vr: winLook.glint.turn });
  }
  private land(): void {
    const { h, toX: x, toY: y } = this, G = Y.glow;
    accent("reveal");
    haptic("win");
    fly(h.sparks, SPARK, x, y, Y.streaks);
    h.sparks.add({ art: "rl_glow", x, y, vx: 0, vy: 0, g: 0, size: G.size, grow: G.grow, life: G.life, fade: G.fade, tint: B.hoop });
    h.lamps(Z.lamps);
    h.taken();
    this.stop();
  }

  // ---- the light ----
  private light(dt: number): void {
    const { b, t, x, y, k, core, flash } = this, on = b >= 0, w = on ? 0 : clamp01(this.wound / U.s), leaves = this.out < 0 ? 1 : 1 - smooth(0, N.outS, this.out - F.at), in0 = clamp01(b / N.dusk.inS), cy = y + N.y * k;
    core.visible = w > 0;
    core.position.set(x, y);
    core.scale.set(U.core.k * w * w * (1 + 0.15 * Math.sin(t * U.core.hz))); // not-look: it trembles a little
    core.alpha = U.core.a * w;
    this.dusk.alpha = N.dusk.a * (on ? 1 : smooth(0, 1, w)) * leaves;
    this.dusk.visible = this.dusk.alpha > 0;
    this.dusk.position.set(x, cy);
    this.dusk.scale.set(N.dusk.kx, N.dusk.ky);
    this.glow.visible = this.rays.visible = this.star.visible = on && leaves > 0;
    if (this.glow.visible) {
      const beat = 1 + N.star.breath * Math.sin(t * N.star.hz);
      this.glow.position.set(x, cy);
      this.glow.scale.set(N.glow.k * beat);
      this.glow.alpha = N.glow.a * in0 * leaves;
      this.rays.position.set(x, y);
      this.rays.scale.set(N.rays.k * lerp(N.rays.from, 1, outCubic(b / N.rays.s)));
      this.rays.rotation = t * N.rays.turn;
      this.rays.alpha = N.rays.a * in0 * leaves;
      this.star.position.set(x, y);
      this.star.scale.set(N.star.k * beat * lerp(N.star.from, 1, outBack(in0)));
      this.star.rotation = t * N.star.turn;
      this.star.alpha = N.star.a * leaves;
    }
    if (this.out < 0) this.tail.visible = false;
    flash.visible = on && b < B.flash.s;
    if (flash.visible) {
      const v = b / B.flash.s;
      flash.position.set(x, y);
      flash.scale.set(lerp(B.flash.from, B.flash.k, outCubic(v)));
      flash.alpha = B.flash.a * (1 - v) ** 2;
    }
    for (let i = 0; i < this.hoops.length; i++) {
      const s = this.hoops[i], O = B.hoops[i], q = (b - O[0]) / O[3];
      s.visible = q > 0 && q < 1;
      if (!s.visible) continue;
      s.position.set(x, y);
      s.scale.set(lerp(O[1], O[2], outCubic(q)));
      s.alpha = B.hoopA * (1 - q) ** 2;
    }
    if (on && this.was < B.camera.s) this.h.camera(B.camera.k * bell(Math.sqrt(clamp01(b / B.camera.s))), x, y);
    if (dt > 0 && inQuad(w) > 0) this.h.lamps(inQuad(w) / 2); // not-look: the lamps swell with it
  }
  /** the gold glitters, now here, now there */
  private glints(dt: number): void {
    const G = L.rim.glints, Q = winLook.glint;
    if (this.out >= 0 || this.b < B.s || (this.glint -= dt) > 0) return;
    const [gx, gy] = G.at[Math.floor(Math.random() * G.at.length)];
    this.glint = G.every;
    this.h.sparks.add({ art: "fx_glint", x: this.x + gx * this.k, y: this.y + this.dy + gy * this.k, vx: 0, vy: 0, g: 0, size: Q.size, grow: Q.grow * between(0.5, 1), life: Q.life, fade: Q.fade, vr: Q.turn }); // not-look: they differ
  }
}

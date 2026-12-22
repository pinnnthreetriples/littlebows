// The rare moment of «Барабаны»: a video has come. The won pictures leap up out of the field and a blue cinema film runs down over it like a
// fifth reel between two gold wheels; it brakes, hangs on the edge of the last frame and falls into it, the gold window is stamped over the
// frame and the film tears off. And the three ways it goes: into the blue plaque and off to the chat, into the ruby one where the film winds
// itself into a key, or, chosen by nobody, spun into a line of light and gone in smoke. Built once, ahead; every move is a function of its time.
import { Container, type Sprite, Texture } from "pixi.js";
import { haptic } from "../../core/telegram";
import type { ArtName } from "../../design/art";
import { ONE, reelsLook } from "../../design/parts/reels";
import { bell, clamp01, inCubic, lerp, mod, outBack, outCubic, outQuad, ring, smooth, TAU } from "../../fx/curves";
import { type Emitter, scaled } from "../../fx/particles";
import { rays } from "../../fx/textures";
import { words } from "../../i18n/reels/ru";
import type { Card } from "./card";
import type { Fate, Plaque } from "./film";
import { burst, middle, part, spr, tapRing, whiteLight, word } from "./parts";
import { Coil, Drum, type Track } from "./tape";

const F = reelsLook.film, W = reelsLook.stage.w, S = F.show, T = S.tape, A = S.at, B = F.blow, I = F.into, K = F.keep, X = F.sell, G = F.gone, N = F.colors;

/** the film's run: an even one, a brake to the hanging, the hanging, the fall into the frame */
const BRAKE = A.run + A.runS, HANG = BRAKE + A.brakeS, FALL = HANG + A.hangS, BANG = FALL + A.fallS;
/** a brake by outCubic starts at three times its mean speed: so fast must the even run be to come to the hanging without a jolt */
const EDGE = T.stop - A.hang, SPEED = (EDGE - T.first) / (A.runS + A.brakeS / 3); // not-look: the slope of outCubic at 0
const HOME = BANG + S.hero, END = HOME + F.show.homeS;
/** when the window goes into the plaque, when the key is born */
const HIT = I.backS + I.s, WOUND = HIT + X.coil.growS + X.coil.holdS + X.coil.tightS;

export interface ShowHost {
  sparks: Emitter; flakes: Emitter; shake: (y: number, s: number) => void;
  screen: Container; card: Card; track: Track; plaques: Record<-1 | 1, Plaque>;
  /** it stands in the middle: the choice may come up; the key has reached the counter; it is over */
  settled: () => void; key: () => void; over: (f: Fate) => void;
}
type Act = "none" | "show" | "rest" | Fate;

export class Show {
  /** under everything of the film */
  readonly back = new Container({ label: "filmBack" });
  /** over the window */
  readonly front = new Container({ label: "filmFront" });
  private readonly veil = middle(Texture.WHITE);
  private readonly fan: Sprite;
  private readonly bloom = spr("rl_vs_flare");
  private readonly drum = new Drum();
  private readonly gears = [spr("rl_vs_gear"), spr("rl_vs_gear")];
  private readonly lines: Sprite[];
  private readonly clamps = [spr("rl_vs_clamp"), spr("rl_vs_clamp")];
  private readonly icons: Sprite[];
  private readonly from = Array.from({ length: S.icons.n }, () => ({ x: 0, y: 0 }));
  private readonly coil = new Coil();
  private readonly key = spr("nt_key");
  private readonly beam = middle(whiteLight());
  private readonly flash = middle(Texture.WHITE);
  private readonly flare = spr("rl_vs_flare");
  private readonly hoops = [middle(tapRing()), middle(tapRing())];
  private title: ReturnType<typeof word> | null = null;
  private act: Act = "none";
  private t = 0;
  private was = 0;
  /** the time of what never stops */
  private clock = 0;
  private hurried = false;
  private count = 0;
  private frame = 0;
  private high = 0;
  /** how much everything shrinks on a short phone */
  fit = 1;
  readonly mid = { x: W / 2, y: 0 };
  /** where the film across the field has run to */
  ran = 0;
  /** where the window stood when it was let go */
  private at = { x: 0, turn: 0, ran: 0 };
  private blow = -1;
  private power = 1;
  constructor(private readonly h: ShowHost) {
    this.veil.tint = F.veil.color;
    this.fan = middle(rays("reelsBlue", "cream1", 1));
    this.fan.tint = N.blue;
    this.fan.setSize(F.rays.r * 2);
    this.lines = S.lines.xs.map((x) => {
      const s = middle(whiteLight(), x);
      s.scale.set(S.lines.w, S.lines.h);
      s.tint = N.blue;
      return s;
    });
    this.icons = this.from.map(() => spr("ic_video"));
    for (const c of this.clamps) c.anchor.set(1, 0.5);
    this.back.addChild(this.veil, this.fan, this.bloom, ...this.lines, ...this.gears, this.drum);
    this.beam.tint = G.line.tint;
    for (const s of [this.fan, this.bloom, ...this.lines, this.beam, this.flash, this.flare, ...this.hoops]) s.blendMode = "add";
    this.front.addChild(...this.clamps, ...this.icons, this.coil, this.key, this.beam, this.flare, ...this.hoops, this.flash);
    this.back.eventMode = this.front.eventMode = "none";
    this.hide();
  }
  steps(): (() => void)[] {
    return [() => {
      this.title = word(words.video, "win", S.title.w / S.title.k, S.title.k);
      this.title.visible = false;
      this.front.addChildAt(this.title, 0);
    }];
  }
  private hide(): void {
    this.back.visible = this.front.visible = false;
    for (const c of this.back.children) c.visible = false;
    for (const c of this.front.children) c.visible = false;
  }
  /** a tap: the rest of the way in goes quicker */
  hurry(): void {
    if (this.act === "show") this.hurried = true;
  }

  // ---- what happens in time ----
  begin(cells: readonly { x: number; y: number }[], top: number, floor: number): void {
    this.hide();
    this.act = "show";
    this.t = this.was = this.ran = this.frame = 0;
    this.hurried = false;
    this.blow = -1;
    this.high = floor - top;
    this.fit = Math.min(1, this.high / F.tall);
    this.mid.y = (top + floor) / 2 + F.down * this.fit;
    this.back.visible = this.front.visible = this.veil.visible = true;
    for (const s of [this.veil, this.flash]) {
      s.position.set(W / 2, (top + floor) / 2);
      s.setSize(W, this.high + 2 * reelsLook.paper.above);
    }
    this.veil.alpha = 0;
    this.count = Math.min(S.icons.n, cells.length);
    for (let i = 0; i < this.count; i++) {
      this.from[i].x = cells[i].x;
      this.from[i].y = cells[i].y;
    }
    this.h.screen.visible = this.h.track.visible = false;
    this.h.card.wash(N.keep, 0);
    this.h.card.dim(0);
    haptic("press");
  }
  leave(f: Fate): void {
    const { screen, plaques } = this.h;
    this.act = f;
    this.t = this.was = 0;
    this.at.x = screen.x;
    this.at.turn = screen.rotation;
    this.at.ran = this.ran;
    for (const k of [-1, 1] as const) plaques[k].glow.tint = k < 0 ? N.keep : N.sell;
  }
  private gone(at: number): boolean {
    return this.was < at && this.t >= at;
  }
  step(dt: number): void {
    if (this.act === "none") return;
    const d = this.hurried && this.act === "show" ? dt * F.hurry : dt;
    this.clock += dt;
    this.was = this.t;
    this.t += d;
    this.fan.rotation = this.clock * F.rays.turn;
    this.bloom.rotation = this.clock * F.back.turn;
    if (this.act === "show") this.come();
    else if (this.act === "keep") this.keep();
    else if (this.act === "sell") this.sell();
    else if (this.act === "gone") this.vanish();
    this.air(d);
  }
  /** the light of the last blow dies away */
  private air(dt: number): void {
    if (this.blow < 0) return;
    this.blow += dt;
    const u = clamp01(this.blow / B.flash.s), f = clamp01(this.blow / B.flare.s);
    this.flash.alpha = B.flash.a * this.power * (1 - u) * (1 - u);
    this.flare.scale.set(lerp(B.flare.from, B.flare.to, outCubic(f)) * this.fit);
    this.flare.alpha = (1 - f) * (1 - f); // the picture under it is seen at once
    this.flare.rotation = f * B.flare.turn;
    for (let i = 0; i < this.hoops.length; i++) {
      const h = this.hoops[i], r = clamp01((this.blow - i * B.hoop.lag) / B.hoop.s);
      h.scale.set(lerp(B.hoop.from, B.hoop.to, outCubic(r)) * this.fit);
      h.alpha = B.hoop.a * (1 - r);
      h.visible = r > 0 && r < 1;
    }
    this.flash.visible = u < 1;
    this.flare.visible = f < 1;
    if (u >= 1 && f >= 1 && this.blow > B.hoop.s + B.hoop.lag) this.blow = -1;
  }
  private bang(x: number, y: number, power: number, color: number): void {
    this.blow = 0;
    this.power = power;
    this.flare.position.set(x, y);
    this.flash.tint = color;
    this.flare.texture = part(this.act === "sell" ? "rl_vd_burst" : "rl_vs_flare");
    for (const s of this.hoops) {
      s.position.set(x, y);
      s.tint = color;
    }
    this.h.shake(B.shake.y * power, B.shake.s);
    haptic("big");
  }
  /** the light behind the window or the key */
  private light(k: number, color: number, x = this.mid.x, y = this.mid.y): void {
    this.fan.visible = this.bloom.visible = k > 0;
    this.fan.position.set(x, y);
    this.bloom.position.set(x, y);
    this.fan.tint = color;
    this.bloom.texture = part(color === N.gold ? "rl_vd_burst" : "rl_vs_flare");
    this.fan.alpha = F.rays.a * k;
    this.bloom.alpha = F.back.a * k;
    this.bloom.scale.set(F.back.k * this.fit * k);
  }

  // ---- the way in ----
  /** the film's frame that stands in the middle at the time `t` */
  private film(t: number): number {
    if (t < BRAKE) return T.first + SPEED * Math.max(0, t - A.run);
    if (t < HANG) return lerp(T.first + SPEED * A.runS, EDGE, outCubic((t - BRAKE) / A.brakeS));
    if (t < FALL) return EDGE + A.creep * smooth(HANG, FALL, t) + A.shiver * Math.sin((t - HANG) * A.shiverHz);
    return lerp(EDGE + A.creep, T.stop, inCubic((t - FALL) / A.fallS));
  }
  private come(): void {
    const { t } = this, { x, y } = this.mid, k = this.fit, { screen, card } = this.h;
    this.veil.alpha = F.veil.a * smooth(0, F.veil.inS, t) * lerp(1, F.veil.rest, smooth(HOME, END, t));
    this.leap(t);
    if (t > A.run) this.roll(t, x, y, k);
    // the window is stamped over the frame that has come
    const st = clamp01((t - BANG + S.stamp.s) / S.stamp.s), s = t - BANG, go = smooth(HOME, END, t);
    screen.visible = st > 0;
    if (!screen.visible) return;
    const hit = s > 0 ? 1 - S.stamp.ring * ring(s, S.stamp.freq, S.stamp.damp) + S.breath * Math.sin(s * S.hz) * (1 - go) : 1;
    const big = lerp(S.stamp.from, S.stamp.k, inCubic(st)) * hit;
    screen.alpha = st * st;
    screen.position.set(x, y);
    screen.rotation = 0;
    screen.scale.set(k * lerp(big, F.choice.k, go) * (1 + S.dip * bell(go)));
    if (this.gone(BANG)) {
      this.bang(x, y, 1, N.ice);
      card.peek.play();
      this.dust(x, y, S.stars);
      burst(this.h.sparks, x, y, S.sparks);
    }
    this.clamp(t, x, y, k);
    if (s < 0) return;
    this.light(smooth(0, S.stamp.s, s) * lerp(1, F.choice.light, go), N.blue);
    const w = this.title, Q = S.title, a = clamp01((s - Q.at) / Q.s);
    if (w) {
      w.visible = a > 0 && go < 1;
      w.position.set(x, y - Q.y * k);
      w.alpha = clamp01(a * 3) * (1 - clamp01(go * 3));
      w.scale.set(Q.k * k * lerp(Q.from, 1, outBack(a, Q.over)));
      if (this.gone(BANG + Q.at + Q.s / 2)) burst(this.h.sparks, x, y - Q.y * k, Q.sparks, Q.w);
    }
    if (t < END) return;
    screen.scale.set(k * F.choice.k);
    this.act = "rest";
    this.drum.visible = false;
    if (w) w.visible = false;
    burst(this.h.sparks, x, y + S.land.y * k, S.land.sparks, S.land.w);
    this.h.shake(S.land.shake, S.land.s);
    haptic("land");
    this.h.settled();
  }
  /** the won pictures leap up out of the field, one after another */
  private leap(t: number): void {
    const Q = S.icons;
    for (let i = 0; i < this.count; i++) {
      const s = this.icons[i], a = t - i * Q.lag, hop = clamp01(a / Q.hopS), u = clamp01((a - Q.hopS) / Q.s), f = this.from[i];
      s.visible = u < 1;
      if (!s.visible) continue;
      s.position.set(f.x, f.y - Q.up * inCubic(u));
      s.scale.set(Q.k * lerp(1, Q.hop, outBack(hop)) * (1 - u / 2), Q.k * lerp(1, Q.hop, outBack(hop)) * (1 + u / 2));
      if (u > 0) burst(this.h.sparks, s.x, s.y, Q.sparks);
    }
  }
  /** the wide film between its wheels */
  private roll(t: number, x: number, y: number, k: number): void {
    const s = this.film(t), v = t < BRAKE ? SPEED : (s - this.film(t - A.fallS)) / A.fallS, e = clamp01((t - BANG - S.tear.at) / S.tear.s), Q = S.gears;
    const come = outBack(clamp01((t - A.run) / Q.inS)), out = inCubic((t - BANG) / Q.outS);
    this.drum.visible = e < 1;
    if (this.drum.visible) {
      this.drum.position.set(x, y);
      this.drum.scale.set(k);
      this.drum.lay(s, v, (this.high / k) * T.drum, S.tear.far * inCubic(e));
    }
    for (let i = 0; i < 2; i++) {
      const g = this.gears[i], side = i ? 1 : -1;
      g.visible = out < 1;
      g.position.set(x + side * (Q.x + Q.from * (1 - come + out)), y);
      g.scale.set(Q.k * k);
      g.rotation = (-side * s * T.pitch) / Q.r;
    }
    // light rushes down past it while it runs
    const L = S.lines, fast = clamp01(v / SPEED);
    for (let i = 0; i < this.lines.length; i++) {
      const l = this.lines[i];
      l.visible = t < HANG;
      l.alpha = L.a * fast * fast;
      l.y = y - this.high + mod((t - A.run) * L.v * fast + i * L.gap, 2 * this.high);
    }
    // every frame that goes by in the brake is a click
    const n = Math.round(s);
    if (n !== this.frame) {
      this.frame = n;
      if (t > BRAKE && t < BANG) {
        haptic("tick");
        for (const g of this.gears) burst(this.h.sparks, g.x, y, Q.sparks);
      }
    }
  }
  /** two gold jaws shut on the window with the blow, and let it go */
  private clamp(t: number, x: number, y: number, k: number): void {
    const Q = S.clamps, shut = inCubic((t - BANG + Q.s) / Q.s), off = inCubic((t - BANG - Q.stay) / Q.outS);
    for (let i = 0; i < 2; i++) {
      const c = this.clamps[i], side = i ? 1 : -1;
      c.visible = shut > 0 && off < 1;
      c.position.set(x + side * ((F.card.w / 2) * S.stamp.k - Q.grip + Q.from * (1 - shut + off)) * k, y);
      c.scale.set(-side * Q.k * k, Q.k * k);
    }
  }
  private dust(x: number, y: number, n: number): void {
    const M = F.dust, e = this.h.flakes;
    for (let i = 0, all = scaled(n); i < all; i++) {
      const a = Math.random() * TAU, v = M.v * (0.3 + Math.random()), j = i % M.arts.length; // not-look: a share of the look's speed
      e.add({
        art: M.arts[j] as ArtName, tint: M.tints[j], x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - M.up, g: M.g, drag: M.drag, vf: lerp(M.flip, M.flipMax, Math.random()), sway: M.sway * Math.random(),
        size: lerp(M.size, M.sizeMax, Math.random()) * this.fit, life: M.life * (0.5 + Math.random() / 2), fade: M.fade,
      });
    }
  }
  private smoke(x: number, y: number): void {
    const M = F.smoke, Q = G.smoke, e = this.h.flakes;
    for (let i = 0, all = scaled(Q.n); i < all; i++) {
      const a = ((i + Math.random()) / all) * TAU, v = Q.v * (0.35 + Math.random()); // not-look: a share of the look's speed
      e.add({
        art: `rl_vd_smoke${i % 4}` as ArtName, x: x + Math.cos(a) * Q.r, y: y + Math.sin(a) * Q.r, vx: Math.cos(a) * v, vy: Math.sin(a) * v - M.up, g: M.g, drag: M.drag, vr: (Math.random() - 0.5) * M.turn,
        size: lerp(M.size, M.sizeMax, Math.random()) * this.fit, life: M.life * (0.5 + Math.random() / 2), grow: M.grow, alpha: M.alpha, fade: M.fade, tint: M.tints[i % M.tints.length],
      });
    }
  }

  // ---- the ways out ----
  /** the window draws back and shoots into its plaque, the film runs off after it; the other plaque steps away */
  private enter(side: -1 | 1): void {
    const { t, at } = this, { screen, card, track, plaques } = this.h, p = plaques[side], k = this.fit * F.choice.k;
    const pull = bell(clamp01(t / I.backS)), u = inCubic((t - I.backS) / I.s), off = inCubic((t - I.backS) / I.trackS);
    screen.visible = t < HIT;
    screen.position.x = lerp(at.x, p.home, u) - side * I.back * pull;
    screen.scale.set(k * lerp(1, I.k, u));
    screen.rotation = at.turn * (1 - u) + side * I.spin * u;
    card.turn(0);
    this.ran = at.ran + side * I.track * off;
    track.run(this.ran);
    track.x = this.mid.x + side * I.track * off;
    track.visible = off < 1;
    if (t < HIT) this.light(F.choice.light * (1 - t / HIT), N.blue);
    plaques[side < 0 ? 1 : -1].box.alpha = 1 - clamp01(t / F.choice.leaveS);
    if (!this.gone(HIT)) return;
    const color = side < 0 ? N.keep : N.sell;
    this.bang(p.home, this.mid.y, I.power, color);
    burst(this.h.sparks, p.home, this.mid.y, I.sparks);
    this.dust(p.home, this.mid.y, I.stars);
    p.glow.alpha = 1;
  }
  /** the plaque as a coin, `turns` half way round `u`; the blow that it took still rings in it */
  private coin(p: Plaque, turn: number, k: number): void {
    const s = this.t - HIT, pop = s > 0 && s < I.popS ? (I.pop - 1) * bell(s / I.popS) : 0;
    p.box.scale.set((k + pop) * F.plaque.k * this.fit);
    p.disc.scale.x = Math.cos(turn);
  }
  private keep(): void {
    const { t } = this, p = this.h.plaques[-1], s = t - HIT, u = smooth(0, K.s, s), go = clamp01((s - K.s - K.hold) / K.goS), q = go * go, pull = bell(clamp01((s - K.s) / K.hold));
    this.enter(-1);
    if (s < 0) return;
    const x = lerp(p.home, K.x, u) + K.pull * pull, y = this.mid.y - K.up * this.fit * u;
    this.coin(p, u * K.turns * TAU, lerp(1, K.k, u) * lerp(1, K.end, q));
    p.tick.visible = u > 0.5;
    p.box.position.set(lerp(x, K.toX, q), y + K.drop * q);
    p.box.visible = go < 1;
    this.light(u * (1 - go), N.keep, p.box.x, p.box.y);
    if (this.gone(HIT + K.s + K.hold)) {
      this.bang(x, y, I.power2, N.ice);
      this.dust(x, y, I.stars);
      haptic("win");
    }
    if (go > 0 && go < 1) burst(this.h.sparks, p.box.x, p.box.y, K.trail);
    this.lift(HIT + K.s + K.hold);
    if (go >= 1 && s > K.s + K.hold + K.goS + K.stay) this.finish("keep");
  }
  private sell(): void {
    const { t } = this, p = this.h.plaques[1], s = t - HIT, C = X.coil, u = smooth(0, X.moveS, s), x = lerp(p.home, this.mid.x, u), { y } = this.mid;
    this.enter(1);
    if (s < 0) return;
    // the film winds round the plaque, tighter and tighter, the light behind it grows
    if (t < WOUND) this.light(X.light * clamp01(s / (WOUND - HIT)), N.gold, x, y);
    const grow = outCubic(s / C.growS), tight = clamp01((s - C.growS - C.holdS) / C.tightS), e = inCubic(tight), k = this.fit;
    this.coil.visible = tight < 1;
    if (this.coil.visible) {
      this.coil.position.set(x, y);
      this.coil.scale.set(k);
      this.coil.lay(C.rIn * (1 - e), lerp(C.rIn, C.r, grow) * (1 - e), s * C.spin * (1 + e), grow * (1 - e / 2));
    }
    this.coin(p, u * TAU, 1 - X.shrink * tight);
    p.box.position.set(x, y);
    p.box.visible = tight < 1;
    if (this.gone(WOUND)) {
      this.bang(x, y, I.power2, N.gold);
      burst(this.h.sparks, x, y, X.sparks);
      this.dust(x, y, X.stars);
    }
    // the key hangs in the light for a moment, then whirls up to the counter
    const b = t - WOUND, born = clamp01(b / X.bornS), fly = clamp01((b - X.hold) / X.flyS), q = fly * fly * (3 - 2 * fly);
    this.key.visible = born > 0 && fly < 1;
    this.key.position.set(lerp(x, X.toX, q), lerp(y, X.toY, q) - X.arc * bell(q));
    this.key.scale.set(X.key * k * outBack(born, X.over) * lerp(1, X.end, q));
    this.key.rotation = X.tilt * (1 - outCubic(born)) + X.sway * Math.sin(b * X.swayHz) * (1 - q) + X.whirl * q;
    if (born > 0) this.light(outQuad(born) * (1 - fly), N.gold, x, y);
    if (fly > 0 && fly < 1) burst(this.h.sparks, this.key.x, this.key.y, X.trail);
    this.lift(WOUND + X.hold);
    if (this.gone(WOUND + X.hold + X.flyS)) {
      burst(this.h.sparks, X.toX, X.toY, X.land);
      haptic("win");
      this.h.key();
    }
    if (t > WOUND + X.hold + X.flyS + X.stay) this.finish("sell");
  }
  private vanish(): void {
    const { t, at } = this, { screen, card, track, plaques } = this.h, { x, y } = this.mid, k = this.fit, part = inCubic(t / G.partS), u = clamp01(t / G.spinS), e = u ** G.power;
    for (const side of [-1, 1] as const) {
      const b = plaques[side].box;
      b.x = plaques[side].home + side * G.part * part;
      b.alpha = 1 - part;
    }
    this.light(F.choice.light * (1 - part), N.blue);
    track.alpha = 1 - part;
    track.visible = part < 1;
    screen.visible = u < 1;
    screen.position.x = lerp(at.x, x, smooth(0, G.spinS / 2, t));
    screen.scale.set(k * F.choice.k * lerp(1, G.k, e));
    screen.rotation = at.turn * (1 - u);
    card.dim(smooth(0, G.spinS / 2, t));
    card.turn(e * (G.turns + 0.25) * TAU); // not-look: it ends on its edge
    const L = G.line, l = clamp01((t - G.spinS) / L.s);
    this.beam.visible = u > 0.7 && l < 1; // not-look: the light starts a little before the edge
    this.beam.position.set(x, y);
    this.beam.scale.set(L.w * k * (1 + l), L.h * k * (1 - inCubic(l)));
    this.beam.alpha = smooth(0.7, 1, u); // not-look: as above
    if (this.gone(G.spinS + L.s)) {
      this.bang(x, y, G.power2, N.ice);
      this.smoke(x, y);
      this.dust(x, y, G.stars);
      burst(this.h.sparks, x, y, G.sparks);
    }
    this.lift(G.spinS + L.s + G.stay - F.veil.outS);
    if (t > G.spinS + L.s + G.stay) this.finish("gone");
  }
  /** the dark goes */
  private lift(at: number): void {
    this.veil.alpha = F.veil.a * F.veil.rest * (1 - smooth(at, at + F.veil.outS, this.t));
  }
  private finish(f: Fate): void {
    this.act = "none";
    this.hide();
    this.h.track.alpha = ONE.x;
    this.h.over(f);
  }
}

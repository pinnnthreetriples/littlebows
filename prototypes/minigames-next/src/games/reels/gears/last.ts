// The end of «Лови шестерёнки». Caught: the gears themselves come back out of the counter, one after another they fall into an arch and catch each other's
// teeth (train.ts), each strikes 5 % more into the great sum that stands under them right on the stage, before turning rays; the words under it say what it is
// good for. All eight: «+40 %» trembles and leaps to «100 %» with a crown. Then all of it is drawn into the emerald, which flashes: the next spin has
// it. Nobody caught any: the gears have run off the screen, great words are thrown after them, hang and lean back into the dark.
import { Container, type Sprite } from "pixi.js";
import { accent } from "../sound";
import { haptic } from "../../../core/telegram";
import { reelsLook } from "../../../design/parts/reels";
import { gearsLook } from "../../../design/parts/reelsGears";
import { approach, bell, clamp01, lerp, mixTint, outBack, outCubic, ring, smooth } from "../../../fx/curves";
import type { Emitter } from "../../../fx/particles";
import { words } from "../../../i18n/reels/ru";
import { Lettering } from "../lettering";
import { spr } from "../parts";
import { type Blows, throwBits, throwFounts, throwLights } from "./blow";
import { Letters } from "./letters";
import { SumRow } from "./score";
import { Title } from "./title";
import { Train } from "./train";

const L = gearsLook.last, D = L.digits, J = L.leap, B = L.words, X = L.crown, A = L.train, Q = L.shade, V = L.dive, Y = gearsLook.sigh, K = gearsLook.colors, W = reelsLook.stage.w, FULL = 100;
type Say = "chance" | "all";

const KINDS: readonly Say[] = ["chance", "all"];

export interface LastHost {
  sparks: Emitter; coins: Emitter; blows: Blows;
  shake: (y: number, s: number) => void; lamps: (k: number) => void; /** the lamps go out and come back; light runs through them there and back */ dark: (on: boolean) => void; laps: () => void;
  /** the emerald takes it; all eight: the whole is there */
  gem: () => void; whole: () => void;
}

export class Last {
  /** behind the sum (light); the sum, its gears, its words; what shines on them */
  readonly rays = new Container({ label: "lastRays" });
  readonly body = new Container({ label: "last" });
  readonly shine = new Container({ label: "lastShine" });
  private readonly fans: Sprite[];
  private readonly glow = spr("rl_glow");
  private readonly star = spr("rl_vd_burst");
  private train!: Train;
  /** the sum itself; the soft dark behind it */
  private readonly stand = new Container({ label: "lastSum" });
  private readonly shade = spr("rl_glow");
  private worth = 0;
  private readonly group = new Container({ label: "lastGroup" });
  private readonly sum = new SumRow();
  /** behind the gears: the crown comes up from there */
  private readonly behind = new Container({ label: "lastCrown" });
  private readonly crown = spr("rl_bw_crown");
  private readonly says = {} as Record<Say, Letters>;
  /** all eight: what the whole is good for */
  private line!: Lettering;
  private none!: Title;
  private n = 0;
  private all = false;
  private t = -1;
  private struck = false;
  private crowned = false;
  /** the emerald has it */
  private fed = false;
  private landed = 1;
  /** how hard the last blow on the sum was */
  private power = 1;
  /** all eight: how near the leap to the whole, the leap has been */
  private strain = 0;
  private leapt = false;
  /** all eight: how far the light behind the whole has gone over to ruby, 0..1; s since the leap; how much of its first blaze is left; its second hoop has run out */
  private ruby = 0;
  private since = 0;
  private blaze = 0;
  private echoed = false;
  private dimmed = false;
  /** which of the numbers on the way to the whole it shows */
  private ran = -1;
  private rain = 0;
  private glint = 0;
  /** s since the numbers last leapt */
  private beat = 0;
  private x = W / 2;
  private y = 0;
  private sumY = 0;
  private lowY = 0;
  /** the field from here to there; how much smaller all of it is in a short one */
  private top = 0;
  private low = 0;
  private fit = 1;
  private gemX = 0;
  private gemY = 0;
  constructor(private readonly h: LastHost) {
    this.fans = [spr("rl_bw_rays"), spr("rl_bw_rays")];
    for (const f of this.fans) f.tint = L.tint;
    this.glow.tint = K.gold;
    this.star.tint = L.burst.tint;
    for (const s of [this.glow, ...this.fans, this.star]) s.blendMode = "add";
    this.rays.addChild(this.glow, ...this.fans, this.star);
    this.shine.addChild(this.sum.hot);
    this.sum.hot.visible = false;
    this.hide();
  }
  /** what it is made of, a piece a step */
  steps(): (() => void)[] {
    const say = (k: Say) => () => this.seat((this.says[k] = new Letters(gearsLook.title[k], (x, y) => this.landing(x, y), () => this.said())));
    return [
      () => {
        this.train = new Train(L.most, (i, x, y) => this.bite(i, x, y));
        this.shine.addChildAt(this.train.shine, 0);
        this.shade.tint = Q.tint;
        this.stand.addChild(this.shade, this.sum);
        this.behind.addChild(this.crown);
        this.body.addChild(this.behind, this.train.body, this.stand, this.group);
      },
      say("chance"), say("all"),
      () => {
        this.line = new Lettering(words.catchSure.length);
        this.line.text(words.catchSure);
        this.group.addChild(this.line);
      },
      () => this.seat((this.none = new Title(gearsLook.title.none, (i, y) => this.sighed(i, y)))),
    ];
  }
  /** a title's layers among its own */
  private seat(c: Title | Letters): void {
    this.body.addChildAt(c.under, 0);
    this.body.addChild(c.body);
    this.shine.addChild(c.shine);
  }
  hide(): void {
    this.t = -1;
    this.none?.hide();
    for (const k of KINDS) this.says[k]?.hide();
    this.rays.visible = this.body.visible = this.shine.visible = false;
  }
  /** `y`: where the sum stands, `low`: where the words of a miss */
  place(y: number, low: number, gemX: number, gemY: number, from: number, to: number): void {
    this.sumY = y;
    this.lowY = low;
    this.top = from;
    this.low = to;
    this.gemX = gemX;
    this.gemY = gemY;
  }
  /** where the sum stands now */
  get at(): number {
    return this.y;
  }
  /** nothing of it is behind the arch or the console */
  private settle(): void {
    const { room: O } = L, up = -this.train.top + (this.all ? O.crown : O.gear), down = this.all ? B.line + O.line : B.y + O.words;
    this.fit = Math.min(1, (this.low - this.top) / (up + down));
    this.y = Math.max(this.top + up * this.fit, Math.min(this.low - down * this.fit, this.sumY));
  }
  /** `n` caught of `of`, each worth `percent` */
  open(n: number, of: number, percent: number): void {
    this.n = n;
    this.y = n ? this.sumY : this.lowY;
    this.all = n === of;
    this.t = this.rain = this.strain = this.beat = this.ruby = this.since = this.blaze = 0;
    this.echoed = this.dimmed = false;
    this.struck = this.crowned = this.leapt = this.fed = false;
    this.landed = 1;
    this.ran = -1;
    this.body.visible = true;
    this.shine.visible = true;
    this.rays.visible = n > 0;
    this.worth = percent;
    this.crown.visible = this.stand.visible = false;
    this.train.body.visible = this.train.shine.visible = this.group.visible = n > 0;
    this.fit = 1;
    if (n) {
      this.train.start(n);
      this.settle();
    }
    this.none.hide();
    for (const k of KINDS) this.says[k].hide();
    this.line.visible = false;
    this.step(0);
  }
  /** all eight: how hot the cloth is to be, 0..1 */
  get heat(): number {
    return this.leapt ? lerp(L.grand.cloth[1], L.grand.cloth[0], this.blaze) : 0;
  }
  /** how long it lasts, s; when it begins to go */
  get whole(): number {
    return this.leave + (this.n ? L.awayS : Y.outS);
  }
  /** when the last of the gears has come, and the sum is whole */
  private get full(): number {
    return L.at + this.train.whole;
  }
  get leave(): number {
    return this.n ? this.full + (this.all ? L.allStay : L.stay) : Y.at + Y.stay;
  }
  step(dt: number): void {
    if (this.t < 0) return;
    this.t += dt;
    if (!this.n) return this.sigh(dt);
    const t = this.t - this.full, out = clamp01((this.t - this.leave) / L.awayS), after = clamp01((out - V.gears) / (1 - V.gears));
    // each of them strikes the sum: `bite`
    this.train.step(this.t - L.at, dt, (A.counter - this.y) / this.fit, this.leapt ? 0 : this.strain, after, (this.gemX - this.x) / this.fit, (this.gemY - this.y) / this.fit);
    if (this.all && this.struck && !out) this.rise(t);
    this.landed += dt;
    this.light(t, dt, out);
    this.tell(t, dt, out);
    this.dive(out);
    // the light of the sum in the stone: the gears run into it
    if (out < V.to || this.fed) return;
    this.fed = true;
    this.h.gem();
  }
  /** the gear `i` has caught the others' teeth at x, y (from the middle of the sum): 5 % more; the last one is the blow */
  private bite(i: number, x: number, y: number): void {
    const { h, fit } = this, last = i === this.n - 1, at = this.x + x * fit, high = this.y + y * fit;
    this.sum.write((i + 1) * this.worth, true);
    this.beat = D.leap.s * this.n;
    this.stand.visible = true;
    this.landed = 0;
    this.power = last ? 1 : lerp(A.blow[0], A.blow[1], i / Math.max(1, this.n - 1));
    h.blows.hit(at, high, A.flash * this.power, A.hoop);
    throwLights(h.sparks, at, high, A.streaks);
    if (last) return this.strike();
    accent("lock");
    haptic("land");
    h.shake((gearsLook.start.shake / 3) * this.power, 0.2); // not-look: a lesser blow
  }
  private strike(): void {
    const { h } = this;
    this.struck = true;
    this.beat = 0;
    accent("boom");
    haptic("big");
    this.blow(L.bits, 0);
    h.shake(gearsLook.start.shake, 0.4); // not-look: as long as its own rings
    h.lamps(1);
  }
  /** sparks, `n` small gears and stars fly from its two ends; `hoop`: how wide one runs out over it */
  private blow(n: number, hoop: number): void {
    const { h, x, y } = this, V = L.blow;
    if (hoop) h.blows.hit(x, y, 0, hoop);
    for (let side = -1; side < 2; side += 2) {
      throwLights(h.sparks, x + side * V.side, y, L.streaks / 2);
      throwBits(h.coins, x + side * V.side, y + V.low, n / 2, V.v);
    }
  }
  /** all eight: the sum trembles and leaps to the whole */
  private rise(t: number): void {
    const { h } = this;
    this.strain = t < J.at ? smooth(J.from, J.at, t) : 0;
    const left = J.at - t, i = J.run.length - Math.ceil(left / J.runS);
    if (left > 0 && i > this.ran) {
      this.ran = i;
      this.sum.write(J.run[i], true);
      accent("tick");
      haptic("tick");
    }
    // the lamps hold their breath
    if (!this.dimmed && this.strain > 0) h.dark((this.dimmed = true));
    if (left <= 0 && !this.leapt) this.leap();
    if (this.leapt && !this.echoed && this.since > L.grand.echo) {
      this.echoed = true;
      h.blows.hit(this.x, this.y, 0, L.grand.echoHoop);
    }
    this.festive(t);
  }
  /** all eight: small gears and stars fall at the sides while it stands */
  private festive(t: number): void {
    if (t < X.at) return;
    this.rain += L.rain / 10;
    if (this.rain < 1) return;
    this.rain = 0;
    const x = Math.random() * L.side;
    throwBits(this.h.coins, W * (Math.random() < 0.5 ? x : 1 - x), this.y - W / 2, 1, 0.2); // not-look: they only fall
  }
  private leap(): void {
    const { h } = this;
    this.leapt = true;
    this.landed = 0;
    this.power = 1;
    this.sum.write(FULL, false);
    this.beat = 0;
    accent("throw");
    haptic("big");
    this.blaze = 1;
    this.blow(L.bits, L.blow.hoop);
    throwFounts(h.coins, this.gemY - L.fount.up);
    h.shake(gearsLook.start.shake, 0.4); // not-look: as long as its own rings
    h.lamps(1);
    h.whole();
  }
  private light(t: number, dt: number, out: number): void {
    const a = clamp01((t + this.train.whole - A.s) / L.rays.inS) * (1 - out) * lerp(1, L.rays.calm, clamp01(t - (this.all ? B.allAt : B.at) - L.rays.calmAt)), swell = 1 + D.land * (1 - clamp01(this.landed / D.landS)) ** 2 / 2 - J.draw * this.strain; // not-look: the light swells half as much as the numbers
    this.rays.alpha = a;
    this.rays.visible = a > 0;
    if (this.leapt) {
      this.since += dt;
      this.ruby = approach(this.ruby, 1, L.grand.rate, dt);
      if (this.since > L.grand.s) this.blaze = approach(this.blaze, 0, L.grand.calm, dt);
    }
    this.glow.tint = mixTint(K.gold, L.grand.glow, this.ruby);
    this.star.tint = mixTint(L.burst.tint, L.grand.tint, this.ruby);
    for (let i = 0; i < 2; i++) {
      const f = this.fans[i];
      f.tint = mixTint(L.tint, L.grand.tint, this.ruby);
      f.scale.set(L.rays.k * swell * (i ? 0.8 : 1)); // not-look: the second fan is smaller
      f.rotation += dt * L.rays.turn * (i ? -1 : 1);
      f.alpha = lerp(L.rays.a, lerp(L.grand.rays[1], L.grand.rays[0], this.blaze), this.ruby);
    }
    // the light of a blow is behind the sum: it is read at once
    const pop = this.power * Math.exp(-this.landed * L.blow.out);
    this.glow.scale.set(L.glow.k * swell);
    this.glow.alpha = lerp(L.glow.a, lerp(L.grand.a[1], L.grand.a[0], this.blaze), this.ruby) * (1 - J.draw * this.strain);
    this.star.scale.set(L.burst.k * swell * (1 + L.blow.pop * pop));
    this.star.alpha = lerp(L.burst.a, L.burst.hot, pop);
    this.star.rotation -= dt * L.burst.turn;
    const last = (1 - clamp01(this.landed / D.landS)) * this.power, k = Math.min(D.most / this.sum.wide, Math.min(D.k, D.room / this.sum.wide) * (1 + D.land * last * last * last + J.swell * this.strain + D.breath * Math.sin(t * D.hz))), hot = Math.max(this.strain * J.hot, last * last * D.lit);
    const press = D.squash * ring(this.landed, D.squashHz, D.squashDamp) * this.power;
    this.sum.scale.set(Math.min(D.most / this.sum.wide, k * (1 + press)), k * (1 - press));
    this.sum.x = J.shiver * this.strain * Math.sin(t * J.hz);
    this.sum.hot.visible = hot > gearsLook.few;
    this.sum.hot.alpha = hot;
    this.shade.scale.set(Q.kx, Q.ky);
    this.shade.alpha = Q.a * (1 - out);
    this.pulse(dt, out);
    this.twinkle(dt, out);
  }
  /** it never stands still: again and again its numbers leap one after another, the gears are given a turn, the words follow */
  private pulse(dt: number, out: number): void {
    const V = D.leap;
    this.beat += dt;
    if (this.struck && !out && !this.strain && this.beat > V.every) {
      this.beat = 0;
      this.train.kick(V.again);
      this.says[this.all ? "all" : "chance"].wave();
    }
    this.sum.leap(this.beat, this.landed > V.every ? V.again : 1);
  }
  /** the gold catches the light, now here, now there */
  private twinkle(dt: number, out: number): void {
    const Z = L.twinkle;
    this.glint += dt;
    if (!this.struck || out > 0 || this.glint < Z.every) return;
    this.glint = 0;
    this.h.sparks.add({ art: "fx_glint", x: this.x + lerp(-Z.w, Z.w, Math.random()), y: this.y + lerp(-Z.h, Z.h, Math.random()), g: 0, size: lerp(Z.size, Z.sizeMax, Math.random()), life: Z.life, fade: Z.fade, vr: Z.turn });
  }
  /** a letter of the words has struck */
  private landing(x: number, y: number): void {
    throwLights(this.h.sparks, this.x + x * this.fit, this.y + (B.y + y) * this.fit, 2); // not-look: a letter's own
    accent("gear");
    haptic("tick");
  }
  /** all of them are in */
  private said(): void {
    const { h, x } = this, y = this.y + B.y * this.fit;
    for (let side = -1; side < 2; side += 2) throwLights(h.sparks, x + side * L.blow.side, y, L.streaks / 4);
    h.shake(gearsLook.start.shake / 2, 0.25); // not-look: a lesser blow
    accent("land");
    haptic("land");
  }
  /** the words under the sum, the line under them, the crown */
  private tell(t: number, dt: number, out: number): void {
    const c = this.says[this.all ? "all" : "chance"], { line } = this, u = this.all ? (t - B.allLine) / B.s : 0, { crown } = this, away = clamp01(out / V.words), small = lerp(1, V.small, away);
    if (t >= (this.all ? B.allAt : B.at) && !c.on) c.say();
    c.pose(this.x, this.y + B.y * this.fit, small * this.fit, 1 - away);
    c.step(dt);
    this.group.position.set(this.x, this.y);
    this.group.scale.set(small * this.fit);
    this.group.alpha = 1 - away;
    line.visible = u > 0;
    line.y = B.line;
    line.scale.set(Math.min(B.lineK, B.w / line.wide) * lerp(B.from, 1, outBack(u, B.over)));
    line.alpha = clamp01(u * 3);
    if (!this.all) return;
    const v = clamp01((t - X.at) / X.s), q = X.ring * ring(t - X.at - X.s, X.ringHz, X.ringDamp);
    crown.visible = t > X.at;
    crown.y = this.train.top + lerp(0, X.y, outBack(v, X.over));
    const big = X.k * lerp(X.small, 1, outCubic(v));
    crown.scale.set(big * (1 + q), big * (1 - q));
    if (v < 1 || this.crowned) return;
    this.crowned = true;
    this.h.dark(false);
    this.h.lamps(1);
    throwFounts(this.h.coins, this.gemY - L.fount.up, true);
    this.train.dip();
    accent("gleam");
    haptic("land");
    const high = this.y + (this.train.top + X.y) * this.fit;
    this.h.blows.hit(this.x, high, 1, 2);
    throwLights(this.h.sparks, this.x, high, L.streaks / 2);
    this.h.shake(gearsLook.start.shake / 2, 0.3); // not-look: a lesser blow
  }
  /** the sum goes into the emerald: a breath out, then in and down */
  private dive(out: number): void {
    const q = clamp01((out - V.from) / (V.to - V.from)), u = q * q * q, k = lerp(1 + V.back * bell(q * 2), V.end, u) * this.fit, { rays, stand, train, behind } = this, { hot } = this.sum;
    const x = lerp(this.x, this.gemX, u), y = lerp(this.y, this.gemY, u);
    stand.position.set(x, y);
    behind.position.set(x, y);
    behind.scale.set(k);
    behind.rotation = V.spin * u;
    stand.scale.set(k);
    stand.rotation = V.spin * u;
    stand.visible &&= q < 1;
    behind.visible = q < 1;
    rays.position.set(x, y + L.sky * k);
    rays.scale.set(lerp(1, V.end, u) * this.fit);
    // the gears go by themselves, one after another
    train.body.position.set(this.x, this.y);
    train.shine.position.set(this.x, this.y);
    train.body.scale.set(this.fit);
    train.shine.scale.set(this.fit);
    hot.position.set(x + this.sum.x * k, y);
    hot.rotation = stand.rotation;
    hot.scale.set(k * this.sum.scale.x, k * this.sum.scale.y);
  }
  /** a word of the miss has struck: a dull blow, no feast */
  private sighed(i: number, y: number): void {
    const { h } = this;
    throwLights(h.sparks, this.x, this.y + y, Y.streaks);
    h.shake(Y.shake * (i + 1), 0.3); // not-look: the second is the harder
    accent(i ? "vanish" : "lock");
    haptic(i ? "error" : "land");
  }
  private sigh(dt: number): void {
    const c = this.none, t = this.t - Y.at, out = clamp01((this.t - this.leave) / Y.outS);
    if (t >= 0 && !c.on) c.say();
    // and they run after it
    c.flee(out);
    c.pose(this.x, this.y + Y.drop * smooth(0, Y.stay, t), 1, 1);
    c.step(dt, 0, 0);
  }
}

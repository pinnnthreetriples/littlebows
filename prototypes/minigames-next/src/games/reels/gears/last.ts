// The end of «Лови шестерёнки». Caught: the white frame slams down with the sum in front of turning rays, the words under it say what it is good for. All
// eight: «+40 %» trembles on it and leaps to «100 %» with a crown. Then all of it is drawn into the emerald, which flashes: the next spin has
// it. Nobody caught any: the gears have flown past the player, great words are thrown after them, hang and lean back into the dark.
import { Container, type Sprite } from "pixi.js";
import { haptic } from "../../../core/telegram";
import { reelsLook } from "../../../design/parts/reels";
import { gearsLook } from "../../../design/parts/reelsGears";
import { bell, clamp01, inCubic, lerp, outBack, ring, smooth } from "../../../fx/curves";
import type { Emitter } from "../../../fx/particles";
import { words } from "../../../i18n/reels/ru";
import { Lettering } from "../lettering";
import { spr } from "../parts";
import { type Blows, throwBits, throwCoins, throwLights } from "./blow";
import { Plate } from "./plate";
import { SumRow } from "./score";
import { Title } from "./title";

const L = gearsLook.last, D = L.digits, J = L.leap, B = L.words, X = L.crown, Y = gearsLook.sigh, K = gearsLook.colors, W = reelsLook.stage.w, FULL = 100;
type Say = "chance" | "all";

const KINDS: readonly Say[] = ["chance", "all"];

export interface LastHost {
  sparks: Emitter; coins: Emitter; blows: Blows;
  shake: (y: number, s: number) => void; lamps: (k: number) => void;
  /** the emerald takes it; all eight: the whole is on the plate */
  gem: () => void; whole: () => void;
}

export class Last {
  /** behind the plates (light); the plates; what shines on them */
  readonly rays = new Container({ label: "lastRays" });
  readonly body = new Container({ label: "last" });
  readonly shine = new Container({ label: "lastShine" });
  private readonly fans: Sprite[];
  private readonly glow = spr("rl_glow");
  private readonly star = spr("rl_vd_burst");
  private plate!: Plate;
  private readonly group = new Container({ label: "lastGroup" });
  private readonly sum = new SumRow();
  private readonly crown = spr("rl_bw_crown");
  private readonly says = {} as Record<Say, Title>;
  private readonly lines = {} as Record<Say, Lettering>;
  private none!: Title;
  private n = 0;
  private all = false;
  private t = -1;
  private struck = false;
  private crowned = false;
  private landed = 1;
  /** all eight: how near the leap to the whole, the leap has been */
  private strain = 0;
  private leapt = false;
  private rain = 0;
  private fires = 0;
  private glint = 0;
  private bright = 0;
  private x = W / 2;
  private y = 0;
  private sumY = 0;
  private lowY = 0;
  private gemX = 0;
  private gemY = 0;
  constructor(private readonly h: LastHost) {
    this.fans = [spr("rl_bw_rays"), spr("rl_bw_rays")];
    for (const f of this.fans) f.tint = K.gold;
    this.glow.tint = K.gold;
    for (const s of [this.glow, ...this.fans, this.star]) s.blendMode = "add";
    this.rays.addChild(this.glow, ...this.fans, this.star);
    this.shine.addChild(this.sum.hot);
    this.sum.hot.visible = false;
    this.hide();
  }
  /** what it is made of, a piece a step */
  steps(): (() => void)[] {
    const say = (k: Say, text: string) => () => {
      const c = (this.says[k] = new Title(gearsLook.title[k], (_, y) => this.landing(y))), line = (this.lines[k] = new Lettering(text.length));
      line.text(text);
      line.visible = false;
      this.seat(c);
      this.group.addChild(line);
    };
    return [
      () => {
        this.plate = new Plate("lastPlate");
        this.shine.addChildAt(this.plate.lights, 0);
        this.sum.y = D.y;
        this.plate.addChild(this.sum);
        this.group.addChild(this.crown);
        this.body.addChild(this.plate, this.group);
      },
      say("chance", words.catchNext), say("all", words.catchSure),
      () => this.seat((this.none = new Title(gearsLook.title.none, (i, y) => this.sighed(i, y)))),
    ];
  }
  /** a title's layers among its own */
  private seat(c: Title): void {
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
  place(y: number, low: number, gemX: number, gemY: number): void {
    this.sumY = y;
    this.lowY = low;
    this.gemX = gemX;
    this.gemY = gemY;
  }
  /** `n` caught of `of`, each worth `percent` */
  open(n: number, of: number, percent: number): void {
    this.n = n;
    this.y = n ? this.sumY : this.lowY;
    this.all = n === of;
    this.t = this.fires = this.rain = this.strain = 0;
    this.struck = this.crowned = this.leapt = false;
    this.landed = 1;
    this.body.visible = true;
    this.shine.visible = true;
    this.rays.visible = n > 0;
    this.plate.visible = this.crown.visible = false;
    this.group.visible = n > 0;
    this.sum.write(n * percent, true);
    this.none.hide();
    for (const k of KINDS) {
      this.says[k].hide();
      this.lines[k].visible = false;
    }
    this.step(0);
  }
  /** how long it lasts, s; when it begins to go */
  get whole(): number {
    return this.leave + (this.n ? L.awayS : Y.outS);
  }
  get leave(): number {
    return this.n ? (this.all ? L.all + L.allStay : L.at + L.stay) : Y.at + Y.stay;
  }
  step(dt: number): void {
    if (this.t < 0) return;
    const was = this.t;
    this.t += dt;
    if (!this.n) return this.sigh(dt);
    const t = this.t - (this.all ? L.all : L.at), out = clamp01((this.t - this.leave) / L.awayS);
    this.plate.slam(t, L.from, L.inS, dt);
    if (t >= L.inS && !this.struck) this.strike();
    if (this.all && this.struck && !out) this.rise(t - L.inS);
    this.landed += dt;
    this.light(t - L.inS, dt, out);
    this.tell(t - L.inS, dt, out);
    this.dive(out, dt);
    if (out >= 1 && was < this.whole) this.h.gem();
  }
  private strike(): void {
    const { h } = this;
    this.struck = true;
    this.landed = 0;
    haptic("big");
    this.blow(L.coins);
    h.shake(gearsLook.start.shake, 0.4); // not-look: as long as its own rings
    h.lamps(1);
  }
  /** the hoop runs out over it, sparks, `n` coins and small gears fly from its two ends */
  private blow(n: number): void {
    const { h, x, y } = this, V = L.blow;
    h.blows.hit(x, y, 0, V.hoop);
    for (let side = -1; side < 2; side += 2) {
      throwLights(h.sparks, x + side * V.side, y, L.streaks / 2);
      throwCoins(h.coins, x + side * V.side, y, n / 2);
      throwBits(h.coins, x + side * V.side, y, n / 4);
    }
  }
  /** all eight: the sum trembles and leaps to the whole */
  private rise(t: number): void {
    this.strain = t < J.at ? smooth(J.from, J.at, t) : 0;
    if (t >= J.at && !this.leapt) this.leap();
    this.festive(t);
  }
  /** all eight: coins rain and small fireworks go off round the plate while it stands */
  private festive(t: number): void {
    const F = L.fire, { h } = this, at = Math.floor((t - X.at) / F.every);
    if (t > X.at) this.rain += L.rain / 10;
    if (this.rain >= 1) {
      this.rain = 0;
      throwCoins(h.coins, Math.random() * W, this.y - W / 2, 1, 0.3); // not-look: they only fall
    }
    if (at <= this.fires) return;
    this.fires = at;
    const x = this.x + (at % 2 ? 1 : -1) * F.x * lerp(0.5, 1, Math.random()), y = this.y - F.y * lerp(0.6, 1, Math.random()); // not-look: a share of the way
    h.blows.hit(x, y, F.k, F.hoop);
    throwLights(h.sparks, x, y, F.streaks);
  }
  private leap(): void {
    const { h } = this;
    this.leapt = true;
    this.landed = 0;
    this.sum.write(FULL, false);
    haptic("big");
    this.blow(L.coins * 2);
    h.shake(gearsLook.start.shake, 0.4); // not-look: as long as its own rings
    h.lamps(1);
    h.whole();
  }
  private light(t: number, dt: number, out: number): void {
    const a = clamp01(t / L.rays.inS) * (1 - out), swell = 1 + D.land * (1 - clamp01(this.landed / D.landS)) ** 2 / 2 + J.swell * this.strain; // not-look: the light swells half as much as the numbers
    this.rays.alpha = a;
    this.rays.visible = a > 0;
    for (let i = 0; i < 2; i++) {
      const f = this.fans[i];
      f.scale.set(L.rays.k * swell * (i ? 0.8 : 1)); // not-look: the second fan is smaller
      f.rotation += dt * L.rays.turn * (i ? -1 : 1);
      f.alpha = L.rays.a;
    }
    // the light of a blow is behind the plate: the sum is read at once
    const pop = Math.exp(-this.landed * L.blow.out);
    this.glow.scale.set(L.glow.k * swell);
    this.glow.alpha = L.glow.a;
    this.star.scale.set(L.burst.k * swell * (1 + L.blow.pop * pop));
    this.star.alpha = lerp(L.burst.a, 1, pop);
    this.star.rotation -= dt * L.burst.turn;
    const last = 1 - clamp01(this.landed / D.landS), k = D.k * (1 + D.land * last * last * last + J.swell * this.strain + D.breath * Math.sin(t * D.hz)), hot = Math.max(this.strain * J.hot, last * last * D.lit);
    this.sum.scale.set(k);
    this.sum.x = J.shiver * this.strain * Math.sin(t * J.hz);
    this.sum.hot.visible = hot > gearsLook.few;
    this.sum.hot.alpha = hot;
    this.bright = Math.max(this.strain, last);
    this.twinkle(dt, out);
  }
  /** the gold catches the light, now here, now there */
  private twinkle(dt: number, out: number): void {
    const Z = L.twinkle;
    this.glint += dt;
    if (!this.struck || out > 0 || this.glint < Z.every) return;
    this.glint = 0;
    this.h.sparks.add({ art: "fx_glint", x: this.x + lerp(-Z.w, Z.w, Math.random()), y: this.y + lerp(-Z.h, Z.h, Math.random()), g: 0, size: lerp(Z.size, Z.sizeMax, Math.random()), life: Z.life, fade: Z.fade, vr: Z.turn });
  }
  /** a word of the sum has struck */
  private landing(y: number): void {
    throwLights(this.h.sparks, this.x, this.y + B.y + y, L.streaks / 4);
    this.h.shake(gearsLook.start.shake / 3, 0.25); // not-look: a lesser blow
    haptic("land");
  }
  /** the words under the frame, the line under them, the crown */
  private tell(t: number, dt: number, out: number): void {
    const k = this.all ? "all" : "chance", c = this.says[k], line = this.lines[k], u = (t - B.lineAt) / B.s, { crown } = this, go = out * out * out;
    if (t >= B.at && !c.on) c.say();
    c.pose(this.x, this.y + B.y, 1, 1);
    c.step(dt, go, this.gemY - this.y - B.y);
    line.visible = u > 0;
    line.y = B.line;
    line.scale.set(Math.min(B.lineK, B.w / line.wide) * lerp(B.from, 1, outBack(u, B.over)));
    line.alpha = clamp01(u * 3);
    if (!this.all) return;
    const v = clamp01((t - X.at) / X.s), q = X.ring * ring(t - X.at - X.s, X.ringHz, X.ringDamp);
    crown.visible = t > X.at;
    crown.y = lerp(X.from, X.y, inCubic(v));
    crown.scale.set(X.k * (1 + q), X.k * (1 - q));
    if (v < 1 || this.crowned) return;
    this.crowned = true;
    haptic("land");
    this.h.blows.hit(this.x, this.y + X.y, 1, 2);
    throwLights(this.h.sparks, this.x, this.y + X.y, L.streaks / 2);
    this.h.shake(gearsLook.start.shake / 2, 0.3); // not-look: a lesser blow
  }
  /** it goes into the emerald: a breath out, then in and down */
  private dive(out: number, dt: number): void {
    const V = L.dive, u = out * out * out, k = lerp(1 + V.back * bell(out * 2), V.end, u), { plate, group, rays } = this, { hot } = this.sum;
    const x = lerp(this.x, this.gemX, u), y = lerp(this.y, this.gemY, u);
    plate.position.set(x, y);
    group.position.set(x, y);
    group.scale.set(k);
    group.rotation = V.spin * u;
    rays.position.set(x, y);
    rays.scale.set(lerp(1, V.end, u));
    if (out > 0) {
      plate.scale.set(plate.k * k);
      plate.rotation = V.spin * u;
    }
    plate.glow(dt, this.bright);
    hot.position.set(x + D.y * Math.sin(plate.rotation) * -plate.scale.x, y + D.y * plate.scale.y);
    hot.rotation = plate.rotation;
    hot.scale.set(plate.scale.x * this.sum.scale.x, plate.scale.y * this.sum.scale.y);
  }
  /** a word of the miss has struck: a dull blow, no feast */
  private sighed(i: number, y: number): void {
    const { h } = this;
    throwLights(h.sparks, this.x, this.y + y, Y.streaks);
    h.shake(Y.shake * (i + 1), 0.3); // not-look: the second is the harder
    haptic(i ? "error" : "land");
  }
  private sigh(dt: number): void {
    const c = this.none, t = this.t - Y.at, out = clamp01((this.t - this.leave) / Y.outS), u = inCubic(out);
    if (t >= 0 && !c.on) c.say();
    // they fall to pieces
    if (out > 0) c.break();
    c.pose(this.x, this.y + Y.drop * smooth(0, Y.stay, t) + Y.sink * u, lerp(1, Y.small, u), 1);
    c.step(dt, 0, 0);
  }
}

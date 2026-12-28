// The great watch of won tries: it swings up out of the dark into the light of the hall, its hands whirl with the tickets that circle round it, snap to the twelve, and it strikes: all of it leaps, its numerals
// flare one after another round the dial, wheels fly out of it. Then it steps back into the dusk: the sum stands before it. The same painted parts as the watch of «Тапай, заводи» (windWatch.ts), its rim and hands.
import { Container, type Sprite } from "pixi.js";
import type { ArtName } from "../../../design/art";
import { galaLook } from "../../../design/parts/reelsGala";
import { watchLook } from "../../../design/parts/reelsWatch";
import { approach, clamp01, lerp, mixTint, outBack, smooth, springStep, TAU } from "../../../fx/curves";
import { type Emitter, fly } from "../../../fx/particles";
import { blink, spr } from "../parts";
import { Hands } from "../windHands";
import { Rim } from "../windRim";

const W = galaLook.watch, L = watchLook, F = W.flare, S = W.spring, NEVER = Infinity, ALL = L.numerals;

export class GreatWatch {
  readonly body = new Container({ label: "galaWatch" });
  readonly shine = new Container({ label: "galaWatchShine" });
  private readonly hands = new Hands();
  private readonly rim = new Rim();
  private readonly bow = spr("rl_wa_bow", 0, L.ear.hinge);
  private readonly gears = [spr("rl_wa_gear0"), spr("rl_wa_gear1"), spr("rl_wa_gear2")] as const;
  private readonly numerals: Sprite[] = [];
  private readonly flares: Sprite[] = [];
  private readonly gleams = [spr("rl_wa_rim"), spr("rl_wa_rim")] as const;
  private x = 0;
  private y = 0;
  private k = 1;
  /** s since: it set off; its hands snap; it struck; it goes */
  private t = NEVER;
  private struckT = NEVER;
  private out = NEVER;
  /** how far it is wound, 0..1: the share of the tickets' way */
  heat = 0;
  /** what stands before it: it is to step back, how far it has */
  behind = false;
  private away = 0;
  /** pressed by its own blow */
  private px = 0;
  private pv = 0;
  constructor() {
    this.bow.anchor.y = L.ear.at;
    this.gears.forEach((g, i) => g.position.set(L.train.at[i][0], L.train.at[i][1]));
    for (let i = 0; i < ALL; i++) {
      const a = ((i + 1) / ALL) * TAU - TAU / 4, x = Math.cos(a) * L.numeralR, y = Math.sin(a) * L.numeralR, art = `rl_wa_n${i + 1}` as ArtName, s = blink(art, x, y), f = blink(art, x, y);
      s.visible = f.visible = false;
      f.blendMode = "add";
      this.numerals.push(s);
      this.flares.push(f);
    }
    for (const g of this.gleams) {
      g.tint = L.rim.tint;
      g.blendMode = "add";
    }
    this.body.addChild(spr("rl_wa_plate", L.window.x, L.window.y), ...this.gears, spr("rl_wa_dial"), this.hands.gold, ...this.numerals, this.bow, this.rim, spr("rl_wa_crown", L.crown.x, L.crown.y), spr("rl_wa_neck", L.neck.x, L.neck.y), this.hands.body);
    this.shine.addChild(...this.gleams, ...this.flares);
    this.body.eventMode = this.shine.eventMode = "none";
    this.stop();
  }
  get on(): boolean {
    return this.t < NEVER;
  }
  place(x: number, y: number, k: number): void {
    this.x = x;
    this.y = y;
    this.k = k;
  }
  open(): void {
    this.t = this.heat = this.away = this.px = this.pv = 0;
    this.struckT = this.out = NEVER;
    this.behind = false;
    this.hands.fresh();
    this.rim.fresh();
    this.body.visible = this.shine.visible = true;
    this.step(0);
  }
  /** it strikes twelve */
  strike(sparks: Emitter): void {
    if (!this.on) return;
    this.struckT = 0;
    this.pv = S.v;
    this.heat = 1;
    fly(sparks, W.gears, this.x, this.y, W.gears.n);
  }
  close(): void {
    if (this.on && this.out === NEVER) this.out = 0;
  }
  stop(): void {
    this.t = this.struckT = this.out = NEVER;
    this.body.visible = this.shine.visible = false;
  }
  step(dt: number): void {
    if (this.t === NEVER) return;
    this.t += dt;
    this.struckT += dt;
    this.out += dt;
    if (this.out < NEVER && this.out >= W.outS) return this.stop();
    const { body, shine, hands, gears, struckT } = this, h = springStep(dt), struck = struckT < NEVER, u = clamp01(this.t / W.s), come = outBack(u, W.over), gone = this.out < NEVER ? this.out / W.outS : 0, wound = lerp(W.heat[0], W.heat[1], this.heat);
    this.pv += (-this.px * S.stiff - this.pv * S.damp) * h;
    this.px += this.pv * h;
    hands.step(dt, struck || this.heat >= W.snap ? "breath" : "wind", wound);
    this.rim.step(dt, this.heat * ALL, struck && struckT < W.stormS);
    // its wheels run with the hands, each tooth by tooth against the next
    for (let i = 0, a = 0; i < gears.length; i++) {
      a = ((i % 2 ? -1 : 1) * hands.run * TAU * L.train.teeth[0]) / (L.train.slow * L.train.teeth[i]);
      gears[i].rotation = a;
    }
    this.away = approach(this.away, this.behind ? 1 : 0, W.back.rate, dt);
    const k = this.k * lerp(W.from, 1, come) * (1 + this.px) * lerp(1, W.back.k, this.away) * lerp(1, W.end, smooth(0, 1, gone)), on = clamp01(u * 4) * (1 - gone);
    body.position.set(this.x, this.y + W.rise * (1 - come));
    body.scale.set(k);
    body.rotation = W.turn * (1 - come);
    body.alpha = on;
    body.tint = mixTint(0xffffff, W.back.tint, this.away); // not-look: from no tint
    shine.position.copyFrom(body.position);
    shine.scale.copyFrom(body.scale);
    shine.rotation = body.rotation;
    shine.alpha = on;
    this.lights(struckT, wound);
  }
  /** the numerals flare round the dial from the twelve on; the rim gleams with the speed of the hands */
  private lights(t: number, wound: number): void {
    const { numerals, flares, gleams, hands } = this, dim = 1 - this.away;
    for (let i = 0; i < ALL; i++) {
      const s = numerals[i], f = flares[i], u = t === NEVER ? 1 : (t - ((i + 1) % ALL) * F.lag) / F.s;
      // as it is wound they burn one after another, as in the watch the player winds himself
      s.visible = t < NEVER || i < Math.floor(wound * ALL);
      f.visible = u > 0 && u < 1;
      if (!f.visible) continue;
      f.alpha = F.a * (1 - u) ** 2;
      f.scale.set(lerp(1, F.k, u));
    }
    for (let i = 0; i < gleams.length; i++) {
      const g = gleams[i];
      g.rotation = hands.run * W.rim * TAU + i * Math.PI;
      g.alpha = W.gleam * Math.max(wound, t < NEVER ? 1 : 0) * dim;
      g.visible = g.alpha > galaLook.few;
    }
  }
}

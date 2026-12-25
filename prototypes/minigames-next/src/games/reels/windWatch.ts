// The antique pocket watch of «Тапай, заводи»: it comes up out of the console's stone, the chain comes down to it out of the arch, and it stands in the middle of the running reels. A tap never moves
// it aside: it winds it. The rim (windRim.ts) turns a click on, the crown is driven into the neck, the bow is thrown back, all of it is pressed straight in and leaps out again, one more numeral burns and its hands
// (windHands.ts) are thrown on and run faster, the movement with them. Wound to the top its hands meet at
// the twelve and it holds its breath; the rest is the finale's (windFinale.ts).
import { Container, Rectangle, Sprite, Texture } from "pixi.js";
import type { ArtName } from "../../design/art";
import { watchLook as L } from "../../design/parts/reelsWatch";
import { approach, bell, clamp01, inCubic, lerp, outBack, smooth, TAU } from "../../fx/curves";
import { type Emitter, scaled } from "../../fx/particles";
import { blink, part, spr } from "./parts";
import { Chain } from "./windChain";
import { Hands } from "./windHands";
import { Rim } from "./windRim";

export type Mood = "wind" | "breath" | "storm";
const T = L.train, N = L.lit, D = L.dust, C = L.crown, EAR = L.ear, X = L.shell.glint, STONES = 4, ALL = L.numerals, OFF = -1;
const between = (p: readonly [number, number]): number => lerp(p[0], p[1], Math.random());
/** a spring: how far, how fast */
interface Spring { x: number; v: number }
const swing = (s: Spring, to: { readonly stiff: number; readonly damp: number }, h: number): void => {
  s.v += (-s.x * to.stiff - s.v * to.damp) * h;
  s.x += s.v * h;
};
const NUMERALS = Array.from({ length: ALL }, (_, i) => `rl_wa_n${i + 1}` as ArtName);

export class Watch {
  readonly body = new Container({ label: "windWatch" });
  /** what shines on it, for the layer of the lights */
  readonly lights = new Container({ label: "windWatchLights" });
  /** how fast its hands run, a share of the fastest: all that speeds up with it follows this one number */
  pace = 0;
  /** how many of its numerals burn; the finale may set it: they are lit and go out one after another */
  burn = 0;
  readonly hands = new Hands();
  private readonly chain = new Chain();
  private readonly gears = [spr("rl_wa_gear0"), spr("rl_wa_gear1"), spr("rl_wa_gear2")] as const;
  private readonly spring = spr("rl_wa_spring", T.at[0][0], T.at[0][1]);
  private readonly balance = spr("rl_wa_balance", T.balance.x, T.balance.y);
  private readonly crown = spr("rl_wa_crown", C.x, C.y);
  private readonly bow = spr("rl_wa_bow", 0, EAR.hinge);
  private readonly rim = new Rim();
  /** its rubies flash, the crown's flares */
  private readonly glints: Sprite[] = [];
  private readonly crownStar = spr("rl_vd_burst", C.x, C.flare.y);
  /** the numerals that burn; since when (under 0: dark); how bright; the flash one is thrown out of the enamel with; the fire of the last ones */
  private readonly lit: Sprite[] = [];
  private readonly litT = new Float32Array(ALL).fill(OFF);
  private readonly litK = new Float32Array(ALL);
  private readonly flashes: Sprite[] = [];
  private readonly hot: Sprite[] = [];
  private readonly glow = spr("rl_glow", L.window.x, L.window.y, L.window.glow);
  private readonly sheen = spr("rl_wa_fan1", 0, 0, L.sheen.k);
  private readonly rims = [spr("rl_wa_rim"), spr("rl_wa_rim")] as const;
  private readonly trail = spr("rl_fm_streak");
  private x = 0;
  private y = 0;
  private fit = 1;
  private toX = 0;
  private toY = 0;
  private t = -1;
  private out = -1;
  /** pressed in (under 0) by a tap; its hands and numerals leap out; the crown is down (1); the bow is thrown back */
  private readonly press: Spring = { x: 0, v: 0 };
  private readonly leap: Spring = { x: 0, v: 0 };
  private readonly down: Spring = { x: 0, v: 0 };
  private readonly ear: Spring = { x: 0, v: 0 };
  private wide = 0;
  private struck = false;
  private early = 0;
  /** in this frame it has run down by a click */
  slips = false;
  /** how far it is wound, as its spring shows it; the rim lights up under a tap; the wheel's swing */
  private wind = 0;
  private tapT = OFF;
  private tapA = 0;
  /** how hard the last tap was, for the flares of its stones */
  private hard = 1;
  private swung = 0;
  /** the first gear: rounds */
  private train = 0;
  private dustT = 0;
  private clock = 0;

  /** `dust`: where the gold off its hands flies */
  constructor(private readonly dust: Emitter) {
    this.bow.anchor.y = EAR.at;
    this.gears.forEach((g, i) => g.position.set(T.at[i][0], T.at[i][1]));
    for (let i = 0; i < ALL; i++) {
      const at = this.numeral(i), s = blink(NUMERALS[i], at.x, at.y), f = blink(NUMERALS[i], at.x, at.y);
      s.visible = false;
      this.lit.push(s);
      this.flashes.push(f);
      if (i < N.hot) continue;
      const g = blink("rl_glow", at.x, at.y, N.glow);
      g.tint = N.tint;
      this.hot.push(g);
    }
    const [g0, g1, g2] = this.gears, S = L.stem, neck = part("rl_wa_neck"), f = neck.frame;
    const stem = new Sprite({ texture: new Texture({ source: neck.source, frame: new Rectangle(f.x + S.cut[0] * f.width, f.y + S.cut[1] * f.height, S.cut[2] * f.width, S.cut[3] * f.height) }), anchor: { x: 0.5, y: 1 }, x: L.neck.x, y: S.y }); // not-look: it is held by the middle of its foot
    stem.setSize(S.w, S.h);
    this.body.addChild(this.chain, spr("rl_wa_plate", L.window.x, L.window.y), g0, this.spring, g1, g2, this.balance, spr("rl_wa_dial"), this.hands.gold, ...this.lit, this.bow, this.rim, stem, this.crown, spr("rl_wa_neck", L.neck.x, L.neck.y), this.hands.body);
    for (let i = 0; i < STONES; i++) this.glints.push(blink("rl_twinkle"));
    this.glow.tint = L.window.tint;
    this.sheen.tint = L.sheen.tint;
    this.trail.tint = L.trail.tint;
    this.trail.anchor.x = 1; // not-look: its head is its end
    this.lights.addChild(this.trail, this.glow, this.sheen, ...this.rims, ...this.hot, ...this.flashes, ...this.glints, this.crownStar);
    for (const r of this.rims) r.tint = L.rim.tint;
    for (const s of this.lights.children) s.blendMode = "add";
    this.show(false);
  }
  private show(on: boolean): void {
    this.body.visible = this.lights.visible = on;
  }
  place(x: number, y: number, fit: number, toX: number, toY: number): void {
    this.x = x;
    this.y = y;
    this.fit = fit;
    this.toX = toX;
    this.toY = toY;
  }
  get on(): boolean {
    return this.t >= 0;
  }
  /** it stands there and takes taps */
  get stands(): boolean {
    return this.t >= L.inS && this.out < 0;
  }
  /** where its first ruby stands: what a tap throws off the rim leaves from there */
  get turned(): number {
    return this.rim.rotation;
  }
  get size(): number {
    return this.fit;
  }
  /** where its lower edge is now */
  get foot(): number {
    return this.body.y + (L.ring / 2) * this.wide;
  }
  /** the numeral `i` (0: the one a tap lights first), from the middle of the watch, in its own units */
  readonly at = { x: 0, y: 0 };
  numeral(i: number): { x: number; y: number } {
    const a = ((i + 1) / ALL) * TAU - TAU / 4;
    this.at.x = Math.cos(a) * L.numeralR;
    this.at.y = Math.sin(a) * L.numeralR;
    return this.at;
  }
  open(): void {
    if (this.on && this.out < 0) return;
    this.t = 0;
    this.out = this.tapT = OFF;
    this.early = this.pace = this.wind = this.dustT = this.burn = this.tapA = this.train = 0;
    for (const s of [this.press, this.leap, this.down, this.ear]) s.x = s.v = 0;
    this.rim.fresh();
    this.litT.fill(OFF);
    this.litK.fill(0);
    this.struck = false;
    this.hands.fresh();
    this.chain.show(Infinity);
    this.show(true);
  }
  /** it goes back into the stone */
  close(): void {
    if (this.on && this.out < 0) this.out = 0;
  }
  /** the mouth has it over the arch: of its chain only what is under `line` (of the stage) is seen */
  hang(line: number): void {
    const { body, chain } = this;
    this.chain.show((body.y + chain.y * body.scale.y - line) / (chain.scale.y * body.scale.y));
  }
  /** the finale has taken it apart: it is not there any more */
  gone(): void {
    this.t = this.out = -1;
    this.pace = 0;
    this.show(false);
  }
  /** a tap; `h`: how far it is wound */
  hit(h: number): void {
    // in the frame of the touch it is in as far as it goes; from there all of it springs
    this.press.x = Math.min(this.press.x, -lerp(L.press[0], L.press[1], h));
    this.press.v = 0;
    this.leap.v = lerp(L.leap.v[0], L.leap.v[1], h);
    this.down.x = 1; // not-look: all the way
    this.down.v = 0;
    this.ear.v = lerp(EAR.v[0], EAR.v[1], h);
    this.hands.hit(Math.min(1, h + 1 / ALL));
    this.tapT = 0;
    this.tapA = L.tap.a;
    this.hard = lerp(L.tap.hard[0], L.tap.hard[1], h);
    for (let i = 0, n = scaled(lerp(D.tap[0], D.tap[1], h)); i < n; i++) this.shed(h, true);
  }
  /** a tap while it is thrown in */
  wait(): void {
    if (this.on && this.out < 0) this.early++;
  }
  /** gold off the end of the minute hand, the way it turns; `streak`: a long one, off a tap */
  private shed(h: number, streak: boolean): void {
    const a = this.hands.angle - TAU / 4 - Math.random() * TAU * Math.min(1, 0.1 + h), v = lerp(D.v[0], D.v[1], h) * (0.5 + Math.random()), r = D.r * this.wide, c = Math.cos(a), s = Math.sin(a); // not-look: from the hand back as far as its fan goes; not one like another
    this.dust.add({ art: streak ? "rl_fm_streak" : "rl_glow", x: this.body.x + c * r, y: this.body.y + s * r, vx: (c * D.out - s) * v, vy: (s * D.out + c) * v, g: D.g, drag: D.drag, size: between(streak ? D.streak : D.size), life: between(D.life), fade: D.fade, align: streak, tint: D.tints[Math.floor(Math.random() * D.tints.length)] });
  }
  /** True in the frame it strikes its place */
  step(dt: number, mood: Mood, heat: number): boolean {
    if (!this.on) return false;
    this.t += dt;
    this.clock += dt;
    if (this.out >= 0) this.out += dt;
    const h = Math.min(dt, 0.02); // not-look: a long frame does not throw the springs
    swing(this.press, L.spring, h);
    swing(this.leap, L.leap, h);
    swing(this.down, C.spring, h);
    swing(this.ear, EAR.spring, h);
    const now = !this.struck && this.t >= L.inS;
    if (now) {
      this.struck = true;
      this.press.v += L.slam;
      this.ear.v = EAR.v[0];
      for (; this.early > 0; this.early--) this.hit(heat);
    }
    const { hands } = this, leaves = this.out >= 0;
    hands.step(dt, leaves ? "down" : mood, heat);
    this.pace = hands.climb;
    // the finale rules them in its storm
    const lit = this.burn;
    if (mood !== "storm") this.burn = Math.floor((leaves ? Math.min(heat, 1 - this.out / L.downS) : heat) * ALL + 0.05); // not-look: the rounding of a share
    // it turns back as it runs down, and with every click it has lost it gives a start
    if ((this.slips = !leaves && mood === "wind" && this.burn < lit)) {
      this.press.v += L.slip.v;
      this.ear.v += L.slip.ear;
    }
    this.rim.step(dt, leaves ? 0 : heat * ALL, mood === "storm");
    this.works(dt, heat);
    this.numerals(dt);
    this.shine(dt);
    this.draw();
    this.dustT += dt;
    if (this.struck && !leaves && mood !== "breath" && this.dustT > lerp(D.every[0], D.every[1], this.pace)) {
      this.dustT = 0;
      this.shed(this.pace, false);
    }
    if (this.out >= L.outS) this.gone();
    return now;
  }
  /** the train under the open middle: every tooth in a gap of the next gear */
  private works(dt: number, heat: number): void {
    const { gears, hands } = this, B = T.balance, S = T.spring, n = T.teeth;
    this.wind = approach(this.wind, heat, S.rate, dt);
    this.train += Math.min(hands.v / T.slow, T.most / n[0]) * dt;
    gears[0].rotation = this.train * TAU;
    for (let i = 1; i < gears.length; i++) {
      const a = T.at[i - 1], b = T.at[i], to = Math.atan2(b[1] - a[1], b[0] - a[0]);
      gears[i].rotation = to + Math.PI * (1 - 1 / n[i]) + ((to - gears[i - 1].rotation) * n[i - 1]) / n[i];
    }
    this.spring.rotation = gears[0].rotation - this.wind * S.turn;
    this.spring.scale.set(lerp(S.k[0], S.k[1], this.wind) * (1 + this.press.x * S.press));
    this.swung += TAU * lerp(B.hz[0], B.hz[1], this.pace) * dt * (hands.v > 0 ? 1 : 0);
    this.balance.rotation = lerp(B.swing[0], B.swing[1], this.pace) * Math.sin(this.swung);
    this.crown.y = C.y + C.push * this.down.x;
    this.crown.scale.set(1 + C.wide * this.down.x, 1 - C.flat * this.down.x); // not-look: its own size and what its spring adds
    this.bow.scale.y = 1 + this.ear.x; // not-look: its own size and what its spring adds
    hands.body.scale.set(1 + L.leap.hands * this.leap.x); // not-look: its own size and what its spring adds
    this.rim.scale.set(1 + L.leap.rim * this.leap.x); // not-look: its own size and what its spring adds
  }
  /** the numeral `i` flashes */
  flare(i: number): void {
    this.litT[i] = N.late;
  }
  private numerals(dt: number): void {
    const { lit, flashes, hot, litT, litK, hands } = this;
    for (let i = 0; i < ALL; i++) {
      const on = i < this.burn, s = lit[i], f = flashes[i];
      if (!on) litT[i] = OFF;
      else litT[i] = litT[i] < 0 ? 0 : litT[i] + dt;
      const u = (litT[i] - N.late) / N.s, k = (litK[i] = on ? (u > 0 ? 1 : litK[i]) : Math.max(0, litK[i] - dt / N.outS));
      s.visible = k > 0;
      f.visible = u > 0 && u < 1;
      if (i >= N.hot) {
        const g = hot[i - N.hot];
        g.visible = s.visible;
        g.alpha = k * N.a * (0.75 + 0.25 * Math.sin(this.clock * TAU * N.hz + i)); // not-look: a fire breathes
      }
      if (!s.visible) continue;
      // it is thrown out of the enamel and answers the hand that passes it; as it goes dark it sinks back into it
      s.alpha = k;
      const hop = this.tapT < 0 ? 0 : bell(clamp01((this.tapT - (this.burn - 1 - i) * N.hop.lag) / N.hop.s)) * N.hop.k;
      s.scale.set((1 + L.leap.lit * this.leap.x + hop) * (on ? (u < 1 ? lerp(N.from, 1, clamp01(u * (2 - u))) : 1) : lerp(N.sinks, 1, k)) + N.pass * Math.pow(Math.max(0, Math.cos(hands.angle - ((i + 1) / ALL) * TAU)), 12)); // not-look: only as it is over it
      if (!f.visible) continue;
      f.alpha = N.bright * (1 - u) * (1 - u);
      f.scale.set(lerp(1, N.flash, u));
    }
  }
  /** all that shines on it */
  private shine(dt: number): void {
    const { pace, hands, rims, sheen } = this, R = L.rim, S = L.sheen, G = L.tap;
    if (this.tapT >= 0) this.tapT += dt;
    // a tap runs round the rim, never over the dial: there the hand is to be seen
    const u = this.tapT < 0 ? 1 : clamp01(this.tapT / G.s), hit = this.tapA * (1 - u) * (1 - u);
    this.glow.alpha = lerp(L.window.a[0], L.window.a[1], pace) + hit * L.window.tap;
    this.stones();
    sheen.alpha = lerp(S.a[0], S.a[1], pace);
    sheen.visible = sheen.alpha > 0.002; // not-look: under half a step of a colour, and it is as wide as the dial
    sheen.rotation = hands.angle + S.lag;
    for (let i = 0; i < 2; i++) {
      rims[i].rotation = hands.run * R.slow * TAU + i * Math.PI;
      rims[i].alpha = Math.min(1, hit + lerp(R.a[0], R.a[1], pace) * (i ? smooth(0.2, 0.6, pace) : 1)); // not-look: the second one comes with the speed
      rims[i].visible = rims[i].alpha > 0.01; // not-look: as good as out
    }
  }
  /** the rubies of the rim and of the crown answer a tap with their own light */
  private stones(): void {
    const { tapT, glints, crownStar, rim } = this, F = C.flare, u = tapT < 0 ? 1 : tapT / X.s, w = tapT < 0 ? 1 : tapT / F.s;
    for (let i = 0; i < STONES; i++) {
      const g = glints[i], a = rim.rotation + (i / STONES) * TAU;
      g.visible = u < 1;
      if (!g.visible) continue;
      g.position.set(Math.cos(a) * X.r, Math.sin(a) * X.r);
      g.scale.set(lerp(X.k[0], X.k[1], u) * this.hard);
      g.rotation = u;
      g.alpha = X.a * (1 - u * u);
    }
    crownStar.visible = w < 1;
    if (!crownStar.visible) return;
    crownStar.y = F.y + C.push * this.down.x;
    crownStar.scale.set(lerp(F.k[0], F.k[1], w) * this.hard);
    crownStar.rotation = w;
    crownStar.alpha = F.a * (1 - w) ** 2;
  }
  private draw(): void {
    const { body, lights, chain, trail, fit, out } = this, u = clamp01(this.t / L.inS), low = 1 - Math.pow(u, L.rise), v = clamp01((out - L.downS) / (L.outS - L.downS)), go = inCubic(v), down = low + (1 - low) * go;
    // nearer for a moment before it goes; drawn out along its way
    const lift = out < 0 ? 0 : L.lift * smooth(0, L.downS, out) * (1 - v), way = u < 1 ? u : v, long = L.long * Math.sin(way * Math.PI);
    this.wide = fit * lerp(1, L.from, low) * lerp(1, L.away, go) * (1 + this.press.x + lift);
    body.position.set(lerp(this.x, this.toX, down), lerp(this.y, this.toY, down));
    body.scale.set(this.wide * (1 - long / 2), this.wide * (1 + long));
    lights.position.copyFrom(body.position);
    lights.scale.copyFrom(body.scale);
    // the chain keeps its size and hangs from the arch: it is there as the watch strikes its place, and up again as it falls
    const S = L.chain, off = u < 1 ? 1 - outBack((u - S.from) / (1 - S.from), 0.8) : smooth(0, 0.6, v); // not-look: it swings past its end a little
    chain.scale.set(fit / body.scale.x, fit / body.scale.y);
    chain.position.set((this.x - body.x) / body.scale.x, (this.y + fit * ((EAR.hinge + (L.bow - EAR.hinge) * this.bow.scale.y) * (1 + this.press.x + lift) - S.drop * off) - body.y) / body.scale.y);
    chain.visible = off < 1;
    trail.visible = way > 0 && way < 1;
    if (!trail.visible) return;
    const V = L.trail;
    const a = (trail.rotation = Math.atan2(this.y - this.toY, this.x - this.toX) + (out < 0 ? 0 : Math.PI));
    trail.position.set(-Math.cos(a) * V.back, -Math.sin(a) * V.back);
    trail.alpha = V.a * Math.sin(way * Math.PI);
    trail.scale.set(V.long / lerp(0.4, 1, way), V.wide); // not-look: in units of the watch, which grows on its way
  }
}

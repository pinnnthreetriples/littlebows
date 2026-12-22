// «Лови шестерёнки»: after a spin eight gears jump out of the machine for three seconds; a caught one flies into the counter. The lamps are
// the clock. Built once, ahead; where a gear is, is a function of its time, so nothing is made while they are out.
import { Container, type Sprite, Texture } from "pixi.js";
import { haptic } from "../../core/telegram";
import { ONE, reelsLook, type Tone } from "../../design/parts/reels";
import { ease } from "../../design/tokens";
import { clamp01, lerp, outBack, outQuad } from "../../fx/curves";
import type { Emitter } from "../../fx/particles";
import { words } from "../../i18n/reels/ru";
import { track } from "../../services/events";
import type { Acts } from "./acts";
import type { Glyph } from "./counter";
import { Digits } from "./digits";
import { bake, burst, middle, pill, round, spr, word } from "./parts";

const C = reelsLook.catch, W = reelsLook.stage.w, SIGNS = reelsLook.digit.signs, TEN = 10, ROWS = 4;
type Plate = keyof typeof C.plates;
type Phase = "off" | "ready" | "go" | "end";
/** a gear: in the machine, out, caught and on its way to the counter, fallen */
type Where = "in" | "out" | "caught" | "fallen" | "gone";
interface Gear { box: Container; pic: Sprite; halo: Sprite; x: number; y: number; fromX: number; up: number; sx: number; sy: number; at: number; t: number; where: Where; way: number; nth: number }

const hubTex = (): Texture => {
  const H = C.hub, r = H.r;
  return bake("rl:gearHub", 2 * r, 2 * r, (c) => {
    round(c, r, r, r, H.rim);
    round(c, r, r, H.glassR, H.glass);
    round(c, r + H.at, r + H.at, H.shineR, H.shine);
  });
};

export interface CatchHost { acts: Acts; sparks: Emitter; say: (g: readonly Glyph[]) => void; lamps: (pairs: number | null) => void; shake: (y: number, s: number) => void }

export class Catch {
  /** the dark over the reels, under the arch */
  readonly veil: Sprite = middle(Texture.WHITE);
  readonly root = new Container({ label: "catch" });
  /** their lights, added to the picture: all under all the gears, so the two are two draw calls */
  private readonly halos = new Container({ label: "halos" });
  private readonly field = new Container({ label: "gears" });
  private readonly gears: Gear[] = [];
  private readonly plus: { w: Container; t: number; x: number; y: number }[] = [];
  private readonly plates = {} as Record<Plate, Container>;
  private readonly num = new Digits("rl_dw", ROWS);
  private readonly spots: { col: number; row: number }[] = [];
  private phase: Phase = "off";
  private t = 0;
  private lit = 0;
  caught = 0;
  private top = 0;
  private low = 0;
  private bottom = 0;
  private done: ((n: number) => void) | null = null;
  constructor(private readonly h: CatchHost) {
    this.veil.anchor.set(0);
    this.veil.tint = reelsLook.win.dusk;
    this.veil.eventMode = "static";
    this.root.visible = this.veil.visible = false;
    this.root.addChild(this.halos, this.field);
    this.halos.eventMode = "none";
    for (let col = 0; col < C.cols.length; col++) for (let row = 0; row < ROWS; row++) this.spots.push({ col, row });
  }
  get on(): boolean {
    return this.phase !== "off";
  }
  /** its pictures and words, made ahead one a step */
  steps(): (() => void)[] {
    const plate = (k: Plate, first: string, second?: string) => () => {
      const [w, tall, tone] = C.plates[k] as readonly [number, number, Tone], c = new Container({ label: k }), a = word(first, "big", w - C.pad);
      c.addChild(pill(w, tall, tone), a);
      c.visible = false;
      this.plates[k] = c;
      this.root.addChild(c);
      if (!second) return;
      const b = word(second, "head", w - C.pad);
      a.y = C.line1;
      b.y = C.line2;
      c.addChild(b);
      if (k !== "chance") return;
      const num = 3 * C.step, all = a.wide + C.gap + num, fit = Math.min(1, (w - C.pad) / all);
      a.scale.set(fit);
      a.x = (-all / 2 + a.wide / 2) * fit;
      this.num.position.set((all / 2 - num / 2) * fit, C.line1);
      this.num.scale.set(fit);
      c.addChild(this.num);
    };
    return [
      () => void hubTex(),
      ...Array.from({ length: C.n }, (_, i) => () => this.gear(i)),
      plate("intro", words.catchTitle, words.catchRule), plate("chance", words.catchChance, words.catchNext), plate("all", words.catchAll, words.catchSure), plate("none", words.catchNone),
      () => {
        for (let i = 0; i < C.n; i++) {
          const w = word(words.catchPlus, "big");
          w.visible = false;
          this.plus.push({ w, t: C.plus.s, x: 0, y: 0 });
          this.root.addChild(w);
        }
        this.seat();
      },
    ];
  }
  private gear(i: number): void {
    const box = new Container({ label: "gear" }), halo = spr("rl_glow", 0, 0, C.halo.k), pic = spr(i % 3 === 2 ? "rl_big_c" : "rl_big_g", 0, 0, C.k);
    halo.tint = C.halo.tint;
    halo.blendMode = "add";
    this.halos.addChild(halo);
    halo.visible = false;
    box.addChild(pic, middle(hubTex()));
    box.visible = false;
    box.cursor = "pointer";
    box.hitArea = { contains: (x, y) => x * x + y * y < C.touch * C.touch };
    const o: Gear = { box, pic, halo, x: 0, y: 0, fromX: 0, up: 0, sx: 0, sy: 0, at: i * C.every, t: 0, where: "in", way: i % 2 ? 1 : -1, nth: 0 };
    box.on("pointerdown", () => this.take(o));
    this.gears.push(o);
    this.field.addChild(box);
  }
  /** `top`: the arch's foot; `desk`: where the console begins; `end`: the stage's end */
  place(top: number, desk: number, end: number): void {
    const up = reelsLook.paper.above;
    this.top = top;
    this.low = desk + C.over;
    this.bottom = end;
    this.veil.position.set(0, top - up);
    this.veil.setSize(W, end - top + up);
    this.seat();
  }
  private seat(): void {
    for (const c of Object.values(this.plates)) c.position.set(W / 2, (this.top + this.low) / 2);
  }

  // ---- the game ----
  /** Resolves with how many were caught, once all of it has gone. */
  open(): Promise<number> {
    const { acts } = this.h;
    this.shuffle();
    this.phase = "ready";
    this.t = this.caught = 0;
    this.lit = C.clockK;
    this.root.visible = this.veil.visible = true;
    acts.fromTo(this.veil, { alpha: 0 }, { alpha: C.veilA, duration: C.inS, overwrite: true });
    this.pop("intro");
    this.tell(0);
    this.h.lamps(C.clockK);
    haptic("spinStart");
    return new Promise((done) => (this.done = done));
  }
  /** eight places, the corners first, never two on one */
  private shuffle(): void {
    const S = this.spots, corner = (o: { col: number; row: number }): number => (o.col !== 1 && (o.row === 0 || o.row === ROWS - 1) ? 0 : 1);
    for (let i = S.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1)), o = S[i];
      S[i] = S[j];
      S[j] = o;
    }
    S.sort((a, b) => corner(a) - corner(b));
    const y0 = this.top + C.topGap, tall = this.low - C.footGap - y0, J = C.jump, off = (): number => (Math.random() - 0.5) * 2 * C.jitter;
    this.gears.forEach((o, i) => {
      const { col, row } = S[i], mid = col === 1;
      o.x = C.cols[col] + off();
      o.y = y0 + (tall * row) / (ROWS - 1) + off();
      o.fromX = mid ? o.x : col ? W + J.side : -J.side;
      o.up = mid ? J.upMid : J.up;
      o.where = "in";
      o.t = 0;
      o.box.visible = false;
      o.box.alpha = 1;
    });
  }
  private pop(k: Plate, wait = 0): void {
    const c = this.plates[k], A = this.h.acts;
    A.call(wait, () => (c.visible = true));
    A.fromTo(c, { alpha: 0 }, { alpha: 1, duration: C.outS, delay: wait, overwrite: true });
    A.fromTo(c.scale, { x: C.popFrom, y: C.popFrom }, { ...ONE, duration: C.popS, delay: wait, ease: ease.popStrong, overwrite: true });
  }
  private drop(k: Plate): void {
    const c = this.plates[k];
    this.h.acts.to(c, { alpha: 0, duration: C.outS, overwrite: true, onComplete: () => void (c.visible = false) });
  }
  /** the promise in the counter */
  private tell(n: number): void {
    this.h.say(n === C.n ? ["1", "0", "0", "%"] : ["+", ...String(n * C.percent), "%"]);
  }
  private take(o: Gear): void {
    if (this.phase !== "go" || o.where !== "out") return;
    const p = this.plus[this.caught];
    o.where = "caught";
    o.nth = ++this.caught;
    o.sx = o.box.x;
    o.sy = o.box.y;
    o.t = 0;
    o.box.eventMode = "none";
    if (o.nth === 1) track("reels_bonus", { step: "started", caught: 1 });
    haptic("land");
    burst(this.h.sparks, o.sx, o.sy, C.sparks);
    p.t = 0;
    p.x = Math.max(C.plus.edge, Math.min(W - C.plus.edge, o.sx));
    p.y = o.sy - C.plus.up;
    if (this.caught === C.n) this.over();
  }
  private over(): void {
    const { acts } = this.h, n = this.caught, all = n === C.n, plate: Plate = all ? "all" : n ? "chance" : "none", wait = n ? C.sayAt.some : C.sayAt.none;
    this.phase = "end";
    for (const o of this.gears) {
      if (o.where === "in") o.where = "gone";
      if (o.where !== "out") continue;
      o.where = "fallen";
      o.t = 0;
      o.sx = o.box.x;
      o.sy = o.box.y;
      o.box.eventMode = "none";
    }
    this.h.lamps(all ? C.clockK : 0);
    if (plate === "chance") this.write(n * C.percent);
    this.pop(plate, wait);
    acts.call(wait, () => {
      haptic(all ? "big" : n ? "win" : "error");
      if (all) burst(this.h.sparks, W / 2, (this.top + this.low) / 2, C.all, W);
    });
    acts.call(wait + (all ? C.stay.all : n ? C.stay.some : C.stay.none), () => {
      this.drop(plate);
      this.h.lamps(null);
      acts.to(this.veil, { alpha: 0, duration: C.awayS, overwrite: true, onComplete: () => {
        this.phase = "off";
        this.root.visible = this.veil.visible = false;
        this.done?.(n);
      } });
    });
  }
  private write(p: number): void {
    const N = this.num, D = reelsLook.digit, k = C.digit, two = p >= TEN;
    N.begin();
    N.put(TEN + SIGNS.indexOf("+"), -C.step, 0, k, k, -D.h, D.h);
    if (two) N.put(Math.floor(p / TEN), 0, 0, k, k, -D.h, D.h);
    N.put(p % TEN, two ? C.step : 0, 0, k, k, -D.h, D.h);
    N.put(TEN + SIGNS.indexOf("%"), C.step * (two ? 2 : 1), 0, k, k, -D.h, D.h);
    N.end();
  }

  // ---- every frame ----
  step(dt: number): void {
    if (this.phase === "off") return;
    this.t += dt;
    if (this.phase === "ready" && this.t >= C.ready) {
      this.phase = "go";
      this.t = 0;
      this.drop("intro");
    }
    if (this.phase === "go") {
      const lit = Math.ceil(C.clockK * Math.max(0, 1 - this.t / C.time));
      if (lit !== this.lit) this.h.lamps((this.lit = lit));
      for (let i = 0; i < this.gears.length; i++) if (this.gears[i].where === "in" && this.t >= this.gears[i].at) this.jump(this.gears[i]);
      if (this.t >= C.time) this.over();
    }
    for (let i = 0; i < this.gears.length; i++) {
      const o = this.gears[i];
      this.move(o, dt, i);
      o.halo.visible = o.box.visible;
      if (!o.box.visible) continue;
      o.halo.position.copyFrom(o.box.position);
      o.halo.scale.set(C.halo.k * o.box.scale.x);
    }
    for (let i = 0; i < this.plus.length; i++) {
      const p = this.plus[i], P = C.plus;
      p.t += dt;
      p.w.visible = p.t < P.s;
      p.w.alpha = clamp01((P.s - p.t) / P.fade);
      p.w.position.set(p.x, p.y - P.rise * outQuad(p.t / P.s));
    }
  }
  private jump(o: Gear): void {
    o.where = "out";
    o.t = 0;
    o.box.visible = true;
    o.box.eventMode = "static";
    haptic("tick");
  }
  private move(o: Gear, dt: number, i: number): void {
    if (o.where === "in" || o.where === "gone") return;
    const { box, pic } = o, J = C.jump, H = C.halo;
    o.t += dt;
    pic.rotation += dt * o.way * (o.where === "caught" ? C.spinFast : C.spin);
    o.halo.alpha = H.low + H.amp * Math.sin(this.t * H.w + i);
    if (o.where === "out") {
      const u = clamp01(o.t / J.s);
      box.position.set(lerp(o.fromX, o.x, outQuad(u)), lerp(o.y + o.up, o.y, outBack(u, J.over)) + (u < 1 ? 0 : C.bob.y * Math.sin(o.t * C.bob.w + i * C.bob.lag)));
      box.scale.set(lerp(J.from, 1, outBack(o.t / J.growS, J.growOver)));
    } else if (o.where === "caught") {
      const F = C.fly, u = clamp01((o.t - F.popS) / F.s);
      box.position.set(lerp(o.sx, F.x, u ** 1.5), lerp(o.sy, F.y, u * u)); // not-look: how the way bends
      box.scale.set(o.t < F.popS ? lerp(1, F.pop, o.t / F.popS) : lerp(F.pop, F.end, u * u));
      if (u < 1) return;
      o.where = "gone";
      box.visible = false;
      this.tell(o.nth);
      burst(this.h.sparks, F.x, F.y, C.arrive, C.arriveW);
    } else {
      const F = C.fall, up = clamp01(o.t / F.hopS), down = Math.max(0, o.t - F.hopS);
      box.position.set(o.sx + o.way * F.vx * o.t, o.sy - F.hop * outQuad(up) + (F.g * down * down) / 2);
      if (box.y < this.bottom + J.side) return;
      o.where = "gone";
      box.visible = false;
    }
  }
}

// What «Тапай, заводи» looks like, put together: the night over the reels, the clockwork in its fire (windDial.ts, its parts: windWorks.ts), the wind round it (windGale.ts), the words
// (windWords.ts), and what a tap, a stage and the climax throw. Everything is made once; a tap only writes where a piece starts and how old it is, and
// `step` moves it: no tween and no new sprite for a touch of the page.
import { Container, type Sprite, Texture } from "pixi.js";
import { haptic } from "../../core/telegram";
import { reelsLook } from "../../design/parts/reels";
import { gearsLook } from "../../design/parts/reelsGears";
import { windLook } from "../../design/parts/reelsWind";
import { worksLook } from "../../design/parts/reelsWorks";
import { approach, clamp01, lerp, TAU } from "../../fx/curves";
import { type Emitter, scaled } from "../../fx/particles";
import type { Desk } from "./desk";
import { Blows, throwBits, throwCoins, throwLights } from "./gears/blow";
import { Hand } from "./gears/hand";
import { middle, spr } from "./parts";
import { Dial, type Mood } from "./windDial";
import { Gale } from "./windGale";
import { WindWords } from "./windWords";

const L = windLook, W = reelsLook.wind, DESK = reelsLook.console, ARCH = reelsLook.arch.bulbs.length, STAGE = reelsLook.stage.w, MID = STAGE / 2;
const C = L.camera, B = L.blast, T = L.touch;
/** a piece that is not on: its age */
const OFF = -1;
const between = (p: readonly [number, number]): number => lerp(p[0], p[1], Math.random());

interface Flyer { head: Sprite; trail: Sprite; x0: number; y0: number; cx: number; cy: number; x1: number; y1: number; t: number; s: number; k: number; long: number; wide: number; lamp: boolean }
interface Pop { glow: Sprite; star: Sprite; t: number }

export interface FxHost {
  sparks: Emitter; coins: Emitter; over: Container; lights: Container; desk: Desk; bulbs: readonly Sprite[];
  /** the eye: `k` nearer to a place on the reels; the field gives by `y` units */
  camera: (k: number, x: number, y: number) => void; shake: (y: number, s: number) => void;
}

export class WindFx {
  readonly words: WindWords;
  /** how hard the spin is driven now, for the lines of speed on the reels (spinFx.ts) */
  heat = 0;
  /** in this frame the clockwork has gone into the stone */
  landed = false;
  private mood: Mood = "wind";
  private readonly dial = new Dial();
  private readonly gale = new Gale();
  private readonly hand = new Hand();
  private readonly blows = new Blows();
  private readonly veil = middle(Texture.WHITE);
  private readonly flash = spr("rl_glow");
  private readonly rays = [spr("rl_bw_rays"), spr("rl_bw_rays")] as const;
  private readonly flyers: Flyer[] = [];
  private readonly pops: Pop[] = [];
  private readonly runs: Sprite[];
  private readonly lampX = new Float32Array(2 * W.full);
  private readonly lampY = new Float32Array(2 * W.full);
  private x = 0;
  private y = 0;
  private gemX = 0;
  private gemY = 0;
  private top = 0;
  private tall = 0;
  private flyAt = 0;
  private popAt = 0;
  private punch = OFF;
  private runT = OFF;
  private runK = 0;
  private emberT = 0;
  private stormT = OFF;
  private hoops = 0;
  private beatT = 0;
  private flashT = OFF;
  /** the eye: how near, its speed; it is not at home */
  private eye = 0;
  private eyeV = 0;
  private away = false;
  private leaving = false;
  private clock = 0;

  constructor(private readonly h: FxHost, texts: Container) {
    this.words = new WindWords(texts);
    this.veil.tint = L.veil.color;
    this.flash.tint = L.colors.warm;
    this.veil.anchor.set(0);
    for (const s of [this.veil, this.flash]) {
      s.alpha = 0;
      s.visible = false;
    }
    this.rays[0].tint = L.rays.tint;
    this.rays[1].tint = L.rays.back;
    this.runs = L.run.x.map((x) => {
      const r = spr("rl_fm_streak", x);
      r.anchor.x = gearsLook.gear.tail.ax;
      r.rotation = -Math.PI / 2;
      return r;
    });
    const glows = new Container({ label: "windGlows" });
    glows.addChild(...this.rays, ...this.runs);
    for (let i = 0; i < T.comet.n + L.fly.n; i++) {
      const trail = spr("rl_fm_streak"), head = spr("rl_vd_burst");
      trail.anchor.x = gearsLook.gear.tail.ax;
      trail.tint = L.colors.warm;
      glows.addChild(trail, head);
      this.flyers.push({ head, trail, x0: 0, y0: 0, cx: 0, cy: 0, x1: 0, y1: 0, t: OFF, s: 1, k: 1, long: 1, wide: 1, lamp: false });
    }
    for (let i = 0; i < L.pop.n; i++) {
      const glow = spr("rl_glow"), star = spr("rl_vd_burst");
      glow.tint = L.colors.gold;
      glows.addChild(glow, star);
      this.pops.push({ glow, star, t: OFF });
    }
    for (const s of glows.children) {
      s.blendMode = "add";
      s.visible = false;
    }
    this.flash.blendMode = "add";
    // the flash is behind the parts: they are to be seen as they fly
    h.over.addChild(this.veil, this.flash, this.dial.fire, this.dial.body);
    h.lights.addChild(this.gale, glows, this.dial.lights, this.blows);
    texts.addChild(this.hand);
  }
  get fire(): Container {
    return this.dial.fire;
  }
  place(top: number, tall: number): void {
    const S = L.seat, fit = clamp01(Math.max(S.least, tall / S.tall)), desk = top + tall - DESK.over;
    this.top = top;
    this.tall = tall;
    this.x = MID;
    this.y = top + tall * S.y;
    this.gemX = DESK.gem.x * DESK.k;
    this.gemY = desk + DESK.gem.y * DESK.k;
    this.dial.place(this.x, this.y, fit, this.gemX, this.gemY);
    this.gale.place(this.x, this.y, fit, top, desk);
    this.words.place(this.x, this.y, fit);
    this.veil.position.set(0, top);
    this.veil.setSize(STAGE, tall + reelsLook.field.down);
    // a light with no edge, over the arch and the console too
    this.flash.position.set(this.x, this.y);
    this.flash.scale.set(B.flashK);
    for (const r of this.rays) r.position.set(this.x, this.y);
    const bulbs = this.h.bulbs;
    for (let i = 0; i < bulbs.length; i++) {
      const k = i < ARCH ? 1 : DESK.k;
      this.lampX[i] = bulbs[i].x * k;
      this.lampY[i] = bulbs[i].y * k + (i < ARCH ? 0 : desk);
    }
  }

  // ---- what happens ----
  /** a new spin: nothing of the last one is left */
  fresh(): void {
    this.mood = "wind";
    this.stormT = OFF;
    this.leaving = false;
  }
  /** the clockwork comes; `hint`: it says what to do, and the glove shows it */
  open(hint: boolean): void {
    if (this.leaving) return;
    this.dial.open();
    if (!hint) return;
    this.words.say("hint");
    this.hand.show();
  }
  /** a finger at (x, y) of the stage; `calm`: it winds nothing; `poke`: it is the glove of the hint */
  tap(x: number, y: number, calm: boolean, poke = false): void {
    this.blows.hit(x, y, calm ? T.calm : T.burst, calm ? T.calmHoop : T.hoop);
    throwLights(this.h.sparks, x, y, calm ? 2 : T.streaks);
    if (!this.dial.stands) return;
    this.dial.hit(x, y, poke);
    this.words.hop();
    this.eyeV += C.tap;
    this.shed();
    this.launch(x, y, this.x, this.y, false);
  }
  /** a tap that counts: the console's stone is punched */
  wound(): void {
    this.hand.hide();
    this.punch = 0;
  }
  /** a pair of lamps more: a star flies to each */
  lamps(a: number, b: number): void {
    for (const lamp of [a, b]) this.launch(this.x, this.y, this.lampX[lamp], this.lampY[lamp], true);
  }
  /** sparks off the teeth under the pawl, the way they turn */
  private shed(): void {
    const S = L.shed, k = this.dial.size;
    for (let i = 0, n = scaled(S.n * (1 + this.heat)); i < n; i++) {
      const a = between(S.at), v = between(S.v), out = 0.35; // not-look: a little outwards
      this.h.sparks.add({ art: S.arts[0], x: this.x + Math.cos(a) * S.r * k, y: this.y + Math.sin(a) * S.r * k, vx: (Math.cos(a) * out - Math.sin(a)) * v, vy: (Math.sin(a) * out + Math.cos(a)) * v, g: S.g, drag: S.drag, size: between(S.size), life: between(S.life), fade: S.fade, align: true });
    }
  }
  /** a comet from the finger into the stone, or a star to a lamp */
  private launch(x0: number, y0: number, x1: number, y1: number, lamp: boolean): void {
    const f = this.flyers[this.flyAt++ % this.flyers.length], K = lamp ? L.fly : T.comet, side = x1 < x0 ? -1 : 1;
    f.t = 0;
    f.lamp = lamp;
    f.s = K.s;
    f.k = K.k;
    f.long = K.trail;
    f.wide = K.wide;
    f.x0 = x0;
    f.y0 = y0;
    f.x1 = x1;
    f.y1 = y1;
    f.cx = (x0 + x1) / 2 + (lamp ? side * L.fly.arc : 0);
    f.cy = (y0 + y1) / 2;
    f.head.visible = f.trail.visible = true;
  }
  private land(f: Flyer): void {
    if (!f.lamp) return this.blows.hit(f.x1, f.y1, T.land, 0);
    const p = this.pops[this.popAt++ % this.pops.length];
    p.t = 0;
    p.glow.position.set(f.x1, f.y1);
    p.star.position.set(f.x1, f.y1);
    p.glow.visible = p.star.visible = true;
  }
  /** light runs up the bars; `k`: 0 a tap, 1 a stage, 2 the storm; a lesser run does not cut a greater one short */
  private race(k: number): void {
    if (this.runT >= 0 && k < this.runK) return;
    this.runT = 0;
    this.runK = k;
  }
  /** the 4th or the 8th pair of lamps */
  stage(i: number): void {
    const S = L.stage;
    this.dial.stage();
    this.words.say(i ? "go" : "more");
    this.race(1);
    this.eyeV += C.stage;
    this.blows.hit(this.x, this.y, S.burst, S.hoop);
    throwLights(this.h.sparks, this.x, this.y, S.streaks);
  }
  /** wound to the top: it draws breath */
  breath(): void {
    this.mood = "breath";
    this.words.hush();
    this.hand.hide();
    this.dial.open();
  }
  /** and bursts: the storm begins */
  strike(): void {
    const { x, y, h } = this;
    this.mood = "storm";
    this.stormT = this.beatT = this.flashT = 0;
    this.hoops = 0;
    this.dial.burst();
    this.gale.turn();
    this.race(2);
    this.eyeV += C.blow;
    throwLights(h.sparks, x, y, B.streaks);
    throwCoins(h.coins, x, y, B.coins, 1.3); // not-look: they fly farther than out of a gear
    throwBits(h.coins, x, y, B.bits, 1.3); // not-look: as above
    this.blows.hit(this.gemX, this.gemY, L.dive.burst, L.dive.hoop);
  }
  /** the reels are to brake: the night goes, the clockwork dives into the stone */
  close(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.words.hush();
    this.hand.hide();
    this.dial.close();
  }

  // ---- every frame ----
  /** `level`: how far it is wound, 0..1; `drive`: how hot the spin is, 0 when the reels do not run */
  step(dt: number, level: number, drive: number): void {
    const storm = this.mood === "storm" && !this.leaving, stands = this.dial.stands, dove = this.dial.on;
    this.clock += dt;
    this.heat = approach(this.heat, storm ? L.heat.storm : drive, L.heat.rate, dt);
    if (this.heat < 0.004) this.heat = 0; // not-look: as good as out
    if (this.dial.step(dt, this.mood, Math.min(1, level), level)) this.struck();
    this.landed = dove && !this.dial.on;
    if (this.landed) this.home();
    this.strikes();
    this.gale.step(dt, this.leaving || !this.dial.on || this.mood === "breath" ? 0 : this.heat, storm);
    if (stands && !this.leaving) this.embers(dt);
    if (storm) this.storm(dt);
    this.night(dt);
    this.ray(dt, storm);
    this.look(dt, storm);
    this.point(dt);
    this.words.step(dt);
    this.blows.step(dt);
    this.fly(dt);
    this.pop(dt);
    this.raced(dt);
    if (this.punch >= 0) this.punched(dt);
  }
  /** the clockwork has struck its place */
  private struck(): void {
    if (this.leaving) return;
    this.blows.hit(this.x, this.y, L.stage.burst, L.stage.hoop);
    this.shed();
    this.h.shake(W.tap.y, W.tap.s);
  }
  /** parts of the clockwork have struck their places: a flash and sparks there; the last of them closes it all with a hoop */
  private strikes(): void {
    const { works, size, body } = this.dial, D = worksLook.land;
    for (let i = 0; i < works.hits; i++) {
      const k = works.hitK[i], last = k === 1, x = body.x + works.hitX[i] * size, y = body.y + works.hitY[i] * size;
      if (k) this.blows.hit(x, y, last ? D.last : k, last ? D.hoop : 0);
      throwLights(this.h.sparks, x, y, last ? L.stage.streaks : D.sparks);
      if (last) this.clicked();
      else if (k) this.eyeV += C.tap;
    }
  }
  /** the key is in: it is whole, and says so */
  private clicked(): void {
    this.eyeV += worksLook.land.jolt;
    this.h.shake(B.jolt * 2, 0);
    // first the key is seen to turn
    this.words.say("peak", L.words.peak.wait);
    this.race(2);
    this.beatT = 0;
    haptic("big");
  }
  /** it is in the stone */
  private home(): void {
    this.blows.hit(this.gemX, this.gemY, L.dive.burst, L.dive.hoop);
    throwLights(this.h.sparks, this.gemX, this.gemY, L.dive.streaks);
    this.punch = 0;
  }
  private embers(dt: number): void {
    const E = L.ember, hot = Math.min(1, this.heat);
    this.emberT += dt;
    if (this.emberT < lerp(E.every[0], E.every[1], hot)) return;
    this.emberT = 0;
    const a = Math.random() * TAU, r = between(E.r) * this.dial.size, v = lerp(E.v[0], E.v[1], hot) * (0.5 + Math.random()); // not-look: not one like another
    this.h.sparks.add({ art: "rl_glow", x: this.x + Math.cos(a) * r, y: this.y + Math.sin(a) * r, vx: Math.cos(a) * v, vy: Math.sin(a) * v - E.up, g: 0, drag: E.drag, size: between(E.size), life: E.life, fade: E.fade, sway: E.sway, tint: L.colors.gold }); // frame-ok: an ember is born
  }
  /** blow after blow while the reels are driven */
  private storm(dt: number): void {
    const { x, y, h } = this, A = B.beat;
    this.stormT += dt;
    this.beatT += dt;
    if (this.hoops < B.hoops.length && this.stormT >= this.hoops * B.gap) this.blows.hit(x, y, this.hoops ? 0 : B.burst, B.hoops[this.hoops++]);
    // while the parts are out and come home, they lead; the blows go on once it runs again
    if (!this.dial.works.whole || this.beatT < B.again) return;
    this.beatT = 0;
    this.race(1);
    this.dial.pulse();
    this.blows.hit(x, y, A.burst, A.hoop);
    throwLights(h.sparks, x, y, A.streaks);
    throwCoins(h.coins, x, y, A.coins, 1.2); // not-look: as at the blow
    this.eyeV += C.stage;
    h.shake(B.jolt, 0);
  }
  private night(dt: number): void {
    const V = L.veil, { veil, flash } = this, on = this.dial.on && !this.leaving, to = !on ? 0 : this.mood === "breath" ? V.breath : this.mood === "storm" ? V.storm : lerp(V.a[0], V.a[1], Math.min(1, this.heat));
    if (on || veil.visible) {
      veil.alpha = on ? approach(veil.alpha, to, V.rate, dt) : Math.max(0, veil.alpha - dt / V.outS);
      veil.visible = veil.alpha > 0;
    }
    if (this.flashT < 0) return;
    this.flashT += dt;
    const u = this.flashT / B.flashS;
    flash.alpha = B.flash * clamp01(1 - u) ** 2;
    flash.visible = u < 1;
    if (u >= 1) this.flashT = OFF;
  }
  private ray(dt: number, storm: boolean): void {
    const R = L.rays, all = this.rays, a = approach(all[0].alpha, storm ? R.a : 0, 1 / R.inS, dt), k = this.dial.size;
    for (let i = 0; i < 2; i++) {
      const r = all[i];
      r.visible = storm || a > 0.01; // not-look: as good as out
      r.alpha = r.visible ? a : 0;
      if (!r.visible) continue;
      r.scale.set(k * R.k * (i ? 0.8 : 1) * (0.5 + a / 2)); // not-look: the second fan is smaller; they open as they light up
      r.rotation += dt * R.turn * (i ? -1.4 : 1); // not-look: one against the other
    }
  }
  /** the eye on its spring; at home it is let go, so that what comes after may lead it */
  private look(dt: number, storm: boolean): void {
    const on = this.dial.on && !this.leaving;
    if (!on && !this.away) return;
    this.away = true;
    if (on) {
      const h = Math.min(dt, 0.033), to = this.mood === "breath" ? C.breath : storm ? C.storm : C.k * Math.min(1, this.heat); // not-look: a long frame does not throw the spring
      this.eyeV += ((to - this.eye) * C.stiff - this.eyeV * C.damp) * h;
      this.eye += this.eyeV * h;
    } else {
      this.eyeV = 0;
      this.eye = Math.max(0, this.eye - (dt * C.breath) / C.outS);
      this.away = this.eye > 0;
    }
    // never farther than home: the edge of the paper would be seen
    this.h.camera(Math.max(0, this.eye + (storm ? C.tremble * Math.sin(this.clock * C.hz) : 0)), this.x, this.y);
  }
  /** the glove pokes at the gear: it is thrown as it will be under the player's finger */
  private point(dt: number): void {
    const G = L.glove, x = this.x + G.x * this.dial.size, y = this.y + G.y * this.dial.size;
    if (this.hand.step(dt, x, y) && this.dial.stands) this.tap(x, y, true, true);
  }
  private fly(dt: number): void {
    for (let i = 0; i < this.flyers.length; i++) {
      const f = this.flyers[i];
      if (f.t < 0) continue;
      f.t += dt;
      const u = f.t / f.s;
      if (u >= 1) {
        f.t = OFF;
        f.head.visible = f.trail.visible = false;
        this.land(f);
        continue;
      }
      const q = u * u * (2 - u), a = (1 - q) * (1 - q), b = 2 * (1 - q) * q, c = q * q; // not-look: a curve that gathers speed
      const x = a * f.x0 + b * f.cx + c * f.x1, y = a * f.y0 + b * f.cy + c * f.y1;
      f.head.position.set(x, y);
      f.head.rotation = u * 4;
      f.head.scale.set(f.k);
      f.trail.position.set(x, y);
      f.trail.rotation = Math.atan2((1 - q) * (f.cy - f.y0) + q * (f.y1 - f.cy), (1 - q) * (f.cx - f.x0) + q * (f.x1 - f.cx));
      f.trail.scale.set(f.long * Math.min(1, u * 3), f.wide); // not-look: it grows out of the finger
    }
  }
  private pop(dt: number): void {
    const P = L.pop;
    for (let i = 0; i < this.pops.length; i++) {
      const p = this.pops[i];
      if (p.t < 0) continue;
      p.t += dt;
      const u = p.t / P.s;
      if (u >= 1) {
        p.t = OFF;
        p.glow.visible = p.star.visible = false;
        continue;
      }
      p.glow.scale.set(P.glow * lerp(0.5, 1, u));
      p.star.scale.set(P.star * (1 - u));
      p.star.rotation = u * 3;
      p.glow.alpha = p.star.alpha = 1 - u * u;
    }
  }
  private raced(dt: number): void {
    const R = L.run, { runs, runK } = this;
    if (this.runT < 0) return;
    this.runT += dt;
    let on = false;
    for (let i = 0; i < runs.length; i++) {
      // from the middle outwards
      const s = runs[i], u = (this.runT - Math.abs(i - 2) * R.lag) / R.s;
      s.visible = u > 0 && u < 1;
      on ||= u < 1;
      if (!s.visible) continue;
      s.y = this.top + this.tall * (1 - u * u * (2 - u));
      s.scale.set(R.long * R.grow[runK] * Math.min(1, u * 3), R.wide * R.grow[runK]);
      s.alpha = R.a[runK] * Math.min(1, (1 - u) * 3);
    }
    if (!on) this.runT = OFF;
  }
  private punched(dt: number): void {
    const P = W.tap, { gem, arrow } = this.h.desk;
    this.punch += dt;
    const u = clamp01(this.punch / P.punchS), k = 1 + P.punch * Math.sin(u * TAU) * (1 - u) * (u < 0.5 ? 1 : 0.2); // not-look: it swells, then gives a little
    gem.scale.set(k);
    arrow.scale.set(DESK.arrow.k * k);
    if (u >= 1) this.punch = OFF;
  }
}

// What «Тапай, заводи» looks like, put together: a thin dusk over the reels and a dark pool under the watch, the rush of the background behind it (windRush.ts), the antique watch
// (windWatch.ts), the climax (windFinale.ts), the words (windWords.ts), and what a tap and a stage throw. Everything is made once; a tap only writes where a piece starts and how old it is, and
// `step` moves it: no tween and no new sprite for a touch of the page.
import { Container, type Sprite, Texture } from "pixi.js";
import type { Step } from "../../core/ahead";
import { accent } from "./sound";
import { haptic } from "../../core/telegram";
import { reelsLook } from "../../design/parts/reels";
import { finaleLook } from "../../design/parts/reelsFinale";
import { rushLook } from "../../design/parts/reelsRush";
import { gearsLook } from "../../design/parts/reelsGears";
import { windLook } from "../../design/parts/reelsWind";
import { watchLook } from "../../design/parts/reelsWatch";
import { approach, clamp01, lerp, outCubic, smooth, TAU } from "../../fx/curves";
import { Flickers } from "../../fx/flicker";
import { type Emitter, fly } from "../../fx/particles";
import type { Desk } from "./desk";
import { Blows } from "./gears/blow";
import { Hand } from "./gears/hand";
import { blink, middle, spr } from "./parts";
import { Finale } from "./windFinale";
import { Rush } from "./windRush";
import { Salvo } from "./windSalvo";
import { type Mood, Watch } from "./windWatch";
import { WindWords } from "./windWords";
import { Works } from "./windWorks";

const L = windLook, W = reelsLook.wind, DESK = reelsLook.console, ARCH = reelsLook.arch.bulbs.length, STAGE = reelsLook.stage.w, MID = STAGE / 2;
const C = L.camera, B = L.blast, T = L.touch;
/** a piece that is not on: its age */
const OFF = -1;
const between = (p: readonly [number, number]): number => lerp(p[0], p[1], Math.random());

interface Flyer { head: Sprite; trail: Sprite; x0: number; y0: number; cx: number; cy: number; x1: number; y1: number; t: number; s: number; k: number; long: number; wide: number }
interface Pop { glow: Sprite; star: Sprite; t: number }

/** what is made before it, each in a frame of its own */
export interface Clockwork { watch: Watch; rush: Rush; works: Works }
export interface FxHost extends Clockwork {
  sparks: Emitter; coins: Emitter; over: Container; lights: Container; desk: Desk; bulbs: readonly Sprite[];
  /** the eye: `k` nearer to a place on the reels; the field gives by `y` units */
  camera: (k: number, x: number, y: number) => void; shake: (y: number, s: number) => void; quake: (a: number) => void;
}

export class WindFx {
  readonly words: WindWords;
  /** what swallows the page: over all of it */
  get mouth(): Container {
    return this.finale.hole.root;
  }
  /** what its mouth paints, made ahead a step at a time */
  steps(): Step[] {
    return this.finale.hole.steps();
  }
  /** how hard the spin is driven now, for the lines of speed on the reels (spinFx.ts) */
  heat = 0;
  /** how fast all that is behind the watch runs, 0..1: the pace of its hands; how much of the time still runs (0: it stands as the clock strikes) */
  pace: number = rushLook.pace.plain;
  flow = 1;
  /** in this frame the clockwork has gone into the stone */
  landed = false;
  /** how far the running reels have stepped back behind it, 0..1 */
  private calm = 0;
  /** what a tap or a stage gives them back of their light, how quickly it is gone */
  private lift = 0;
  private lifts = 1;
  private mood: Mood = "wind";
  private readonly watch: Watch;
  private readonly rush: Rush;
  private readonly works: Works;
  private readonly salvo: Salvo;
  private readonly finale: Finale;
  private readonly hand = new Hand();
  private readonly blows = new Blows();
  private readonly veil = middle(Texture.WHITE);
  /** the dark behind the clockwork: what lets its light be seen on the pale paper */
  private readonly pool = spr("rl_glow");
  private readonly flash = spr("rl_glow");
  /** the light behind the clockwork */
  readonly under = new Container({ label: "windUnder" });
  private readonly rays = [blink("rl_bw_rays"), blink("rl_bw_rays")] as const;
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
  /** the clockwork has struck the stone: how long ago */
  private dent = OFF;
  private runT = OFF;
  private runK = 0;
  private emberT = 0;
  /** it was wound to the top: its dive is a great one */
  private full = false;
  private flashT = OFF;
  /** s since it burst */
  private stormT = 0;
  /** the eye: how near, its speed; it is not at home */
  private eye = 0;
  private eyeV = 0;
  private away = false;
  private leaving = false;
  /** it is to say what to do as soon as it stands */
  private asks = false;
  /** how many times the glove has shown it */
  private pokes = 0;
  private clock = 0;
  /** how far it is wound, 0..1; how many of its lamps a light has been sent to */
  private level = 0;
  private sent = 0;
  /** where the last tap fell */
  private fingerX = 0;
  private fingerY = 0;

  constructor(private readonly h: FxHost, texts: Container) {
    ({ watch: this.watch, rush: this.rush, works: this.works } = h);
    const Z = L.words.peak;
    this.words = new WindWords(texts, {
      letter: (x, y) => {
        accent("tick");
        haptic("tick");
        fly(h.sparks, L.streak, x, y, Z.letter.streaks);
      },
      slam: (x, y) => {
        const S = Z.slam;
        accent("land");
        haptic("big");
        this.blows.hit(x, y, S.burst, S.hoop, S.quick, S.soft);
        fly(h.sparks, L.streak, x, y, S.streaks);
        this.shine(L.calm.stage);
        h.quake(S.quake);
        h.shake(S.y, S.s);
      },
      stone: (last) => {
        if (last) return this.splash();
        accent("lock");
        haptic("tick");
        this.punch = 0;
        fly(h.sparks, L.streak, this.gemX, this.gemY, Z.stone.streaks);
      },
      board: (x, y, k) => {
        const S = L.sign.land;
        accent("tick");
        haptic("tick");
        fly(h.sparks, L.streak, x, y, Math.round(S.streaks * k));
        h.shake(S.y * k, S.s);
      },
    });
    this.salvo = new Salvo(h.coins, h.sparks, this.watch);
    this.finale = new Finale({ watch: this.watch, works: this.works, words: this.words, sparks: h.sparks, coins: h.coins, shake: h.shake, quake: h.quake, glare: [this.under, this.rush, this.pool], burst: () => this.broke() });
    this.veil.tint = L.veil.color;
    this.pool.tint = L.pool.color;
    this.flash.tint = L.colors.warm;
    this.veil.anchor.set(0);
    for (const s of [this.veil, this.pool, this.flash]) {
      s.alpha = 0;
      s.visible = false;
    }
    this.rays[0].tint = L.rays.tint;
    this.rays[1].tint = L.rays.back;
    this.runs = L.run.x.map((x) => {
      const r = blink("rl_fm_streak", x);
      r.anchor.x = gearsLook.gear.tail.ax;
      r.rotation = -Math.PI / 2;
      return r;
    });
    const { under } = this, beams = new Flickers({ label: "windBeams" }), glows = new Flickers({ label: "windGlows" });
    beams.addChild(...this.rays, ...this.runs);
    for (let i = 0; i < L.fly.n; i++) {
      const trail = blink("rl_fm_streak"), head = blink("rl_vd_burst");
      trail.anchor.x = gearsLook.gear.tail.ax;
      trail.tint = L.colors.warm;
      glows.addChild(trail, head);
      this.flyers.push({ head, trail, x0: 0, y0: 0, cx: 0, cy: 0, x1: 0, y1: 0, t: OFF, s: 1, k: 1, long: 1, wide: 1 });
    }
    for (let i = 0; i < L.pop.n; i++) {
      const glow = blink("rl_glow"), star = blink("rl_vd_burst");
      glow.tint = L.colors.gold;
      glows.addChild(glow, star);
      this.pops.push({ glow, star, t: OFF });
    }
    for (const s of [...beams.children, ...glows.children]) {
      s.blendMode = "add";
      s.visible = false;
    }
    this.flash.blendMode = "add";
    under.addChild(beams, this.finale.trails);
    // whatever is light and is not the clockwork's own lies behind it: its parts are to be seen as they fly
    h.over.addChild(this.veil, this.pool, this.flash, under, this.rush, this.works, this.watch.body, this.finale.body);
    h.lights.addChild(glows, this.watch.lights, this.finale.lights, this.blows);
    texts.addChild(this.hand);
    // no violet in the light of the old clock
    this.blows.tone(L.colors.warm);
  }
  place(top: number, tall: number): void {
    const S = L.seat, fit = Math.min(S.most, Math.max(S.least, tall / S.tall)), rest = tall - S.foot * fit, desk = top + tall - DESK.over;
    this.top = top;
    this.tall = tall;
    this.x = MID;
    this.y = top + S.y * fit;
    this.gemX = DESK.gem.x * DESK.k;
    this.gemY = desk + DESK.gem.y * DESK.k;
    this.watch.place(this.x, this.y, fit, this.gemX, this.gemY);
    this.finale.place(this.x, this.y, fit, top, desk);
    this.rush.place(top, desk);
    this.words.place(this.x, this.y, top + tall - rest / 2, clamp01(rest / S.words), clamp01(rest / L.sign.tall));
    this.veil.position.set(0, top);
    this.veil.setSize(STAGE, tall + reelsLook.field.down);
    this.pool.position.set(this.x, this.y + L.pool.y * fit);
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
    this.leaving = this.full = this.asks = false;
    this.calm = this.lift = this.level = this.sent = 0;
    this.finale.fresh();
    this.rush.fresh();
    this.works.fresh();
    this.salvo.fresh();
    this.pace = rushLook.pace.plain;
    this.flow = 1;
  }
  /** how much of their light the running reels have lost behind it, 0..1 */
  get dim(): number {
    return this.calm * (1 - this.lift);
  }
  /** the watch stands there and holds the time back */
  get holds(): boolean {
    return this.watch.on && !this.leaving;
  }
  /** the clockwork comes; `hint`: it says what to do, and the glove shows it */
  open(hint: boolean): void {
    if (this.leaving || this.full) return;
    if (!this.watch.on) {
      const S = L.rise;
      this.blows.hit(this.gemX, this.gemY, S.burst, 0, S.quick, S.soft);
      this.punch = 0;
    }
    this.watch.open();
    this.asks = hint;
  }
  /** what to do is said and shown once the clockwork stands: they never cross its way up */
  private ask(): void {
    this.asks = false;
    this.pokes = 0;
    this.words.say("hint", L.words.late);
    this.hand.turn(false, L.glove.k);
    this.hand.show();
  }
  /** a touch that counts for nothing is seen all the same */
  touch(x: number, y: number): void {
    this.blows.hit(x, y, T.calm, T.calmHoop, T.quick, T.soft);
  }
  /** a finger at (x, y) of the stage; `calm`: it winds nothing; `poke`: it is the glove of the hint, which time */
  tap(x: number, y: number, calm: boolean, poke = -1): void {
    this.fingerX = x;
    this.fingerY = y;
    const h = this.level;
    this.blows.hit(x, y, calm ? T.calm : lerp(T.burst[0], T.burst[1], h), calm ? T.calmHoop : lerp(T.hoop[0], T.hoop[1], h), T.quick, T.soft);
    if (this.finale.on) {
      this.words.poke(x, y);
      return this.finale.tap(x, y);
    }
    if (!this.watch.stands) {
      if (!calm) this.watch.wait();
      return;
    }
    // it holds its breath: nothing moves it
    if (this.mood === "breath") return;
    this.watch.hit(h);
    this.words.hop(poke < 0 ? lerp(L.words.hop[0], L.words.hop[1], h) : L.words.poke, h, x);
  }
  /** a tap that counts: the console's stone is punched; a light runs from the finger to each lamp of the dial it has earned (`level`: how far it is wound now) */
  wound(level: number): void {
    const { watch } = this, { size, body } = watch, all = watchLook.numerals, to = Math.floor(level * all + 0.05); // not-look: the rounding of a share
    this.level = level;
    if (watch.stands) for (let i = this.sent; i < to; i++) {
      const l = watch.numeral(i);
      this.launch(this.fingerX, this.fingerY, body.x + l.x * size, body.y + l.y * size, L.fly.tap);
    }
    this.sent = to;
    this.asks = false;
    this.hand.hide();
    this.punch = 0;
    this.shine(L.calm.tap);
    // the last one is as great as a change of gear
    const now = Math.round(level * W.full), stage = now === W.full || (W.stages as readonly number[]).includes(now);
    this.rush.push(this.pace, stage);
    this.works.push(stage, level);
    this.eyeV += stage ? C.stage : C.tap * lerp(0.6, 1.4, level); // not-look: the harder the more it is wound
    this.salvo.fire(level, stage);
  }
  /** the reels behind it light up: [how much, s] */
  private shine(p: readonly [number, number]): void {
    if (this.lift > p[0]) return;
    this.lift = p[0];
    this.lifts = p[0] / p[1];
  }
  /** its words and its glove are gone in a moment; the clockwork stays */
  quiet(): void {
    this.asks = false;
    this.words.hush();
    this.hand.hide();
  }
  /** a stage: a star flies to each of the two lamps it has lit */
  lamps(a: number, b: number): void {
    for (const lamp of [a, b]) this.launch(this.x, this.y, this.lampX[lamp], this.lampY[lamp]);
  }
  private launch(x0: number, y0: number, x1: number, y1: number, s: number = L.fly.s): void {
    const f = this.flyers[this.flyAt++ % this.flyers.length], V = L.fly;
    f.t = 0;
    f.s = s;
    f.k = V.k;
    f.long = V.trail;
    f.wide = V.wide;
    f.x0 = x0;
    f.y0 = y0;
    f.x1 = x1;
    f.y1 = y1;
    f.cx = (x0 + x1) / 2 + ((x1 < x0 ? -V.arc : V.arc) * s) / V.s;
    f.cy = (y0 + y1) / 2;
    f.head.visible = f.trail.visible = true;
  }
  private land(f: Flyer): void {
    const p = this.pops[this.popAt++ % this.pops.length];
    p.t = 0;
    p.glow.position.set(f.x1, f.y1);
    p.star.position.set(f.x1, f.y1);
    p.glow.visible = p.star.visible = true;
  }
  /** light runs up the bars, behind the clockwork; `k`: 0 a stage, 1 the storm, 2 the clockwork is in the stone; a lesser run does not cut a greater one short */
  private race(k: number): void {
    if (this.runT >= 0 && k < this.runK) return;
    this.runT = 0;
    this.runK = k;
  }
  /** the 3rd or the 8th pair of lamps */
  stage(i: number): void {
    const S = L.stage;
    this.shine(L.calm.stage);
    this.words.say(i ? "go" : "more");
    this.race(0);
    this.blows.hit(this.x, this.y, S.burst, S.hoop, S.quick, S.soft);
    fly(this.h.sparks, L.streak, this.x, this.y, S.streaks);
  }
  /** wound to the top by the last tap: it jams with a jolt and draws breath */
  breath(): void {
    const E = T.last;
    this.mood = "breath";
    // nothing burns on over the stillness but the light under the finger, and that not for long
    this.blows.clear();
    this.blows.hit(this.fingerX, this.fingerY, E.burst, E.hoop, E.quick, T.soft);
    this.h.shake(E.y, E.s);
    this.eyeV += E.eye;
    this.words.hush();
    this.hand.hide();
    this.watch.open();
    this.finale.strike();
  }
  /** time is let go: the watch opens its dial and draws the screen in */
  strike(): void {
    this.mood = "storm";
    this.stormT = 0;
    this.full = true;
    this.finale.start();
    this.rush.push(1, true);
  }
  /** and it bursts */
  private broke(): void {
    this.flashT = 0;
    this.race(1);
    this.eyeV += C.blow;
    fly(this.h.sparks, L.streak, this.x, this.y, B.streaks);
    fly(this.h.coins, finaleLook.chips, this.x, this.y, finaleLook.chips.n);
    accent("gear");
    haptic("big");
  }
  /** the reel `i` strikes in `s` s: its share of what flies falls in by then */
  due(i: number, s: number): void {
    this.finale.due(i, s);
  }
  /** s from `sink` till the last letter of the climax is in the stone */
  get sinks(): number {
    return this.words.sinks;
  }
  /** the words of the climax have been read: they go into the stone, and that lets the reels go */
  sink(): void {
    this.words.sink(this.gemX, this.gemY);
  }
  /** the reels are to brake: the night goes, the clockwork dives into the stone */
  close(): void {
    if (this.leaving) return;
    this.leaving = true;
    // they are on their way already, but for a result that came late
    if (this.full) this.sink();
    else this.words.hush();
    this.hand.hide();
    this.watch.close();
    this.finale.fall();
  }

  // ---- every frame ----
  /** `level`: how far it is wound, 0..1; `drive`: how hot the spin is, 0 when the reels do not run */
  step(dt: number, level: number, drive: number): void {
    const storm = this.mood === "storm" && !this.leaving, stands = this.watch.stands, dove = this.watch.on;
    this.clock += dt;
    this.level = Math.min(1, level);
    // it runs down: the lamps that went out are earned again
    if (!storm && level * watchLook.numerals < this.sent - 1) this.sent = Math.floor(level * watchLook.numerals);
    this.heat = approach(this.heat, storm ? L.heat.storm : drive, L.heat.rate, dt);
    if (this.heat < 0.004) this.heat = 0; // not-look: as good as out
    if (this.watch.step(dt, this.mood, Math.min(1, level))) this.struck();
    // what calls for more taps starts up with it
    if (this.watch.slips) this.words.hop(L.words.slip, 0, this.x);
    this.landed = dove && !this.watch.on && this.leaving;
    if (this.finale.step(dt, this.level, this.flow)) this.landed = true;
    if (this.landed) this.home();
    this.stormT += dt;
    this.run(dt, drive, storm);
    this.lift = Math.max(0, this.lift - dt * this.lifts);
    const Q = L.calm, back = storm ? Q.storm : this.watch.on && (stands || this.leaving) ? 1 : 0;
    this.calm = back >= this.calm ? Math.min(back, this.calm + dt / Q.inS) : Math.max(back, this.calm - dt / Q.outS);
    if (stands && !this.leaving) this.embers(dt);
    this.night(dt);
    this.ray(dt, storm);
    this.look(dt, storm);
    this.point(dt);
    this.words.step(dt);
    this.blows.step(dt);
    this.fly(dt);
    this.pop(dt);
    this.raced(dt);
    if (this.dent >= 0) this.dented(dt);
    else if (this.punch >= 0) this.punched(dt);
  }
  /** the background runs at the pace of the hands: at once up with them, softly down */
  private run(dt: number, drive: number, storm: boolean): void {
    const P = rushLook.pace, still = this.mood === "breath" && !this.leaving, to = storm || (this.full && drive > 0) ? P.storm : this.holds ? this.watch.pace : drive > L.heat.rest ? P.wound : P.plain;
    this.flow = approach(this.flow, still ? 0 : 1, still ? P.stop : P.go, dt);
    if (!still) this.pace = to > this.pace ? to : approach(this.pace, to, P.fall, dt);
    this.works.step(dt, this.watch.on && !this.leaving, this.level, this.pace, this.flow, still, this.watch.body, this.watch.size);
    this.rush.step(dt, this.pace, this.flow, storm || still || (drive > 0 && (this.holds || to > P.plain)));
  }
  /** the clockwork has struck its place */
  private struck(): void {
    if (this.leaving) return;
    if (this.asks) this.ask();
    const S = watchLook.land;
    this.works.show();
    this.blows.hit(this.x, this.y, S.burst, S.hoop, S.quick, S.soft);
    this.h.shake(W.tap.y[0], W.tap.s);
  }
  /** it is in the stone, with a small splash; wound to the top: what flew falls into the reels, the light runs up them */
  private home(): void {
    accent(this.full ? "boom" : "catch");
    haptic(this.full ? "big" : "tapHard");
    // what the climax has scattered goes into the reels, not into the stone
    if (this.full) return this.race(2);
    this.splash();
  }
  private splash(): void {
    const S = L.dive.weak;
    this.blows.hit(this.gemX, this.gemY, S.burst, S.hoop, S.quick, S.soft);
    fly(this.h.sparks, L.streak, this.gemX, this.gemY, S.streaks);
    this.punch = OFF;
    this.dent = 0;
  }
  private embers(dt: number): void {
    const E = L.ember, hot = Math.min(1, this.heat);
    this.emberT += dt;
    if (this.emberT < lerp(E.every[0], E.every[1], hot)) return;
    this.emberT = 0;
    const a = Math.random() * TAU, r = between(E.r) * this.watch.size, v = lerp(E.v[0], E.v[1], hot) * (0.5 + Math.random()); // not-look: not one like another
    this.h.sparks.add({ art: "rl_glow", x: this.x + Math.cos(a) * r, y: this.y + Math.sin(a) * r, vx: Math.cos(a) * v, vy: Math.sin(a) * v - E.up, g: 0, drag: E.drag, size: between(E.size), life: E.life, fade: E.fade, sway: E.sway, tint: L.colors.gold }); // frame-ok: an ember is born
  }
  /** how dark it is behind the clockwork */
  private gloom = 0;
  private night(dt: number): void {
    const V = L.veil, O = L.pool, { veil, pool, flash } = this, on = (this.watch.on || this.finale.on) && !this.leaving, to = !on ? 0 : this.mood === "breath" ? V.breath : this.mood === "storm" ? V.storm : lerp(V.a[0], V.a[1], Math.min(1, this.heat));
    if (on || this.gloom > 0) {
      this.gloom = on ? approach(this.gloom, to, V.rate, dt) : Math.max(0, this.gloom - dt / V.outS);
      pool.visible = this.gloom > 0 && this.watch.on;
      // all over the reels it is seen from the first taps on: a phone would pay for a whole screen of next to nothing all the time they run
      veil.alpha = Math.min(this.gloom, (V.a[1] * Math.max(0, this.gloom - V.a[0])) / (V.a[1] - V.a[0]));
      veil.visible = veil.alpha > V.few;
      // the pool goes with the night, and is as wide as the clockwork stands apart
      pool.alpha = Math.min(1, this.gloom * O.a);
      pool.scale.set(this.watch.size * O.k);
    }
    if (this.flashT < 0) return;
    this.flashT += dt;
    const u = this.flashT / B.flashS;
    flash.alpha = B.flash * clamp01(1 - u) ** 2;
    flash.visible = u < 1;
    if (u >= 1) this.flashT = OFF;
  }
  private ray(dt: number, storm: boolean): void {
    const R = L.rays, all = this.rays, a = approach(all[0].alpha, storm ? R.peak : 0, 1 / R.inS, dt), k = this.watch.size;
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
    const on = (this.watch.on || this.finale.on) && !this.leaving;
    if (!on && !this.away) return;
    this.away = true;
    if (on) {
      const h = Math.min(dt, 0.033), to = this.mood === "breath" ? C.breath : storm ? C.storm : C.k * this.level; // not-look: a long frame does not throw the spring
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
    const G = L.glove, x = this.x + G.x * this.watch.size, y = this.y + G.y * this.watch.size;
    if (!this.hand.step(dt, x, y) || !this.watch.stands) return;
    this.tap(x, y, true, this.pokes++);
    this.blows.hit(this.x, this.y, 0, G.hoop, T.quick, T.soft);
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
  /** the clockwork falls into the stone: it is driven into its bed, thrown out and falls back */
  private dented(dt: number): void {
    const P = L.dive.press, { gem, arrow } = this.h.desk, t = (this.dent += dt), rise = t - P.inS, back = rise - P.outS;
    const k = rise < 0 ? lerp(1, P.down, outCubic(t / P.inS)) : back < 0 ? lerp(P.down, P.up, outCubic(rise / P.outS)) : lerp(P.up, 1, smooth(0, P.backS, back));
    gem.scale.set(k);
    arrow.scale.set(DESK.arrow.k * k);
    if (back >= P.backS) this.dent = OFF;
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

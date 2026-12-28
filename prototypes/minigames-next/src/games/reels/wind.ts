// «Завод»: the player's taps on the turning reels. It leads the spin: how fast the reels run, when they brake, which of the 24 lamps are
// alight, the gear's clicks. The prize is known before the reels start; nothing here reads or changes it.
import { Container, type Sprite } from "pixi.js";
import type { Step } from "../../core/ahead";
import { sfx } from "../../core/sound";
import { reelMix } from "../../design/parts/reelsSound";
import { accent, ReelSound } from "./sound";
import { haptic } from "../../core/telegram";
import { ONE, reelsLook } from "../../design/parts/reels";
import { finaleLook } from "../../design/parts/reelsFinale";
import { quakeLook } from "../../design/parts/reelsQuake";
import { rushLook } from "../../design/parts/reelsRush";
import { spinLook } from "../../design/parts/reelsSpin";
import { windLook } from "../../design/parts/reelsWind";
import { ease } from "../../design/tokens";
import { approach, lerp } from "../../fx/curves";
import type { Emitter } from "../../fx/particles";
import type { Acts } from "./acts";
import type { Desk } from "./desk";
import { Drumming } from "./drumming";
import { ladder } from "./pace";
import { spr } from "./parts";
import type { Reel } from "./reel";
import { Stops } from "./stops";
import { type Clockwork, WindFx } from "./windFx";

const CREEP = spinLook.reel.creep, SURGE = rushLook.surge, W = reelsLook.wind, DESK = reelsLook.console, TOOTH = (Math.PI * 2) / DESK.teeth, STAGE = reelsLook.stage.w, BLOW = quakeLook.at.wind, LURE = W.lure;
const ALL = reelsLook.cols.length;
/** from these taps on it is harder in the hand, and harder still */
const HARD = 5, TOP = 9; // not-look: three strengths for eleven taps
const ARCH = reelsLook.arch.bulbs.length, SIDE = DESK.bulbs.length;
/** the two lamps of pair `n`: the console's from its stone to its ends, then the arch's from its ends to its stone */
const RUNGS = SIDE + ARCH / 2;
const PAIRS: readonly (readonly [number, number])[] = Array.from({ length: RUNGS }, (_, n) =>
  n < SIDE ? [ARCH + SIDE - 1 - n, ARCH + SIDE + n] : [n - SIDE, ARCH - 1 - (n - SIDE)]);

/** the spins since the clockwork came by itself: they are counted on from one visit to the next; one that it left to the gears is counted too */
let turns = 0, gave = 0;

export interface WindHost extends Clockwork {
  acts: Acts; desk: Desk; reels: readonly Reel[]; sparks: Emitter; coins: Emitter; bulbs: readonly Sprite[];
  /** over the reels, under the arch and the console; what is added to the picture */
  over: Container; lights: Container;
  shake: (y: number, s: number) => void;
  /** a blow the whole theatre feels */
  quake: (a: number) => void;
  /** the eye comes `k` nearer to a place on the reels */
  camera: (k: number, x: number, y: number) => void;
  /** the emerald ends the row now (it does not wind) */
  rowGoes: () => boolean;
  /** three alike stand on a line and the last reel still runs; two gift symbols stand on reels 1–2 and the third reel runs; a tap has cut the wait short */
  tense: () => void; pairTense?: () => void; hastened: () => void;
  /** a tap on the reels while a win is shown on them */
  hurry: () => void;
}

export class Wind {
  readonly sound = new ReelSound();
  /** the reels turn */
  on = false;
  /** the row is wound: its next spins are quicker */
  wound = false;
  /** taps are counted (it takes them while the reels run) */
  readonly zone = new Container({ label: "windZone" });
  /** its words and the glove of the hint: over all the lights, or the storm burns them out */
  readonly words = new Container({ label: "windWords" });
  /** the mouth of the watch, over all the page */
  readonly mouth: Container;
  private gauge = false;
  private quick = false;
  /** this spin is a quick one: there is nothing to wind */
  get brisk(): boolean {
    return this.quick;
  }
  private level = 0;
  private v: number = W.base;
  private base: number = W.base;
  private t = 0;
  private brake = 0;
  private since: number = W.latest;
  /** when the last tap fell, by the clock of the page: the game's own stands while a blow holds the picture, and two thumbs may fall into one frame */
  private tapAt = -Infinity;
  /** whose it was: another finger always counts, however soon */
  private finger = -1;
  private seen = 0;
  /** a tap of the quick mode wants the reels to stop */
  private asked = false;
  /** when each reel brakes; whose the touches are */
  readonly stops = new Stops();
  private readonly drum = new Drumming();
  /** the result is known; the last and third reels' own speeds during anticipation */
  private aimed = false;
  private lastV = 0;
  private midV = 0;
  private full = false;
  private back = false;
  private dimmed = false;
  private locked = false;
  private lit = 0;
  /** the reels that stand */
  private stopped = 0;
  /** the player's taps on the turning reels in this spin */
  taps = 0;
  /** in this spin the clockwork comes by itself, if nobody taps; it has come */
  private calls = false;
  private hinting = false;
  private told = false;
  private later = false;
  private beat = 0;
  /** where the gear is to turn to, the light's wave along the lamps (1 to 0) */
  gear = 0;
  wave = 0;
  private dark = 0;
  /** what is left of a flash of all the lamps, s */
  private flash = 0;
  private litT = 0;
  private clock = 0;
  private done: (() => void) | null = null;
  private readonly lamp = new Float32Array(RUNGS);
  private readonly glow: Sprite;
  private readonly streaks: Sprite[];
  private readonly fx: WindFx;
  /** how fast the gear ring is turning towards its place */
  private spin = 0;

  constructor(private readonly h: WindHost) {
    this.glow = spr("rl_glow", DESK.flash.x, DESK.flash.y, W.emerald.k);
    this.glow.tint = W.emerald.tint;
    this.glow.alpha = 0;
    this.glow.blendMode = "add";
    h.desk.lights.addChild(this.glow);
    this.streaks = W.streak.x.map((x) => {
      const s = spr("rl_glow", x);
      s.tint = W.streak.tint;
      s.alpha = 0;
      s.blendMode = "add";
      return s;
    });
    this.fx = new WindFx(h, this.words);
    this.mouth = this.fx.mouth;
    this.fx.under.addChild(...this.streaks);
    this.words.eventMode = "none";
    this.zone.eventMode = "none";
    this.zone.on("pointerdown", (e) => {
      if (!this.on) return h.hurry();
      // the last reel only rings: what it stands on is hurried
      if (this.stops.all) h.hurry();
      const p = h.over.toLocal(e.global);
      this.tap(p.x, p.y, e.pointerId);
    });
  }
  /** what its mouth paints, made ahead a step at a time */
  steps(): Step[] {
    return this.fx.steps();
  }
  /** the reels' field: its top and height, units */
  place(top: number, tall: number): void {
    this.zone.hitArea = { contains: (x, y) => x >= 0 && x <= STAGE && y >= top && y <= top + tall - W.zoneFoot };
    for (const s of this.streaks) {
      s.y = top + tall / 2;
      s.scale.set(W.streak.w, tall * W.streak.h);
    }
    this.fx.place(top, tall);
  }
  /** how hard the spin is driven, for the lines of speed on the reels */
  get heat(): number {
    return this.fx.heat;
  }

  /** how far the running reels step back behind the clockwork, 0..1 */
  get dim(): number {
    return this.fx.dim;
  }
  /** how fast all that is behind the watch runs, 0..1; how much of the time still runs */
  get pace(): number {
    return this.fx.pace;
  }
  get flow(): number {
    return this.fx.flow;
  }

  // ---- fingers that still drum ----
  /** any touch of the page (drumming.ts) */
  touch(): void {
    this.drum.touch(this.clock, this.taps, this.on);
  }
  /** the finger went to a button on purpose */
  meant(): void {
    this.drum.meant();
  }
  /** the touch now on the page is one of many that wound the reels */
  get winding(): boolean {
    return this.drum.on;
  }
  /** all the reels have struck, the last one still rings */
  get struckAll(): boolean {
    return this.on && this.stops.all;
  }
  /** the watch is being wound; it was wound to the top and has burst: the reels rush until they brake */
  get winds(): boolean {
    return this.taps > 0 && !this.locked && !this.quick;
  }
  get storms(): boolean {
    return this.on && this.full && !this.back && this.stops.hits === 0;
  }
  /** this press belongs to the spin that has just run: it is no new ticket and hurries nothing */
  get drumming(): boolean {
    return this.drum.slip;
  }
  get slipped(): boolean {
    return this.on && (this.t < W.guard.start || this.since < W.guard.slip);
  }
  /** resolves once the finger rests: it must not open or choose anything by accident */
  async handsOff(): Promise<void> {
    const from = this.clock;
    while (this.clock - this.drum.touched < W.guard.hands && this.clock - from < W.guard.handsMost) await this.h.acts.wait(W.minTap);
  }

  // ---- a spin ----
  /** `next`: it is a later spin of a row; `gears`: they may jump out after it */
  start(quick: boolean, next: boolean, gears: boolean): Promise<void> {
    this.later = next || this.h.rowGoes();
    if (!next && !this.wound) this.level = this.seen = 0;
    this.on = true;
    this.sound.start(quick, next);
    this.quick = quick;
    this.gauge = !quick;
    this.t = this.taps = this.beat = this.stopped = 0;
    this.since = W.latest;
    this.full = this.locked = this.back = this.dimmed = this.asked = this.hinting = false;
    this.fx.fresh();
    // the press throws the clockwork on: it leaps two teeth and settles on its spring
    this.gear = this.h.desk.ring.rotation + TOOTH * W.throws;
    if (this.wound && this.level < 1) this.unwind();
    const wound = this.wound;
    this.base = this.v = quick || wound ? W.wound : W.base;
    this.stops.start(quick ? W.quickGap : wound ? W.woundGap : W.gap, !quick && !wound);
    this.aimed = false;
    // it comes by itself again and again, whatever he did the last time; where there is nothing to wind it waits for the next spin
    const due = ++turns >= W.every && !quick && !wound;
    // one spin has one scene of its own: the gears go first, and the clockwork comes in the next one
    this.calls = due && !gears;
    if (this.calls) [turns, gave] = [gave, 0];
    else if (due) gave = 1;
    this.brake = quick ? W.quickFirst : wound ? W.woundFirst : this.calls ? W.first : this.later ? W.plain : W.ready;
    this.zone.eventMode = "static";
    return new Promise((done) => (this.done = done));
  }
  /** The result has come: the reels may brake. `tense`: how much longer the last one runs; `midTense`: how much longer the third one runs. */
  aim(tense: number, midTense = 0): void {
    this.aimed = true;
    this.stops.wait(tense, midTense);
  }
  /** there is nothing to wind any more and he taps: the reels are to stop */
  private slam(): void {
    if (this.stops.slam(this.t)) this.hasten();
  }
  /** a wait that has begun is cut short */
  private hasten(): void {
    this.h.reels[ALL - 2].hurry(CREEP.quick);
    if (!this.stops.tense) return;
    this.h.reels[ALL - 1].hurry(CREEP.quick);
    this.h.hastened();
  }
  /** how hard the theatre jumps as the reel `i` strikes: wound to the top harder, thrown down by a tap with one blow for all */
  blow(i: number): number {
    const Q = quakeLook, a = Q.at.reels[i], one = this.stops.common(i);
    if (this.quick) return a * Q.quick;
    return one === null ? a * (this.full ? Q.at.wound : 1) : one ? Q.at.slam : 0;
  }
  /** the words that call for a tap go at once: a tap means something else now */
  silence(): void {
    this.calls = false;
    this.fx.quiet();
  }
  /** The lamps as a clock of another game: so many pairs are alight; null gives them back. */
  clockwork(pairs: number | null): void {
    this.gauge = pairs !== null;
    this.level = pairs ?? 0;
  }
  private unwind(): void {
    this.wound = false;
    this.level = this.seen = 0;
  }
  /** the row is over or was ended */
  reset(): void {
    this.unwind();
  }
  /** a win is shown on the reels: a tap on them hurries it */
  set watched(on: boolean) {
    this.zone.eventMode = on ? "static" : "none";
  }
  /** `finger`: which one (the browser's number of it). False: it was not felt as a tap */
  tap(x: number, y: number, finger = 0): boolean {
    const at = performance.now() / 1000;
    if (!this.on) return false;
    // one finger that bounced: it is seen, not counted
    if (at - this.tapAt < W.minTap && finger === this.finger) {
      this.fx.touch(x, y);
      return false;
    }
    this.tapAt = at;
    this.finger = finger;
    // the harder in the hand the more it is wound; what makes a blow of its own (a stage, the last one) is felt as that
    const next = Math.floor(this.level + W.perLamp), winds = !this.quick && !this.locked && !this.wound && !this.full;
    if (!winds || !(W.stages as readonly number[]).includes(next)) haptic(!winds || next < HARD ? "tap" : next < TOP ? "tapHard" : "tapTop");
    // nothing to wind in the quick mode: the reels brake as soon as it is known what they stand on
    if (!winds) accent("contact");
    if (this.quick) this.asked = true;
    if (this.quick || this.locked || this.wound) this.fx.tap(x, y, true);
    else {
      this.fx.open(false);
      this.fx.tap(x, y, this.full);
    }
    if (this.locked && !this.quick && !this.drum.on) this.slam();
    if (this.quick || this.locked) return true;
    this.since = 0;
    this.drum.wound(this.clock);
    this.taps++;
    this.hinting = false;
    const share = Math.min(1, (this.level + W.perLamp) / W.full);
    this.h.shake(lerp(W.tap.y[0], W.tap.y[1], share), W.tap.s);
    this.h.quake(lerp(BLOW.tap[0], BLOW.tap[1], share));
    this.h.desk.moves.tap(share);
    if (this.full) return true;
    this.fx.wound(share);
    this.gear += TOOTH * W.tap.teeth;
    if (!this.wound) {
      // the reels leap at the touch, past the speed they settle on; a change of gear throws them farther
      this.v = Math.max(this.v, ladder(this.level + W.perLamp) * (1 + ((W.stages as readonly number[]).includes(next) ? SURGE.stage : SURGE.tap)));
      this.brake = Math.max(this.brake, Math.min(W.latest, this.t + W.keep));
    }
    const was = Math.floor(this.level);
    this.level = Math.min(W.full, this.level + W.perLamp);
    const now = Math.floor(this.level);
    if (now === was || this.wound) return true;
    const stage = (W.stages as readonly number[]).indexOf(now), pair = PAIRS[Math.max(0, Math.ceil((now * RUNGS) / W.full) - 1)];
    if (stage >= 0 && this.seen <= stage) {
      this.stage(stage);
      this.fx.lamps(pair[0], pair[1]);
    } else if (now < W.full) this.sound.tap(now);
    if (now === W.full) this.top();
    return true;
  }
  private stage(i: number): void {
    const { acts } = this.h, S = W.streak;
    this.seen = i + 1;
    sfx(i ? "stage2" : "stage1", 0, reelMix.stage);
    haptic("big");
    this.h.quake(BLOW.stage);
    this.flash = W.flash.s;
    this.fx.stage(i);
    acts.fromTo(this, { wave: 1 }, { wave: 0, duration: W.wave.s });
    for (const s of this.streaks) {
      acts.fromTo(s, { alpha: S.stage }, { alpha: S.rest * (i + 1), duration: S.stageS, overwrite: true });
    }
  }
  /** the last pair of lamps: the reels all but stop in the dark, the clockwork draws breath and runs back, then all of it bursts and drives them */
  private top(): void {
    const { acts, desk } = this.h, H = W.hit, row = this.h.rowGoes();
    this.full = this.back = this.dimmed = true;
    // the reels brake once the storm has blown itself out, and strike one right after another: that is what it was wound for
    this.brake = this.t + H.backS + finaleLook.swallow.s + (row && !this.told ? W.stormTold : W.storm);
    this.stops.beat(W.fullGap);
    this.gear -= TOOTH * H.back;
    this.fx.breath();
    accent("breath");
    acts.to(desk.gem.scale, { x: H.press, y: H.press, duration: H.pressS, ease: ease.out, overwrite: true });
    acts.to(desk.arrow.scale, { x: H.press * DESK.arrow.k, y: H.press * DESK.arrow.k, duration: H.pressS, ease: ease.out, overwrite: true });
    acts.call(H.backS, () => {
      this.back = this.dimmed = false;
      haptic("big");
      if (row) this.wound = true;
      this.v = W.peak;
      this.fx.strike();
      sfx("turbo", 0, reelMix.turbo);
      this.flash = W.flash.s;
    });
    // the screen is in the watch by then: all of the theatre answers the blow it comes back with
    acts.call(H.backS + finaleLook.swallow.s, () => {
      const S = W.streak, k = DESK.arrow.k, up = 1 + H.upK;
      this.h.quake(BLOW.burst);
      this.flash = W.flash.s;
      if (row && !this.told) {
        this.told = true;
        acts.call(windLook.words.lasts.at, () => this.fx.words.row(0));
      }
      acts.fromTo(desk.gem.scale, { x: up, y: up }, { ...ONE, duration: H.upS, ease: ease.popStrong, overwrite: true });
      acts.fromTo(desk.arrow.scale, { x: k * up, y: k * up }, { x: k, y: k, duration: H.upS, ease: ease.popStrong, overwrite: true });
      acts.to(this, { gear: this.gear + Math.PI * 2 * H.turns, duration: H.turnS, ease: ease.out });
      acts.fromTo(desk.flash, { alpha: H.flash }, { alpha: 0, duration: H.flashS, overwrite: true });
      this.h.shake(H.y, H.s);
      for (const s of this.streaks) {
        acts.fromTo(s, { alpha: 1 }, { alpha: S.full, duration: S.fullS, overwrite: true });
      }
    });
  }

  // ---- every frame ----
  step(dt: number): void {
    this.clock += dt;
    this.dark += ((this.gauge ? 1 : 0) - this.dark) * Math.min(1, dt * W.darkRate);
    if (this.on) this.turn(dt);
    this.wheel(dt);
    this.light(dt);
    const H = windLook.heat, share = this.level / W.full;
    // wound to the top it rushes on until the first reel strikes
    this.fx.step(dt, share, !this.on || this.quick || (this.full ? this.stops.hits > 0 : this.locked) ? 0 : this.wound && !this.full ? H.wound : H.rest + (H.top - H.rest) * share);
    // the console's gear takes the turn of the clockwork that fell into it
    if (!this.fx.landed) return;
    this.gear += windLook.dive.turn;
    this.h.quake(this.full ? BLOW.dive : BLOW.weak);
    this.flash = W.flash.s;
    // and the reels leap once more before the first of them brakes
    if (this.on) this.v += this.full ? W.hit.leap : W.hit.least;
  }
  private turn(dt: number): void {
    this.t += dt;
    this.since += dt;
    this.beat += dt;
    if (this.beat > W.tick) {
      this.beat = 0;
      if (!this.full) this.gear += TOOTH * W.tickTeeth;
    }
    if (!this.full && !this.wound && !this.locked && this.since > W.quiet) this.level = Math.max(0, this.level - W.drain * dt);
    // the watch holds the time back until it is wound; without it the reels run as they were thrown
    const run = this.quick || this.wound ? this.base : ladder(this.level), goal = this.back ? W.sink : this.full ? W.peak : this.fx.holds ? run : Math.max(this.base, run);
    this.v = approach(this.v, goal, this.back ? W.sinkRate : this.taps ? SURGE.settle : goal < this.v ? SURGE.lose : W.follow, dt);
    if (this.calls && !this.taps && !this.locked && this.t > W.hintAt) this.hintOn();
    if (!this.aimed) this.brake = Math.max(this.brake, this.t + W.grace);
    else if (this.asked) {
      this.brake = Math.min(this.brake, Math.max(this.t, W.quickLeast));
      this.stops.beat(W.quickSlam);
    }
    // the words of the climax go into the stone first
    if (this.full && this.aimed && !this.locked && this.t > this.brake - W.lockFull - this.fx.sinks) this.fx.sink();
    if (!this.locked && this.t > this.brake - (this.full ? W.lockFull : this.fx.holds ? W.lockAt : W.lockBare)) {
      this.locked = true;
      this.lit = Math.floor(this.level);
      this.fx.close();
    }
    const reels = this.h.reels;
    const last = reels.length - 1, { stops } = this;
    // a share of what the watch held falls into each reel as it strikes; the last one is not waited for with it
    if (this.full) for (let i = 0; i < reels.length; i++) this.fx.due(i, i < stops.hits ? 0 : stops.at(i, this.brake) - (i === last ? stops.tense : 0) + spinLook.reel.brakeS - this.t);
    const held = stops.tense > 0 && stops.hits === last, creep = stops.tense ? (this.quick || stops.thrown ? CREEP.quick : CREEP.s) : 0;
    const midHeld = stops.midTense > 0 && stops.hits === last - 1, midCreep = stops.midTense && !this.quick && !stops.thrown ? CREEP.pair : 0;
    this.lastV = held ? approach(this.lastV, W.tense.v, W.tense.rate, dt) : this.v;
    this.midV = midHeld ? approach(this.midV, W.tense.pairV, W.tense.rate, dt) : this.v;
    this.sound.turn(held ? this.lastV : midHeld ? this.midV : this.v, (ALL - stops.hits) / ALL, held || midHeld, this.back);
    let still = true;
    for (let i = 0; i < reels.length; i++) {
      const end = i === last, mid = i === last - 1;
      reels[i].step(dt, this.t, end ? this.lastV : mid ? this.midV : this.v, stops.at(i, this.brake), end ? creep : mid ? midCreep : 0);
      still &&= reels[i].still;
    }
    if (still) this.over();
  }
  /** the gear ring turns by itself while nothing winds it */
  creep(by: number): void {
    this.gear += by;
    this.h.desk.ring.rotation += by;
  }
  /** the gear ring follows on a spring: it jumps past its place and back */
  private wheel(dt: number): void {
    const S = W.spring, ring = this.h.desk.ring, h = Math.min(dt, 0.033), off = this.gear - ring.rotation; // not-look: a long frame does not throw the spring
    if (Math.abs(off) + Math.abs(this.spin) < 0.001) return; // not-look: it stands
    this.spin += (off * S.stiff - this.spin * S.damp) * h;
    ring.rotation += this.spin * h;
  }
  private light(dt: number): void {
    this.h.desk.moves.wound = Math.floor(this.level);
    const lit = Math.floor((Math.floor(this.level) * RUNGS) / W.full), glow = this.gauge ? (this.level / W.full) * W.glow : 0, dark = this.dark, B = this.h.bulbs;
    this.glow.alpha += (glow - this.glow.alpha) * Math.min(1, dt * W.glowRate);
    // so near the top the next lamp calls for the tap that lights it
    this.litT += dt;
    const lure = this.on && !this.full && !this.locked && !this.wound && this.level >= LURE.from && this.level < W.full ? LURE.a * (0.5 + 0.5 * Math.sin(this.litT * LURE.w)) : 0; // not-look: from nothing to all of it
    this.flash = Math.max(0, this.flash - dt);
    const blaze = Math.min(1, this.flash / W.flash.outS);
    // what is out is not drawn
    this.glow.visible = this.glow.alpha > 0.004; // not-look: nobody sees it
    for (let i = 0; i < this.streaks.length; i++) this.streaks[i].visible = this.streaks[i].alpha > 0;
    for (let n = 0; n < RUNGS; n++) {
      const to = n < lit ? (this.dimmed ? W.dim : 1) : 0;
      const on = (this.lamp[n] += (to - this.lamp[n]) * Math.min(1, dt * (to ? W.onRate : W.offRate)));
      const run = this.wave ? Math.max(0, 1 - Math.abs((1 - this.wave) * W.wave.span - n) / 2) * W.wave.k : 0;
      for (let k = 0; k < 2; k++) {
        const i = PAIRS[n][k];
        const own = Math.max(n === lit ? Math.max(on, lure) : on, blaze);
        B[i].alpha = B[i].alpha * (1 - dark) + dark * own * Math.max(blaze, Math.min(1, W.lamp + run));
      }
    }
  }
  /** a reel has struck its place */
  struck(): void {
    const { stops } = this;
    if (stops.struck(this.t)) this.hasten();
    if (stops.hits === ALL - 2 && stops.midTense) this.h.pairTense?.();
    if (stops.hits === ALL - 1 && stops.tense) this.h.tense();
  }
  /** a reel stands: it takes a quarter of the winding, a wound row only blinks; the same before a win and before nothing */
  stand(): void {
    this.stopped++;
    for (const s of this.streaks) this.h.acts.to(s, { alpha: 0, duration: W.streak.offS, overwrite: true });
    if (this.quick) return;
    if (this.h.rowGoes() && (this.wound || this.level)) {
      this.dimmed = true;
      this.h.acts.call(W.blink, () => (this.dimmed = false));
    } else this.level = Math.round(this.lit * (1 - this.stopped / this.h.reels.length));
  }
  private over(): void {
    this.on = false;
    this.sound.stop();
    this.drum.rest(this.clock);
    if (!this.h.rowGoes()) this.reset();
    else if (this.wound && !this.quick) this.level = Math.max(0, Math.floor(this.level) - 1);
    this.h.acts.call(this.quick ? 0 : W.end, () => {
      this.gauge = this.watched = false;
      this.done?.();
    });
  }

  /** nobody taps: the clockwork comes by itself and says what to do */
  private hintOn(): void {
    if (this.hinting) return;
    this.hinting = true;
    this.fx.open(true);
  }
}

// «Завод»: the player's taps on the turning reels. It leads the spin: how fast the reels run, when they brake, which of the 24 lamps are
// alight, the gear's clicks. The prize is known before the reels start; nothing here reads or changes it.
import { Container, type Sprite, type Texture } from "pixi.js";
import { haptic } from "../../core/telegram";
import { ONE, reelsLook } from "../../design/parts/reels";
import { spinLook } from "../../design/parts/reelsSpin";
import type { ArtName } from "../../design/art";
import { gearsLook } from "../../design/parts/reelsGears";
import { ease } from "../../design/tokens";
import { approach } from "../../fx/curves";
import type { Emitter } from "../../fx/particles";
import { words } from "../../i18n/reels/ru";
import type { Acts } from "./acts";
import type { Desk } from "./desk";
import { Hand } from "./gears/hand";
import { plaque } from "./gears/plate";
import { bake, middle, round, spr, word } from "./parts";
import type { Reel } from "./reel";
import { WindFx } from "./windFx";

const CREEP = spinLook.reel.creep, W = reelsLook.wind, DESK = reelsLook.console, TOOTH = (Math.PI * 2) / DESK.teeth, STAGE = reelsLook.stage.w;
const ARCH = reelsLook.arch.bulbs.length, SIDE = DESK.bulbs.length;
/** the two lamps of pair `n`: the console's from the emerald to its ends, then the arch's from its ends to the ruby */
const PAIRS: readonly (readonly [number, number])[] = Array.from({ length: W.full }, (_, n) =>
  n < SIDE ? [ARCH + SIDE - 1 - n, ARCH + SIDE + n] : [n - SIDE, ARCH - 1 - (n - SIDE)]);
const PLATES = gearsLook.wind.plates;
type Plate = keyof typeof PLATES;

const coverTex = (r: number): Texture => bake(`rl:cover:${r}`, 2 * r, 2 * r, (c) => {
  round(c, r, r, r, W.cover.color);
  round(c, r + W.cover.sx * r, r + W.cover.sy * r, W.cover.sr * r, W.cover.shine);
});

export interface WindHost {
  acts: Acts; desk: Desk; reels: readonly Reel[]; sparks: Emitter; coins: Emitter; bulbs: readonly Sprite[];
  /** under the lights, in the arch's units: the dark glasses of its lamps */
  arch: Container;
  /** over the reels, under the arch and the console; what is added to the picture */
  over: Container; lights: Container;
  shake: (y: number, s: number) => void;
  /** the emerald ends the row now (it does not wind) */
  rowGoes: () => boolean;
  /** three alike stand on a line and the last reel still runs */
  tense: () => void;
}

export class Wind {
  /** the reels turn */
  on = false;
  /** the row is wound: its next spins are quicker */
  wound = false;
  /** taps are counted (it takes them while the reels run) */
  readonly zone = new Container({ label: "windZone" });
  /** its plates and the hand of the hint */
  readonly words = new Container({ label: "windWords" });
  private gauge = false;
  private quick = false;
  private level = 0;
  private boost = 0;
  private v: number = W.base;
  private base: number = W.base;
  private t = 0;
  private brake = 0;
  private gap: number = W.gap;
  private since: number = W.latest;
  private seen = 0;
  /** the result is known; how much longer the last reel runs; its own speed */
  private aimed = false;
  private tense = 0;
  private lastV = 0;
  private full = false;
  private back = false;
  private dimmed = false;
  private locked = false;
  private lit = 0;
  /** the reels that have struck, those that stand */
  private hits = 0;
  private stopped = 0;
  /** the player's taps on the turning reels in this spin */
  taps = 0;
  private untapped = 0;
  private fulls = 0;
  private hints = 0;
  private hinting = false;
  private told = false;
  private later = false;
  private spins = 0;
  private spun = false;
  private beat = 0;
  /** where the gear is to turn to, the light's wave along the lamps (1 to 0) */
  gear = 0;
  wave = 0;
  private dark = 0;
  private touched = -Infinity;
  private touchedBefore = -Infinity;
  private clock = 0;
  private done: (() => void) | null = null;
  private readonly lamp = new Float32Array(W.full);
  private readonly covers: Sprite[];
  private readonly glow: Sprite;
  private readonly streaks: Sprite[];
  private readonly plates = {} as Record<Plate, Container>;
  private readonly hand = new Hand();
  private mid = 0;
  private tall = 0;
  private readonly fx: WindFx;
  /** how fast the gear ring is turning towards its place */
  private spin = 0;

  constructor(private readonly h: WindHost) {
    // the lamps are painted lit: a dark glass over each says it is out
    this.covers = h.bulbs.map((b, i) => {
      const c = middle(coverTex(i < ARCH ? W.cover.archR : W.cover.deskR), b.x, b.y);
      c.alpha = 0;
      (i < ARCH ? h.arch : h.desk).addChild(c);
      return c;
    });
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
    h.lights.addChild(...this.streaks);
    this.fx = new WindFx(h);
    h.over.addChild(this.words);
    this.words.eventMode = "none";
    this.zone.eventMode = "none";
    this.zone.on("pointerdown", (e) => {
      const p = h.over.toLocal(e.global);
      this.tap(p.x, p.y);
    });
  }
  /** its words, made ahead one a step */
  steps(): (() => void)[] {
    const make = (k: Exclude<Plate, "peak">, text: string) => () => {
      const c = new Container({ label: k });
      if (k === "lasts") {
        const P = PLATES[k], w = word(text, "head", 0, P.grown);
        w.scale.set(Math.min(P.grown, P.w / w.wide));
        c.addChild(spr(gearsLook.wind.art as ArtName, 0, 0, P.k), w);
      } else c.addChild(plaque(text, PLATES[k].k));
      c.visible = false;
      this.words.addChild(c);
      this.plates[k] = c;
      this.seat(k);
    };
    return [
      make("hint", words.windHint), make("more", words.windMore), make("go", words.windGo), () => this.fx.dress(words.windFull),
      () => void this.words.addChild(this.fx.peak), make("lasts", words.windRow),
      () => void this.words.addChild(this.hand),
    ];
  }
  private seat(k: Plate): void {
    this.plates[k]?.position.set(STAGE / 2, this.mid + this.tall * PLATES[k].y + PLATES[k].dy);
  }
  /** the reels' field: its top and height, units */
  place(top: number, tall: number): void {
    this.mid = top + tall / 2;
    this.tall = tall;
    this.zone.hitArea = { contains: (x, y) => x >= 0 && x <= STAGE && y >= top && y <= top + tall - W.zoneFoot };
    for (const s of this.streaks) {
      s.y = this.mid;
      s.scale.set(W.streak.w, tall * W.streak.h);
    }
    for (const k of Object.keys(PLATES) as Plate[]) this.seat(k);
    this.fx.place(top, tall);
  }

  // ---- fingers that still drum ----
  /** any touch of the page */
  touch(): void {
    this.touchedBefore = this.touched;
    this.touched = this.clock;
  }
  /** the last spin's drumming goes on: this press is no new ticket */
  get drumming(): boolean {
    return this.spun && this.clock - this.touchedBefore < W.guard.again;
  }
  get slipped(): boolean {
    return this.on && (this.t < W.guard.start || this.since < W.guard.slip);
  }
  get calmFinger(): boolean {
    return this.clock - this.touchedBefore > W.guard.hands;
  }
  /** resolves once the finger rests: it must not open or choose anything by accident */
  async handsOff(): Promise<void> {
    const from = this.clock;
    while (this.clock - this.touched < W.guard.hands && this.clock - from < W.guard.handsMost) await this.h.acts.wait(W.minTap);
  }

  // ---- a spin ----
  /** `next`: it is a later spin of a row */
  start(quick: boolean, next: boolean): Promise<void> {
    this.later = next || (this.spins > 0 && this.h.rowGoes());
    if (!this.later && !this.wound) this.level = this.seen = 0;
    this.on = true;
    this.quick = quick;
    this.gauge = !quick;
    this.t = this.boost = this.taps = this.beat = this.stopped = this.hits = 0;
    this.since = W.latest;
    this.full = this.locked = this.back = this.dimmed = false;
    this.gear = this.h.desk.ring.rotation;
    this.spins++;
    this.spun = true;
    if (this.wound && this.level < 1) this.unwind();
    const wound = this.wound;
    this.base = this.v = quick || wound ? W.wound : W.base;
    this.gap = quick ? W.quickGap : wound ? W.woundGap : W.gap;
    this.aimed = false;
    this.tense = 0;
    this.brake = quick ? W.quickFirst : wound ? W.woundFirst : this.later || this.untapped >= W.lazy ? W.plain : W.first;
    this.zone.eventMode = "static";
    return new Promise((done) => (this.done = done));
  }
  /** The result has come: the reels may brake. `tense`: how much longer the last one runs. */
  aim(tense: number): void {
    this.aimed = true;
    this.tense = tense;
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
    this.spins = 0;
  }
  tap(x: number, y: number): void {
    if (!this.on || this.since < W.minTap) return;
    haptic("tap");
    this.fx.tap(x, y, this.full || this.quick || this.locked, this.level);
    if (this.quick || this.locked) return;
    this.since = 0;
    this.taps++;
    this.hintOff();
    this.h.shake(W.tap.y, W.tap.s);
    if (this.full) return;
    this.gear += TOOTH * W.tap.teeth;
    if (!this.wound) {
      this.boost = Math.min(W.top - W.base, this.boost + W.perTap);
      // the reels leap at the touch and settle on their new speed
      this.v = Math.min(W.peak, this.v + W.tap.surge);
      this.brake = Math.max(this.brake, Math.min(W.latest, this.t + W.keep));
    }
    this.level = Math.min(W.full, Math.floor(this.level) + 1);
    const pair = PAIRS[this.level - 1];
    this.fx.wound(x, y, pair[0], pair[1]);
    if (this.wound) return;
    const at = (W.stages as readonly number[]).indexOf(this.level);
    if (at >= 0 && this.seen <= at) this.stage(at);
    if (this.level === W.full) this.top();
  }
  private stage(i: number): void {
    const { acts } = this.h, S = W.streak;
    this.seen = i + 1;
    haptic("spinStart");
    this.fx.stage();
    acts.fromTo(this, { wave: 1 }, { wave: 0, duration: W.wave.s });
    this.show(i ? "go" : "more", W.stageHold);
    for (const s of this.streaks) {
      acts.fromTo(s, { alpha: S.stage }, { alpha: S.rest * (i + 1), duration: S.stageS, overwrite: true });
    }
  }
  /** the twelfth tap: the reels dim, the emerald draws in, the gear goes back a few teeth, and all of it strikes */
  private top(): void {
    const { acts, desk } = this.h, H = W.hit, row = this.h.rowGoes();
    this.full = this.back = this.dimmed = true;
    this.fulls++;
    // the first reel strikes once the plate has gone (in a row it stands longer the first time)
    const hold = row && this.fulls === 1 ? W.rowHold : W.peakHold;
    this.brake = this.t + W.show + hold - W.peakHold;
    this.hide("more");
    this.hide("go");
    this.gear -= TOOTH * H.back;
    this.fx.breath();
    haptic("press");
    acts.to(desk.gem.scale, { x: H.press, y: H.press, duration: H.pressS, ease: ease.out, overwrite: true });
    acts.to(desk.arrow.scale, { x: H.press * DESK.arrow.k, y: H.press * DESK.arrow.k, duration: H.pressS, ease: ease.out, overwrite: true });
    acts.call(H.backS, () => {
      const S = W.streak, k = DESK.arrow.k, up = 1 + H.upK;
      this.back = this.dimmed = false;
      haptic("big");
      if (row) this.wound = true;
      this.fx.strike(hold);
      if (row && !this.told) {
        this.told = true;
        acts.call(gearsLook.wind.lastsAt, () => this.show("lasts", W.rowHold - gearsLook.wind.lastsAt, gearsLook.wind.lastsFrom));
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
    this.point(dt);
    this.fx.step(dt, this.level, this.on && !this.quick, this.turns, this.on && this.full);
  }
  /** the great wheels are up: while the reels do not brake; wound to the top until the last of them strikes (or is waited for) */
  private get turns(): boolean {
    return this.on && !this.quick && (!this.locked || (this.full && this.hits < this.h.reels.length - (this.tense > 0 ? 1 : 0)));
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
    if (this.since > W.fadeAfter && !this.locked) this.boost = Math.max(0, this.boost - W.fade * dt);
    const goal = this.full && !this.back ? W.peak : this.base + this.boost;
    this.v += (goal - this.v) * Math.min(1, dt * W.follow);
    if (!this.quick && !this.later && !this.taps && !this.locked && this.t > W.hintAt && this.fulls < 2 && this.hints < W.hintMost && this.brake > W.hintLeast) this.hintOn();
    if (!this.aimed) this.brake = Math.max(this.brake, this.t + W.grace);
    if (!this.locked && this.t > this.brake - W.lockAt) {
      this.locked = true;
      this.lit = Math.floor(this.level);
      this.hintOff();
    }
    const reels = this.h.reels;
    const last = reels.length - 1, held = this.tense > 0 && this.hits === last, creep = this.tense ? (this.quick ? CREEP.quick : CREEP.s) : 0;
    this.lastV = held ? approach(this.lastV, W.tense.v, W.tense.rate, dt) : this.v;
    let still = true;
    for (let i = 0; i < reels.length; i++) {
      const end = i === last;
      reels[i].step(dt, this.t, end ? this.lastV : this.v, this.brake + i * this.gap + (end ? this.tense : 0), end ? creep : 0);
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
    const lit = Math.floor(this.level), glow = this.gauge ? (this.level / W.full) * W.glow : 0, dark = this.dark, B = this.h.bulbs;
    this.glow.alpha += (glow - this.glow.alpha) * Math.min(1, dt * W.glowRate);
    // what is out is not drawn
    this.glow.visible = this.glow.alpha > 0.004; // not-look: nobody sees it
    for (let i = 0; i < this.streaks.length; i++) this.streaks[i].visible = this.streaks[i].alpha > 0;
    for (let n = 0; n < W.full; n++) {
      const to = n < lit ? (this.dimmed ? W.dim : 1) : 0;
      const on = (this.lamp[n] += (to - this.lamp[n]) * Math.min(1, dt * (to ? W.onRate : W.offRate)));
      const run = this.wave ? Math.max(0, 1 - Math.abs((1 - this.wave) * W.wave.span - n) / 2) * W.wave.k : 0;
      for (let k = 0; k < 2; k++) {
        const i = PAIRS[n][k];
        this.covers[i].alpha = dark * (1 - on);
        B[i].alpha = B[i].alpha * (1 - dark) + dark * on * Math.min(1, W.lamp + run);
      }
    }
  }
  /** a lamp that something else has lit (a blow, the wait) shines through its dark glass */
  glass(): void {
    const B = this.h.bulbs;
    for (let i = 0; i < B.length; i++) this.covers[i].alpha = Math.min(this.covers[i].alpha, Math.max(0, 1 - B[i].alpha));
  }
  /** a reel has struck its place */
  struck(): void {
    if (++this.hits === this.h.reels.length - 1 && this.tense) this.h.tense();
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
    this.zone.eventMode = "none";
    this.hintOff();
    if (!this.quick && !this.later) this.untapped = this.taps ? 0 : this.untapped + 1;
    if (!this.h.rowGoes()) this.reset();
    else if (this.wound && !this.quick) this.level = Math.max(0, Math.floor(this.level) - 1);
    this.h.acts.call(this.quick ? 0 : W.end, () => {
      this.gauge = false;
      this.done?.();
    });
  }

  // ---- its words and the hand ----
  private show(k: Plate, hold = 0, from: number = W.from): void {
    const c = this.plates[k], A = this.h.acts;
    if (!c) return;
    c.visible = true;
    A.to(c, { alpha: 1, duration: 0, overwrite: true });
    A.fromTo(c.scale, { x: from, y: from }, { ...ONE, duration: W.showS, ease: ease.popStrong, overwrite: true });
    if (hold) A.to(c, { alpha: 0, duration: W.hideS, delay: hold, onComplete: () => void (c.visible = false) });
  }
  private hide(k: Plate): void {
    const c = this.plates[k];
    if (c?.visible) this.h.acts.to(c, { alpha: 0, duration: W.hideS, overwrite: true, onComplete: () => void (c.visible = false) });
  }
  private hintOn(): void {
    if (this.hinting || !this.plates.hint) return;
    this.hinting = true;
    this.hints++;
    this.show("hint");
    this.hand.show();
  }
  /** the glove pokes at the reels: a gear bites under its finger as it will under the player's */
  private point(dt: number): void {
    const P = gearsLook.wind.point, x = STAGE / 2 + P.x, y = this.mid + P.y;
    if (this.hand.step(dt, x, y)) this.fx.tap(x, y, true);
  }
  private hintOff(): void {
    if (!this.hinting) return;
    this.hinting = false;
    this.hide("hint");
    this.hand.hide();
  }
}

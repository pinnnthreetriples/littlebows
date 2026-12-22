// «Завод»: the player's taps on the turning reels. It leads the spin: how fast the reels run, when they brake, which of the 24 lamps are
// alight, the gear's clicks. The prize is known before the reels start; nothing here reads or changes it.
import { Container, type Sprite, type Texture } from "pixi.js";
import { haptic } from "../../core/telegram";
import { ONE, reelsLook } from "../../design/parts/reels";
import { ease } from "../../design/tokens";
import { approach } from "../../fx/curves";
import type { TextRole } from "../../design/type-set";
import type { Emitter } from "../../fx/particles";
import { words } from "../../i18n/reels/ru";
import type { Acts } from "./acts";
import type { Desk } from "./desk";
import { bake, burst, middle, pill, round, spr, word } from "./parts";
import type { Reel } from "./reel";

const W = reelsLook.wind, DESK = reelsLook.console, TOOTH = (Math.PI * 2) / DESK.teeth, STAGE = reelsLook.stage.w;
const ARCH = reelsLook.arch.bulbs.length, SIDE = DESK.bulbs.length;
/** the two lamps of pair `n`: the console's from the emerald to its ends, then the arch's from its ends to the ruby */
const PAIRS: readonly (readonly [number, number])[] = Array.from({ length: W.full }, (_, n) =>
  n < SIDE ? [ARCH + SIDE - 1 - n, ARCH + SIDE + n] : [n - SIDE, ARCH - 1 - (n - SIDE)]);
type Plate = keyof typeof W.plates;

const ringTex = (): Texture => {
  const R = W.ring, s = 2 * (R.r + R.line / 2 + R.pad);
  return bake("rl:tapRing", s, s, (c) => {
    c.beginPath();
    c.arc(s / 2, s / 2, R.r, 0, Math.PI * 2);
    c.lineWidth = R.line;
    c.strokeStyle = R.color;
    c.stroke();
  });
};
const coverTex = (r: number): Texture => bake(`rl:cover:${r}`, 2 * r, 2 * r, (c) => {
  round(c, r, r, r, W.cover.color);
  round(c, r + W.cover.sx * r, r + W.cover.sy * r, W.cover.sr * r, W.cover.shine);
});

export interface WindHost {
  acts: Acts; desk: Desk; reels: readonly Reel[]; sparks: Emitter; bulbs: readonly Sprite[];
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
  private readonly rings: Sprite[];
  private readonly plates = {} as Record<Plate, Container>;
  private readonly hand: Sprite;
  private mid = 0;
  private tall = 0;
  private pokes: gsap.core.Timeline | null = null;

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
    this.rings = Array.from({ length: W.ring.n }, () => {
      const s = middle(ringTex());
      s.visible = false;
      s.blendMode = "add";
      return s;
    });
    h.lights.addChild(...this.streaks, ...this.rings);
    this.hand = spr("hd_hand", 0, 0, W.hand.k);
    this.hand.anchor.set(reelsLook.film.hand.ax, reelsLook.film.hand.ay);
    this.hand.visible = false;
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
    const make = (k: Plate, text: string, role: TextRole) => () => {
      const [w, tall] = W.plates[k], c = new Container({ label: k }), t = word(text, role, w - W.pad);
      c.addChild(pill(w, tall, "ruby"), t);
      c.visible = false;
      this.words.addChild(c);
      this.plates[k] = c;
      this.seat(k);
    };
    return [
      make("hint", words.windHint, "ribbon"), make("more", words.windMore, "ribbon"), make("go", words.windGo, "ribbon"), make("peak", words.windFull, "big"), make("lasts", words.windRow, "head"),
      () => void this.words.addChild(this.hand),
    ];
  }
  private seat(k: Plate): void {
    this.plates[k]?.position.set(STAGE / 2, this.mid + W.plates[k][2]);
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
    for (const k of Object.keys(W.plates) as Plate[]) this.seat(k);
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
    this.t = this.boost = this.taps = this.beat = this.stopped = 0;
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
    this.ripple(x, y);
    burst(this.h.sparks, x, y, W.tap.sparks);
    if (this.quick || this.locked) return;
    this.since = 0;
    this.taps++;
    this.hintOff();
    this.h.shake(W.tap.y, W.tap.s);
    if (this.full) return;
    this.gear += TOOTH;
    if (!this.wound) {
      this.boost = Math.min(W.top - W.base, this.boost + W.perTap);
      this.brake = Math.max(this.brake, Math.min(W.latest, this.t + W.keep));
    }
    this.level = Math.min(W.full, Math.floor(this.level) + 1);
    if (this.wound) return;
    const at = (W.stages as readonly number[]).indexOf(this.level);
    if (at >= 0 && this.seen <= at) this.stage(at);
    if (this.level === W.full) this.top();
  }
  private stage(i: number): void {
    const { acts, sparks } = this.h, S = W.streak;
    this.seen = i + 1;
    haptic("spinStart");
    acts.fromTo(this, { wave: 1 }, { wave: 0, duration: W.wave.s });
    this.show(i ? "go" : "more", W.stageHold);
    for (const s of this.streaks) {
      acts.fromTo(s, { alpha: S.stage }, { alpha: S.rest * (i + 1), duration: S.stageS, overwrite: true });
      this.shower(s.x, sparks, W.stageSparks);
    }
  }
  private shower(x: number, e: Emitter, B: { n: number; size: number; v: number }): void {
    for (let k = 0; k < B.n; k++) burst(e, x, this.mid + (Math.random() - 0.5) * this.tall, { n: 1, size: B.size, v: B.v });
  }
  /** the twelfth tap: the emerald draws in, the gear goes back a tooth or two, and all of it strikes */
  private top(): void {
    const { acts, desk } = this.h, H = W.hit, row = this.h.rowGoes();
    this.full = this.back = this.dimmed = true;
    this.fulls++;
    this.brake = this.t + W.show;
    this.hide("more");
    this.hide("go");
    this.gear -= TOOTH * H.back;
    acts.to(desk.gem.scale, { x: H.press, y: H.press, duration: H.pressS, ease: ease.out, overwrite: true });
    acts.to(desk.arrow.scale, { x: H.press, y: H.press, duration: H.pressS, ease: ease.out, overwrite: true });
    acts.call(H.backS, () => {
      const S = W.streak, k = DESK.arrow.k;
      this.back = this.dimmed = false;
      haptic("big");
      if (row) this.wound = true;
      this.show("peak", row && this.fulls === 1 ? W.rowHold : W.peakHold, W.peakFrom);
      if (row && !this.told) {
        this.told = true;
        this.show("lasts", W.rowHold);
      }
      acts.to(desk.gem.scale, { ...ONE, duration: H.upS, ease: H.up, overwrite: true });
      acts.to(desk.arrow.scale, { x: k, y: k, duration: H.upS, ease: H.up, overwrite: true });
      acts.to(this, { gear: this.gear + Math.PI * 2 * H.turns, duration: H.turnS, ease: ease.out });
      acts.fromTo(desk.flash, { alpha: H.flash }, { alpha: 0, duration: H.flashS, overwrite: true });
      this.h.shake(H.y, H.s);
      for (const s of this.streaks) {
        acts.fromTo(s, { alpha: 1 }, { alpha: S.full, duration: S.fullS, overwrite: true });
        this.shower(s.x, this.h.sparks, W.fullSparks);
      }
    });
  }

  // ---- every frame ----
  step(dt: number): void {
    this.clock += dt;
    this.dark += ((this.gauge ? 1 : 0) - this.dark) * Math.min(1, dt * W.darkRate);
    if (this.on) this.turn(dt);
    this.light(dt);
  }
  private turn(dt: number): void {
    this.t += dt;
    this.since += dt;
    this.beat += dt;
    if (this.beat > W.tick) {
      this.beat = 0;
      if (!this.full) this.gear += TOOTH;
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
    const reels = this.h.reels, ring = this.h.desk.ring;
    const last = reels.length - 1, held = this.tense > 0 && this.stopped === last;
    this.lastV = held ? approach(this.lastV, W.tense.v, W.tense.rate, dt) : this.v;
    let still = true;
    for (let i = 0; i < reels.length; i++) {
      const end = i === last;
      reels[i].step(dt, this.t, end ? this.lastV : this.v, this.brake + i * this.gap + (end ? this.tense : 0));
      still &&= reels[i].still;
    }
    ring.rotation += (this.gear - ring.rotation) * Math.min(1, dt * W.ringRate);
    if (still) this.over();
  }
  private light(dt: number): void {
    const lit = Math.floor(this.level), glow = this.gauge ? (this.level / W.full) * W.glow : 0, dark = this.dark, B = this.h.bulbs;
    this.glow.alpha += (glow - this.glow.alpha) * Math.min(1, dt * W.glowRate);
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
  /** a reel stands: it takes a quarter of the winding, a wound row only blinks; the same before a win and before nothing */
  stand(): void {
    this.stopped++;
    if (this.tense && this.stopped === this.h.reels.length - 1) this.h.tense();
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
    const H = W.hand, c = this.hand;
    c.visible = true;
    c.position.set(H.x, this.mid + H.y);
    c.scale.set(H.k);
    this.pokes = this.h.acts.line({ repeat: -1 })
      .to(c, { x: H.toX, y: this.mid + H.toY, duration: H.inS, ease: ease.out })
      .to(c.scale, { x: H.k * H.press, y: H.k * H.press, duration: H.pressS })
      .add(() => this.ripple(H.pokeX, this.mid + H.toY))
      .to(c.scale, { x: H.k, y: H.k, duration: H.upS })
      .to(c, { x: H.awayX, y: this.mid + H.awayY, duration: H.awayS, ease: ease.inOut });
  }
  private hintOff(): void {
    if (!this.hinting) return;
    this.hinting = false;
    this.hide("hint");
    this.pokes?.kill();
    this.hand.visible = false;
  }
  private ringAt = 0;
  private ripple(x: number, y: number): void {
    const R = W.ring, g = this.rings[this.ringAt++ % R.n], A = this.h.acts;
    g.visible = true;
    g.position.set(x, y);
    A.fromTo(g.scale, { x: R.from, y: R.from }, { x: R.to, y: R.to, duration: R.s, ease: ease.out, overwrite: true });
    A.fromTo(g, { alpha: R.a }, { alpha: 0, duration: R.s, overwrite: true, onComplete: () => void (g.visible = false) });
  }
}

// Turbo's pictures (carnival salute, the owner's pick 2026-12-14). During the cruise the turbo button rises under the
// wheel once the camera has come in (ЖМИ! → ЕЩЁ! → ДАВАЙ!): taps squash it and fill its glitter charge, tap rings and
// sparks at the finger, hot light races over the glass. On the 18th tap: the button squashes (anticipation), swells and
// BURSTS with its word (owner 2026-12-15): a flash, a shock ring, shards of its glass, stars and glints; it is gone till
// the next spin. At the same hit: a flash in the wheel's heart, two shock rings, warm light over the screen, the wheel
// springs, confetti cannons fire from the bottom corners, fireworks burst over the wheel, ТУРБО! slams in on its winged
// plaque over the wheel's crown and leaves. While it runs, three kinds of particles and no more (owner 2026-12-15): the
// cannons' ribbons up the sides, fireworks behind the wheel at the top, sparks off the rim; a sun of rays behind the
// wheel. The bar is drawn over all of this light (the scene puts `meter` on top), so its word reads in every frame.
// When the turbo is over it cools: the cannons go, one thin ring leaves the wheel's heart.
// `night` (the secret room): the flash, the sun, the sweep, the edges and the hot light are dimmer and in the night's
// tone (turboLook.night), so the night wheel never burns out to white.
// It only draws what WheelState says; spin.ts decides. The salute around the wheel needs `place()` every frame (the
// home's game); a scene that does not call it gets the button, the word, the rings and the sparks.
import gsap from "gsap";
import { Container, Graphics, Sprite } from "pixi.js";
import { tex, warm, cool as coolGpu } from "../../core/assets";
import { settings } from "../../core/quality";
import { palette } from "../../design/tokens";
import { turboLook } from "../../design/parts/turbo";
import { spinLook } from "../../design/parts/spin";
import { t as tr } from "../../services/i18n";
import { Sticker } from "../../ui/pixi/sticker";
import { onFrame } from "../../core/loop";
import { glint, slam, surge } from "../../ui/pixi/letters";
import { repaint } from "../../fx/repaint";
import { glow as glowTex, ring as ringTex, rays as raysTex } from "../../fx/textures";
import { cannon, confetti, popper, salvo, sparks, Emitter } from "../../fx/particles";
import type { Step } from "../../core/ahead";
import { TurboButton, turboFrame } from "./turboButton";
import { ButtonBurst } from "./burst";
import { TapFx } from "./tapFx";
import { haptic } from "../../core/telegram";
import type { WheelState, WheelView } from "./view";
import type { Show } from "./fit";
const LK = turboLook.draw;

const T = turboLook;
const SA = T.salute;
const W: number = T.meter.w;
const WORDS = ["wheel.press", "wheel.more", "wheel.go"] as const;
const D2R = Math.PI / 180;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** the day turbo's dear pictures, a step each (core/ahead.ts): `new TurboFx()` then finds them */
export const turboAhead = (): Step[] => [() => void turboFrame(W), () => void raysTex("turboCorona", SA.corona.color, 1)];

/** The turbo of this wheel: the wheel springs at its hit and when it cools. Its `back` (rays and fireworks) goes under
 *  the wheel, its `edges` under the UI, its `streaks` into the wheel's root, its `screen` over everything: the scene
 *  puts them where they belong. */
export function wireTurbo(turbo: TurboFx, wheel: WheelView): void {
  turbo.onHit = () => wheel.press(turboLook.salute.press);
  turbo.onCool = () => wheel.press(turboLook.salute.cool.press);
}

/** `out`: 0 in its corner, 1 away under it */
interface Cannon { c: Container; body: Sprite; flash: Sprite; side: 1 | -1; recoil: { v: number }; out: { v: number } }

export class TurboFx {
  /** the meter, placed by the scene in its 390-wide stage */
  readonly meter = new Container({ label: "meter" });
  /** hot streaks over the glass: add it inside the wheel's root (wheel units). Each arc is drawn once (its radius, length,
   *  width and colour never change); a frame only turns it and sets its strength, no geometry is built while it races. */
  readonly streaks = new Container({ label: "turboStreaks" });
  private arcs: { g: Graphics; speed: number; phase: number }[] = [];
  /** tap rings, the cannons, the flashes: screen pixels, over the wheel and under the button */
  readonly screen = new Container({ label: "turboScreen" });
  /** the bar has burst in this spin (it is back for the next one) */
  private spent = false;
  /** behind the wheel: the sun of rays and the fireworks (screen pixels); a scene that wants them adds it under its wheel */
  readonly back = new Container({ label: "turboBack" });
  /** the screen's edges glowing with the stage: a scene that wants it adds it under its buttons (screen pixels) */
  get edges(): Container {
    return this.taps.edgeView;
  }
  /** the scene's hooks: the hit (spring the wheel) and the cool-down */
  onHit: (() => void) | null = null;
  onCool: (() => void) | null = null;
  private bar: TurboButton;
  private rings: { s: Sprite; a: number; v: number; k: number }[] = [];
  private word = new Container({ label: "turboWord" });
  /** the plaque's own size and how far it has risen: its place is the wheel's axis now */
  private plaque = { k: 1, rise: 0 };
  /** the checks (tests/e2e/spin-show.spec.ts): the bar is on the screen; it has burst in this spin */
  get state(): { visible: boolean; spent: boolean } {
    return { visible: this.meter.visible && this.meter.alpha > 0.5, spent: this.spent };
  }
  /** the winged plaque is on the screen (the scene hides its back arrow under it meanwhile) */
  get plaqueUp(): boolean {
    return this.word.visible;
  }
  private wordText: Sticker;
  private wings: Sprite[] = [];
  private wingT = -1;
  private wordLoop: gsap.core.Timeline | null = null;
  private S: WheelState | null = null;
  // the salute
  private at: { x: number; y: number; r: number } | null = null;
  private area: Show | null = null;
  /** the screen's size */
  private W = 0;
  private H = 0;
  private on = false;
  private turboT = 0;
  private almostDone = false;
  private mode = { a: 0 };
  private corona: Sprite;
  private backFx = new Emitter(true);
  private cores: Sprite[] = [];
  private cannons: Cannon[] = [];
  private flashC = new Sprite(glowTex());
  private flashS = new Sprite(glowTex());
  private bolt = new Container({ label: "energyBolt" });
  private nextShot = 0;
  private nextSide = 0;
  private nextFw = 0;
  private sparkAcc = 0;
  private fxE: Emitter | null = null;
  private taps: TapFx;
  private shards: ButtonBurst;
  /** the flash of the button's blast */
  private flashB = new Sprite(glowTex());
  private sweep = new Sprite(glowTex());
  private free: gsap.core.Tween | null = null;
  /** every tween and delayed call of one spin's turbo (made in its methods or their callbacks): killed together when
   *  the turbo is away or the scene goes, then a fresh one (a context keeps what it recorded) */
  private ctx = gsap.context(() => {});
  private stopWarm: () => void;

  constructor(private night = false) {
    this.taps = new TapFx(night);
    this.shards = new ButtonBurst(night);
    this.bar = new TurboButton(tr(WORDS[0]), W, night);
    // the button's other words are drawn ahead, one a frame, so no change of its word draws in the frame it shows
    const ahead = ([...WORDS.slice(1), "wheel.luck"] as const).map((k) => tr(k));
    this.stopWarm = onFrame(() => {
      const t = ahead.shift();
      if (t === undefined) this.stopWarm();
      else this.bar.prepare(t);
    });
    this.meter.addChild(this.bar);
    this.meter.alpha = 0;
    this.meter.visible = false;
    const K = T.streaks, colors = night ? T.night.streaks.colors : K.colors;
    for (let k = 0; k < K.count; k++) {
      const r = K.r0 + ((k * K.rPrime) % K.rSpan);
      const g = new Graphics()
        .arc(0, 0, r, 0, K.len + (k % 4) * K.lenStep)
        .stroke({ color: palette[colors[k % colors.length]], width: K.width + (k % 3) * K.widthStep, cap: "round" });
      g.blendMode = "add";
      this.arcs.push({ g, speed: K.speedBase + (k % 3) * K.speedStep, phase: k * K.golden });
    }
    this.streaks.addChild(...this.arcs.map((a) => a.g));
    this.streaks.eventMode = "none";
    this.streaks.visible = false;
    // the big word on its winged plaque
    const WD = SA.word;
    const plate = new Sprite(night ? repaint(WD.plate.art) : tex(WD.plate.art));
    plate.anchor.set(0.5);
    plate.scale.set(WD.plate.w / plate.texture.width);
    plate.y = WD.plate.y;
    // the picture is the left wing with its root on its right edge; the right wing is it turned over
    for (const side of [-1, 1]) {
      const w = new Sprite(tex(WD.wing.art));
      const k = WD.wing.w / w.texture.width;
      w.anchor.set(1, 0.5);
      w.scale.set(-side * k, k);
      w.position.set(side * WD.wing.x, WD.wing.y);
      this.wings.push(w);
    }
    this.wordText = new Sticker({ text: tr("wheel.turbo"), role: night ? "nightTurbo" : "big", fit: WD.text.fit, letters: true, hot: true, own: true });
    this.word.addChild(...this.wings, plate, this.wordText);
    this.word.visible = false;
    // the salute's pieces
    this.corona = new Sprite(night ? raysTex("turboCoronaNight", T.night.corona.color, 1) : raysTex("turboCorona", SA.corona.color, 1));
    this.corona.anchor.set(0.5);
    this.corona.blendMode = "add";
    this.corona.width = this.corona.height = SA.corona.size;
    this.corona.visible = false;
    for (let i = 0; i < SA.fireworks.first.length; i++) {
      const c = new Sprite(glowTex());
      c.anchor.set(0.5);
      c.blendMode = "add";
      c.visible = false;
      this.cores.push(c);
    }
    this.back.addChild(this.corona, ...this.cores, this.backFx);
    this.back.eventMode = "none";
    for (const side of [1, -1] as const) {
      const c = new Container({ label: "cannon" });
      const body = new Sprite(night ? repaint(SA.cannon.art) : tex(SA.cannon.art));
      body.anchor.set(0.5);
      body.scale.set((side * SA.cannon.w) / body.texture.width, SA.cannon.w / body.texture.width);
      const flash = new Sprite(glowTex());
      flash.anchor.set(0.5);
      flash.blendMode = "add";
      flash.alpha = 0;
      flash.width = flash.height = SA.cannon.flashSize;
      flash.position.set(side * SA.cannon.muzzle.x * SA.cannon.w, SA.cannon.muzzle.y * body.height);
      c.addChild(body, flash);
      c.visible = false;
      this.cannons.push({ c, body, flash, side, recoil: { v: 0 }, out: { v: 1 } });
    }
    for (const s of [this.flashC, this.flashS]) {
      s.anchor.set(0.5);
      s.blendMode = "add";
      s.visible = false;
      s.tint = palette[night ? T.night.flash.tint : SA.flash.tint];
    }
    const bg = new Sprite(glowTex());
    bg.anchor.set(0.5);
    bg.blendMode = "add";
    bg.width = bg.height = SA.bolt.size;
    const bs = new Sprite(tex("fx_streak"));
    bs.anchor.set(1, 0.5);
    bs.blendMode = "add";
    bs.width = SA.bolt.tail;
    bs.height = SA.bolt.streakH;
    this.bolt.addChild(bs, bg);
    this.bolt.visible = false;
    this.sweep.anchor.set(0.5);
    this.sweep.blendMode = "add";
    this.sweep.visible = false;
    this.flashB.anchor.set(0.5);
    this.flashB.blendMode = "add";
    this.flashB.visible = false;
    this.flashB.tint = palette[night ? SA.blast.night.flash : SA.blast.flash.tint];
    this.screen.addChild(this.taps.view, this.sweep, ...this.cannons.map((c) => c.c), this.flashS, this.flashC, this.flashB, this.bolt, this.shards);
    this.screen.eventMode = "none";
  }

  /** the salute's frame of reference: the wheel's centre and rim radius, the part of the screen it has (screen px). Everything of it is
   *  placed by these numbers in every frame, so a phone turned in the middle of a turbo has it in its new places */
  place(x: number, y: number, r: number, show: Show): void {
    this.area = show;
    if (this.at) {
      this.at.x = x;
      this.at.y = y;
      this.at.r = r;
    } else this.at = { x, y, r };
  }

  /** «УДАЧИ!» (old bar.js setBtn("УДАЧИ!", "off")): the bar stands dim while the wheel settles; `show` false: only the
   *  pictures go up (the spin's start: the bar itself comes once the camera is in, `show(true)`) */
  luck(show = true): void {
    this.ctx.add(() => {
      this.free?.kill();
      warm(this.gpu());
      if (!show) return;
      this.wordLoop?.kill();
      this.wordLoop = null;
      this.bar.say(tr("wheel.luck"));
      this.bar.setOff(true);
      if (!this.meter.visible) {
        this.meter.visible = true;
        gsap.fromTo(this.meter, { alpha: 0 }, { alpha: 1, ...T.meter.in, overwrite: true });
      }
      gsap.fromTo(this.bar.scale, { x: T.stage.pop.base, y: T.stage.pop.base }, { ...T.rest, duration: T.stage.pop.duration, ease: T.stage.pop.ease });
    });
  }

  /** the turbo's own pictures (its atlas sheet, the corona): on the GPU only around a turbo */
  private gpu() {
    return [tex(SA.cannon.art).source, this.corona.texture.source, ...this.bar.wordSources, ...[this.wordText.gpuSource].filter((s) => s !== null)];
  }
  private freeLater(): void {
    this.free?.kill();
    this.free = gsap.delayedCall(SA.cool.freeAfter, () => {
      if (this.on || this.meter.visible) return;
      coolGpu(this.gpu());
      this.ctx.kill();
      this.ctx = gsap.context(() => {});
    });
  }

  /** the meter comes up when cruise starts (ЖМИ!), goes when the spin is over */
  show(on: boolean): void {
    this.ctx.add(() => {
      if (on) {
        // the turbo may come: its pictures go up now, while the player only taps (not in the frame of ТУРБО!)
        this.free?.kill();
        warm(this.gpu());
        this.bar.setOff(false);
        this.bar.reset();
        this.almostDone = false;
        this.spent = false;
        // taps may have come before the bar did: it shows the stage they reached
        this.bar.say(tr(WORDS[Math.min(2, this.S?.stage ?? 0)]));
        this.meter.visible = true;
        gsap.fromTo(this.meter, { alpha: 0 }, { alpha: 1, ...T.meter.in, overwrite: true });
        // it rises inside the meter, whose place is the scene's
        gsap.fromTo(this.bar, { y: T.meter.riseFrom / this.meter.scale.y }, { y: 0, ...T.meter.in, overwrite: true });
        this.wordLoop?.kill();
        this.wordLoop = (this.S?.stage ?? 0) === 0 ? surge(this.bar.word) : null;
      } else {
        this.wordLoop?.kill();
        gsap.to(this.meter, { alpha: 0, ...T.meter.out, overwrite: true, onComplete: () => {
          this.meter.visible = false;
          this.freeLater();
        } });
        if (this.on) this.stopMode();
      }
    });
  }

  setStage(st: number): void {
    this.ctx.add(() => {
      if (st > 0) {
        if (this.meter.visible) this.taps.stageUp();
        haptic("spinStart");
      }
      // the ЖМИ! surge stops (at rest) once the word changes
      if (st > 0 && this.wordLoop) {
        this.wordLoop.progress(0).kill();
        this.wordLoop = null;
      }
      const w = this.bar.say(tr(WORDS[Math.min(2, st)]));
      gsap.fromTo(w, { y: w.y + T.button.stage.from }, { y: w.y, duration: T.button.stage.duration, ease: T.button.stage.ease });
      gsap.fromTo(this.bar.scale, { x: T.stage.pop.base + T.stage.pop.perStage * st, y: T.stage.pop.base + T.stage.pop.perStage * st }, { ...T.rest, duration: T.stage.pop.duration, ease: T.stage.pop.ease });
    });
  }

  /** a tap at (x, y) of the screen layer */
  tap(x: number, y: number, stage: number, fx: Emitter): void {
    this.ctx.add(() => {
      this.ring(x, y, T.tap.ring.k, T.tap.ring.v);
      // in the turbo a tap is only its ring: the salute is the show
      if (this.on) return;
      sparks(fx, x, y, T.tap.sparks.count + T.tap.sparks.countPerStage * stage, T.tap.sparks.size + T.tap.sparks.sizePerStage * stage);
      // the bar is not up yet (the camera is still coming in): the tap counts, nothing flies to it
      if (!this.meter.visible) return;
      this.taps.tap({ x, y }, this.bar.frontAt(), stage, () => this.bar.gulp());
      if (!this.almostDone && this.S && this.S.energy >= T.button.almost.at && this.S.energy < 1) {
        this.almostDone = true;
        this.bar.almost();
      } else if (!this.almostDone) this.bar.tap();
    });
  }

  /** the meter is full: TURBO! (the anticipation, the hit at SA.hitAt, the word on `wordHost`, which stands at the screen's corner; at
   *  (wx, wy) of it in a scene that does not place the salute) */
  burst(fx: Emitter, front: Emitter, screenW: number, wordHost: Container, wx: number, wy: number): void {
    this.ctx.add(() => {
      this.fxE = fx;
      this.front = front;
      this.wordLoop?.kill();
      this.wordLoop = null;
      this.on = true;
      this.turboT = 0;
      // the bar is not up yet (a very fast fill): it must be, to burst
      if (!this.meter.visible) {
        this.meter.visible = true;
        this.meter.alpha = 1;
      }
      this.spent = true;
      this.bar.explode(() => this.blast());
      const at = this.at;
      const tl = gsap.timeline();
      // the energy flies from the medallion into the wheel's heart
      if (at) {
        tl.call(() => {
          const p = this.bar.boltAt();
          this.bolt.visible = true;
          this.bolt.position.set(p.x, p.y);
          this.bolt.rotation = Math.atan2(at.y - p.y, at.x - p.x);
          gsap.to(this.bolt, { x: at.x, y: at.y, duration: SA.bolt.duration, ease: SA.bolt.ease, onComplete: () => void (this.bolt.visible = false) });
        }, [], SA.bolt.at);
      }
      // the hit
      tl.call(() => {
        const b = this.meter.getBounds();
        const cx = at ? at.x : b.x + b.width / 2, cy = at ? at.y : b.y + b.height / 2;
        this.onHit?.();
        haptic("land");
        if (at) this.sweepOnce();
        this.ring(cx, cy, SA.rings[0][0], SA.rings[0][1]);
        gsap.delayedCall(SA.ringLag, () => this.ring(cx, cy, SA.rings[1][0], SA.rings[1][1]));
        sparks(fx, cx, cy, T.burst.sparks.count, T.burst.sparks.size);
        const F = SA.flash, FA = this.night ? T.night.flash : F;
        this.flashC.visible = true;
        this.flashC.position.set(cx, cy);
        gsap.fromTo(this.flashC, { width: F.from, height: F.from, alpha: FA.alpha }, { width: F.to, height: F.to, alpha: 0, duration: F.duration, ease: F.ease, onComplete: () => void (this.flashC.visible = false) });
        if (at) {
          this.flashS.visible = true;
          gsap.fromTo(this.flashS, { alpha: FA.screen }, { alpha: 0, duration: F.screenOut, onComplete: () => void (this.flashS.visible = false) });
          this.startMode(front);
        } else confetti(front, screenW, cy - T.burst.confetti.above, T.burst.confetti.count);
      }, [], SA.hitAt);
      // the big word on its winged plaque: in, a bounce, a shine, then it leaves
      const w = this.word, WD = SA.word;
      tl.call(() => {
        wordHost.addChild(w);
        w.position.set(wx, wy);
        w.visible = true;
        this.wingT = 0;
        const [p0, p1, p2, p3] = WD.pop, q = this.plaque;
        q.k = p0.k;
        q.rise = 0;
        this.placeWord();
        const wt = gsap.timeline();
        wt.set(w, { alpha: p0.alpha, rotation: p0.rot * D2R })
          .to(w, { alpha: p1.alpha, rotation: p1.rot * D2R, duration: p1.duration, ease: p1.ease }, 0)
          .to(q, { k: p1.k, duration: p1.duration, ease: p1.ease }, 0)
          .to(w, { rotation: p2.rot * D2R, duration: p2.duration, ease: p2.ease }, p1.duration)
          .to(q, { k: p2.k, duration: p2.duration, ease: p2.ease }, p1.duration)
          .to(w, { rotation: p3.rot * D2R, duration: p3.duration, ease: p3.ease }, p1.duration + p2.duration)
          .to(q, { k: p3.k, duration: p3.duration, ease: p3.ease }, p1.duration + p2.duration);
        slam(this.wordText);
        gsap.delayedCall(WD.shineAt, () => void glint(this.wordText));
        gsap.delayedCall(WD.leaveAt, () => {
          // the button has burst: the plaque, the word's only place, goes up and out
          const L = WD.leave;
          gsap.to(w, { alpha: 0, duration: L.duration, ease: L.ease, onComplete: () => {
            w.visible = false;
            this.wingT = -1;
          } });
          gsap.to(q, { k: L.k, rise: L.rise, duration: L.duration, ease: L.ease });
        });
      }, [], WD.at);
    });
  }

  /** The plaque over the wheel's axis, as far to a side as it has to be to stand whole in the show's part of the screen, and never wider
   *  than that less its margins, even at the top of its bounce. */
  private placeWord(): void {
    const WD = SA.word, s = this.area, half = (WD.wing.x + WD.wing.w) * WD.pop[1].k;
    const fk = s ? Math.min(1, (s.w / 2 - WD.margin) / half) : 1;
    this.word.scale.set(this.plaque.k * fk);
    if (!s) return;
    const side = WD.margin + half * fk;
    this.word.position.set(Math.max(s.x + side, Math.min(s.x + s.w - side, s.mid)), s.h * WD.y - this.plaque.rise);
  }

  /** the button has burst: it is gone with its word; its flash, a shock ring and the spray of shards, stars and glints
   *  leave its face (the hit of the wheel is the same moment) */
  private blast(): void {
    const f = this.bar.faceBounds(), cx = f.x + f.w / 2, cy = f.y + f.h / 2, B = SA.blast;
    this.meter.visible = false;
    this.meter.alpha = 0;
    haptic("big");
    this.shards.blast(cx, cy, f.w / T.button.burst.swell.sx);
    // a popper of paper and gold stars out of the button itself
    if (this.front) popper(this.front, cx, cy, f.w * B.popper.spreadW, B.popper.n, this.night ? T.night.ribbons.map((c) => palette[c]) : undefined);
    this.ring(cx, cy, B.rings[0][0], B.rings[0][1]);
    gsap.delayedCall(B.ringLag, () => this.ring(cx, cy, B.rings[1][0], B.rings[1][1]));
    const F = B.flash, s = this.flashB;
    s.visible = true;
    s.position.set(cx, cy);
    gsap.fromTo(s, { width: f.w * F.from, height: F.h * F.from, alpha: this.night ? T.night.flash.alpha : F.alpha }, { width: f.w * F.w, height: F.h, alpha: 0, duration: F.duration, ease: F.ease, onComplete: () => void (s.visible = false) });
  }

  /** a band of light sweeps over the whole screen */
  private sweepOnce(): void {
    const w = this.W, h = this.H, SW = SA.sweep, s = this.sweep;
    s.visible = true;
    s.rotation = SW.tilt;
    s.width = SW.h;
    s.height = Math.hypot(w, h);
    s.alpha = this.night ? T.night.sweep : SW.alpha;
    gsap.fromTo(s, { x: -SW.h, y: h / 2 }, { x: w + SW.h, duration: SW.duration, ease: SW.ease, delay: SW.at, overwrite: true, onComplete: () => void (s.visible = false) });
  }

  /** the salute's run: the cannons come in and fire, the first fireworks, the corona */
  private startMode(front: Emitter): void {
    gsap.to(this.mode, { a: 1, ...SA.corona.in, overwrite: true });
    this.corona.visible = true;
    const C = SA.cannon;
    for (const cn of this.cannons) {
      cn.c.visible = true;
      gsap.fromTo(cn.out, { v: 1 }, { v: 0, ...C.slideIn, overwrite: true });
      this.placeCannon(cn);
      this.shoot(cn, front, C.first.n, C.first.power, C.slideIn.duration);
    }
    SA.fireworks.first.forEach(([fx, fy, dl], i) => gsap.delayedCall(dl, () => this.firework(fx, fy, i)));
    this.nextShot = SA.cannon.every;
    this.nextFw = rnd(SA.fireworks.every[0], SA.fireworks.every[1]);
    this.sparkAcc = 0;
    this.front = front;
  }
  private front: Emitter | null = null;
  /** in the bottom corner of its side, or on its way there from under it */
  private placeCannon(cn: Cannon): void {
    const C = SA.cannon, s = this.area, away = C.from * cn.out.v;
    if (s) cn.c.position.set((cn.side > 0 ? s.x + s.w * C.inX + C.w / 2 : s.x + s.w * (1 - C.inX) - C.w / 2) - cn.side * away, s.h * (1 - C.inY) - C.w / 2 + away);
  }

  /** one cannon fires (after `delay` s): recoil, a flash at the muzzle, a salvo of ribbons */
  private shoot(cn: Cannon, front: Emitter, n: number, power: number, delay = 0): void {
    const C = SA.cannon;
    gsap.delayedCall(delay, () => {
      const ang = cn.side > 0 ? C.angle : -Math.PI - C.angle;
      const m = cn.flash.getGlobalPosition();
      cannon(front, m.x, m.y, ang, n, power, this.night ? T.night.ribbons.map((c) => palette[c]) : undefined);
      gsap.fromTo(cn.recoil, { v: C.recoil }, { v: 0, ...C.recoilBack });
      gsap.fromTo(cn.flash, { alpha: 1 }, { alpha: 0, duration: C.flashOut });
    });
  }

  /** a firework behind the wheel, at these shares of the show's width (its middle on the wheel's axis) and height */
  private firework(u: number, v: number, i: number): void {
    const at = this.area!, x = at.mid + (u - 0.5) * at.w, y = at.h * v; // not-look: half
    const F = SA.fireworks, colors = this.night ? T.night.fireworks : F.colors;
    const col = palette[colors[Math.floor(Math.random() * colors.length)]];
    salvo(this.backFx, x, y, F.n, col);
    const c = this.cores[i % this.cores.length];
    c.visible = true;
    c.position.set(x, y);
    c.tint = col;
    gsap.fromTo(c, { width: F.core.size, height: F.core.size, alpha: F.core.alpha }, { alpha: 0, duration: F.core.duration, overwrite: true, onComplete: () => void (c.visible = false) });
  }

  /** the turbo is over: the cannons and the corona go, a ring leaves the wheel's heart (the button burst at the start) */
  private cool(): void {
    this.stopMode();
    const at = this.at;
    if (at) for (const [k, v] of [SA.cool.ring]) this.ring(at.x, at.y, k, v);
    this.onCool?.();
    this.freeLater();
  }
  private stopMode(): void {
    this.on = false;
    gsap.to(this.mode, { a: 0, ...SA.corona.out, overwrite: true, onComplete: () => void (this.corona.visible = false) });
    for (const cn of this.cannons) {
      if (!cn.c.visible) continue;
      gsap.to(cn.out, { v: 1, ...SA.cannon.out, overwrite: true, onComplete: () => void (cn.c.visible = false) });
    }
  }

  private ring(x: number, y: number, k: number, v: number): void {
    const s = new Sprite(ringTex());
    s.anchor.set(0.5);
    s.blendMode = "add";
    s.position.set(x, y);
    this.screen.addChild(s);
    this.rings.push({ s, a: 0, v, k });
  }

  /** every frame: t seconds, dt ms; w, h the screen (for a scene that does not place the salute) */
  update(S: WheelState, t: number, dt: number, w: number, h: number): void {
    this.ctx.add(() => {
      this.S = S;
      this.W = w;
      this.H = h;
      const d = dt / 1000;
      // the button: the charge
      if (this.on) this.turboT += d;
      // not while its meter is hidden: it flips `visible` on the button's parts, and each flip rebuilds the render list. The
      // meter comes in from alpha 0, so this runs before the button is seen
      if (this.meter.visible) this.bar.update(t, dt, { energy: S.energy, stage: S.stage });
      this.bar.x = S.stage >= 2 && !this.on ? T.fill.tremble.amp * Math.sin(t * T.fill.tremble.speed) : 0;
      // the turbo ends when the spin leaves it (spin.ts turns the lamps back from "turbo")
      if (this.on && this.turboT > SA.hitAt && S.lamps !== "turbo") this.cool();
      // the word's wings flap, calming down
      if (this.wingT >= 0) {
        this.wingT += d;
        const WG = SA.word.wing, a = WG.flap * Math.exp(-this.wingT * WG.flapFade) * Math.sin(this.wingT * WG.flapSpeed);
        this.wings[0].rotation = a;
        this.wings[1].rotation = -a;
        this.placeWord();
      }
      this.saluteFrame(S, t, d);
      this.taps.update(t, w, h, S.stage, this.on, (this.meter.visible || this.on) && S.spinning);
      this.shards.step(dt);
      // tap rings
      for (let i = this.rings.length - 1; i >= 0; i--) {
        const r = this.rings[i];
        r.a += r.v * d;
        if (r.a >= 1) {
          r.s.destroy();
          this.rings.splice(i, 1);
          continue;
        }
        r.s.width = r.s.height = (T.rings.base + r.a * T.rings.grow) * r.k * T.rings.half;
        r.s.alpha = (1 - r.a) * T.rings.alpha;
      }
      // heat: arcs of hot light racing over the glass (wheel units)
      this.streaks.visible = S.heat > LK.update.k1;
      if (this.streaks.visible) {
        const drift = T.streaks.drift * t, alpha = (this.night ? T.night.streaks.alpha : T.streaks.alpha) * S.heat;
        for (const a of this.arcs) {
          a.g.rotation = S.theta * a.speed + drift + a.phase;
          a.g.alpha = alpha;
        }
      }
    });
  }

  /** the salute while the turbo runs: cannon salvos, fireworks, sparks off the rim, the corona */
  private saluteFrame(S: WheelState, t: number, d: number): void {
    this.backFx.step(d * 1000);
    const at = this.at, ma = this.mode.a;
    for (const cn of this.cannons) {
      if (!cn.c.visible) continue;
      this.placeCannon(cn);
      const ang = cn.side > 0 ? SA.cannon.angle : -Math.PI - SA.cannon.angle;
      cn.body.position.set(-Math.cos(ang) * cn.recoil.v, -Math.sin(ang) * cn.recoil.v);
    }
    const show = this.area;
    if (!at || !show) return;
    // the flashes of the hit: in the wheel's heart and over the whole screen
    if (this.flashC.visible) this.flashC.position.set(at.x, at.y);
    if (this.flashS.visible) {
      this.flashS.position.set(this.W / 2, this.H / 2);
      this.flashS.width = this.flashS.height = Math.max(this.W, this.H) * 2;
    }
    // the corona behind the wheel
    if (this.corona.visible) {
      this.corona.position.set(at.x, at.y);
      this.corona.rotation = t * SA.corona.spin;
      this.corona.alpha = ma * (this.night ? T.night.corona.alpha : SA.corona.alpha) * (1 - SA.corona.pulse + SA.corona.pulse * Math.sin(t * SA.corona.pulseSpeed));
    }
    if (!this.on || this.turboT < SA.hitAt) return;
    // the cannons fire one side after the other; fireworks now and then
    const front = this.front;
    this.nextShot -= d;
    if (front && this.nextShot <= 0) {
      this.nextShot = SA.cannon.every;
      this.shoot(this.cannons[this.nextSide++ % 2], front, SA.cannon.again.n, SA.cannon.again.power);
    }
    this.nextFw -= d;
    if (this.nextFw <= 0) {
      this.nextFw = rnd(SA.fireworks.every[0], SA.fireworks.every[1]);
      const A = SA.fireworks.area;
      this.firework(rnd(A.x0, A.x1), rnd(A.y0, A.y1), Math.floor(Math.random() * this.cores.length));
    }
    // sparks off the rim along its turn (clockwise on the screen)
    const fx = this.fxE;
    if (!fx) return;
    const TG = SA.tangent;
    this.sparkAcc += d * TG.perSecond * settings().particles * Math.min(1, Math.abs(S.omega) / spinLook.base);
    while (this.sparkAcc >= 1) {
      this.sparkAcc--;
      const a = Math.random() * Math.PI * 2;
      const x = at.x + Math.cos(a) * at.r, y = at.y + Math.sin(a) * at.r;
      if (x < show.x || x > show.x + show.w || y < 0 || y > show.h) continue;
      const v = rnd(TG.speed, TG.speed + TG.speedSpan), ta = a + Math.PI / 2 + rnd(-TG.spread, TG.spread);
      fx.add({ art: "fx_glint", x, y, vx: Math.cos(ta) * v + Math.cos(a) * TG.radial, vy: Math.sin(ta) * v + Math.sin(a) * TG.radial, g: TG.g, size: rnd(TG.size, TG.size + TG.sizeSpan), life: TG.life });
    }
  }

  dispose(): void {
    this.ctx.kill();
    this.free?.kill();
    this.stopWarm();
    coolGpu(this.gpu());
    this.bar.dispose();
    this.taps.dispose();
    this.meter.destroy({ children: true, context: true });
    this.streaks.destroy({ children: true, context: true });
    this.screen.destroy({ children: true, context: true });
    this.back.destroy({ children: true, context: true });
    this.taps.edgeView.destroy({ children: true, context: true });
    this.word.destroy({ children: true, context: true });
  }
}

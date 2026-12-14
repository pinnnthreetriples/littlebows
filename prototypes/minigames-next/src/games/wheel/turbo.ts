// Turbo's pictures (old turbo.js, the #spin bar, fx canvas): the tap meter that rises under the wheel during cruise
// (ЖМИ! → ЕЩЁ! → ДАВАЙ!, a hot fill growing with the energy, trembling at the last stage), tap rings at the finger,
// hot light racing over the glass (heat), speed lines from the screen centre (warp), the burst and the word ТУРБО!.
// It only draws what WheelState says; spin.ts decides.
import gsap from "gsap";
import { Container, Graphics, Sprite } from "pixi.js";
import { tex } from "../../core/assets";
import { palette } from "../../design/tokens";
import { turboLook } from "../../design/parts/turbo";
import { t as tr } from "../../services/i18n";
import { LampButton } from "../../ui/pixi/lampButton";
import { Sticker } from "../../ui/pixi/sticker";
import { slam, surge } from "../../ui/pixi/letters";
import { ring as ringTex } from "../../fx/textures";
import { confetti, sparks, type Emitter } from "../../fx/particles";
import type { WheelState } from "./view";
const LK = turboLook.draw;

const T = turboLook;
const W: number = T.meter.w;
const WORDS = ["wheel.press", "wheel.more", "wheel.go"] as const;

export class TurboFx {
  /** the meter, placed by the scene in its 390-wide stage */
  readonly meter = new Container({ label: "meter" });
  /** hot streaks over the glass: add it inside the wheel's root (wheel units) */
  readonly streaks = new Graphics();
  /** speed lines and tap rings: screen pixels, on top */
  readonly screen = new Container({ label: "turboScreen" });
  private bar: LampButton;
  private fill = new Sprite(tex("bt_glass"));
  private lines = new Graphics();
  private rings: { s: Sprite; a: number; v: number; k: number }[] = [];
  private word: Sticker;
  private shown = 0;
  private wordLoop: gsap.core.Timeline | null = null;

  constructor() {
    this.bar = new LampButton(tr(WORDS[0]), W, { fit: T.meter.word.fit, tone: T.meter.word.tone });
    const gw = W * T.meter.fillW, gh = this.bar.h * T.meter.fillH;
    this.fill.anchor.set(0, 0.5);
    this.fill.blendMode = "add";
    this.fill.tint = palette.orange5;
    this.fill.height = gh;
    this.fill.position.set(-gw / 2, this.bar.h * (T.meter.fillTop + T.meter.fillH / 2) - this.bar.h / 2);
    this.bar.addChildAt(this.fill, T.meter.fillAt);
    this.meter.addChild(this.bar);
    this.meter.alpha = 0;
    this.meter.visible = false;
    this.streaks.blendMode = "add";
    this.lines.blendMode = "add";
    this.screen.addChild(this.lines);
    this.screen.eventMode = "none";
    this.word = new Sticker({ text: tr("wheel.turbo"), style: "btnGreen", tone: { size: T.burst.word.size, sw: T.burst.word.sw, depth: T.burst.word.depth }, fit: T.burst.word.fit, letters: true, hot: true });
    this.word.visible = false;
  }

  /** «УДАЧИ!» (old bar.js setBtn("УДАЧИ!", "off")): the bar stands dim while the wheel launches and while it settles */
  luck(): void {
    this.wordLoop?.kill();
    this.wordLoop = null;
    this.bar.word.text = tr("wheel.luck");
    this.bar.setOff(true);
    this.shown = 0;
    if (!this.meter.visible) {
      this.meter.visible = true;
      gsap.fromTo(this.meter, { alpha: 0 }, { alpha: 1, ...T.meter.in, overwrite: true });
    }
    gsap.fromTo(this.bar.scale, { x: T.stage.pop.base, y: T.stage.pop.base }, { ...T.rest, duration: T.stage.pop.duration, ease: T.stage.pop.ease });
  }

  /** the meter comes up when cruise starts (ЖМИ!), goes when the spin is over */
  show(on: boolean): void {
    if (on) {
      this.bar.setOff(false);
      this.setStage(0);
      this.meter.visible = true;
      gsap.fromTo(this.meter, { alpha: 0, y: this.meter.y + T.meter.riseFrom }, { alpha: 1, y: this.meter.y, ...T.meter.in, overwrite: true });
      this.wordLoop?.kill();
      this.wordLoop = surge(this.bar.word);
    } else {
      this.wordLoop?.kill();
      gsap.to(this.meter, { alpha: 0, ...T.meter.out, overwrite: true, onComplete: () => void (this.meter.visible = false) });
    }
    this.shown = on ? 1 : 0;
  }

  setStage(st: number): void {
    this.bar.word.text = tr(WORDS[Math.min(2, st)]);
    gsap.fromTo(this.bar.scale, { x: T.stage.pop.base + T.stage.pop.perStage * st, y: T.stage.pop.base + T.stage.pop.perStage * st }, { ...T.rest, duration: T.stage.pop.duration, ease: T.stage.pop.ease });
  }

  /** a tap at (x, y) of the screen layer */
  tap(x: number, y: number, stage: number, fx: Emitter): void {
    this.ring(x, y, T.tap.ring.k, T.tap.ring.v);
    sparks(fx, x, y, T.tap.sparks.count + T.tap.sparks.countPerStage * stage, T.tap.sparks.size + T.tap.sparks.sizePerStage * stage);
    gsap.fromTo(this.bar.scale, { x: T.tap.pop.base + T.tap.pop.perStage * stage, y: T.tap.pop.base + T.tap.pop.perStage * stage }, { ...T.rest, duration: T.tap.pop.duration, ease: T.tap.pop.ease, overwrite: true });
  }

  /** the meter is full: it bursts, TURBO! slams in at (x, y) of the scene's stage parent */
  burst(fx: Emitter, front: Emitter, screenW: number, wordHost: Container, wx: number, wy: number): void {
    const b = this.meter.getBounds();
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    for (const [k, v] of T.burst.rings) this.ring(cx, cy, k, v);
    sparks(fx, cx, cy, T.burst.sparks.count, T.burst.sparks.size);
    confetti(front, screenW, cy - T.burst.confetti.above, T.burst.confetti.count);
    this.show(false);
    const w = this.word;
    wordHost.addChild(w);
    w.position.set(wx, wy);
    w.visible = true;
    w.alpha = 1;
    w.scale.set(T.burst.word.rest);
    slam(w);
    // the word itself lands from big and clear (old turbo.js: .slamIn on .tword, besides its letters' slam)
    const SI = T.burst.word.slamIn;
    gsap.fromTo(w, { alpha: 0 }, { alpha: 1, duration: SI.duration, ease: SI.ease });
    gsap.fromTo(w.scale, { x: SI.from, y: SI.from }, { x: T.burst.word.rest, y: T.burst.word.rest, duration: SI.duration, ease: SI.ease });
    gsap.timeline()
      .to(w, { y: wy - T.burst.word.out.rise, alpha: 0, duration: T.burst.word.out.duration, ease: T.burst.word.out.ease }, T.burst.word.outAt)
      .to(w.scale, { x: T.burst.word.grow, y: T.burst.word.grow, duration: T.burst.word.out.duration, ease: T.burst.word.out.ease }, T.burst.word.outAt)
      .call(() => void (w.visible = false));
  }

  private ring(x: number, y: number, k: number, v: number): void {
    const s = new Sprite(ringTex());
    s.anchor.set(0.5);
    s.blendMode = "add";
    s.position.set(x, y);
    this.screen.addChild(s);
    this.rings.push({ s, a: 0, v, k });
  }

  /** every frame: t seconds, dt ms; cx, cy the screen centre for the speed lines */
  update(S: WheelState, t: number, dt: number, cx: number, cy: number, scr: number): void {
    const d = dt / 1000;
    // the meter's hot fill and its tremble at the last stage
    const gw = W * T.meter.fillW;
    this.fill.width = gw * (T.fill.base + T.fill.gain * S.energy);
    this.fill.alpha = this.shown * (T.fill.alpha.base + T.fill.alpha.gain * S.energy + T.fill.alpha.pulse * Math.sin(t * T.fill.alpha.speed));
    this.bar.x = S.stage >= 2 ? T.fill.tremble.amp * Math.sin(t * T.fill.tremble.speed) : 0;
    this.bar.update(t);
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
    // heat: 28 arcs of hot light racing over the glass (wheel units)
    const g = this.streaks;
    g.clear();
    if (S.heat > LK.update.k1) {
      const K = T.streaks;
      for (let k = 0; k < K.count; k++) {
        const r = K.r0 + ((k * K.rPrime) % K.rSpan);
        const a0 = S.theta * (K.speedBase + (k % 3) * K.speedStep) + K.drift * t + k * K.golden;
        const len = K.len + (k % 4) * K.lenStep;
        g.arc(0, 0, r, a0, a0 + len).stroke({ color: k % 2 ? palette.gold1 : palette.gold6, width: K.width + (k % 3) * K.widthStep, alpha: K.alpha * S.heat, cap: "round" });
      }
    }
    // warp: 52 speed lines out of the screen centre
    const L = this.lines;
    L.clear();
    if (S.warp > LK.update.k2) {
      const K = T.warp;
      for (let k = 0; k < K.count; k++) {
        const ph = (t * K.speed + k * K.phase) % 1;
        const a = k * K.golden;
        const r0 = (K.r0 + ph * ph * K.r0Reach) * scr, len = (K.len + K.lenReach * ph) * scr;
        const c = Math.cos(a), s = Math.sin(a);
        L.moveTo(cx + c * r0, cy + s * r0).lineTo(cx + c * (r0 + len), cy + s * (r0 + len))
          .stroke({ color: k % 2 ? palette.gold1 : palette.gold8, width: (K.width + (k % 4) * K.widthStep) * scr, alpha: S.warp * Math.sin(Math.PI * ph) * K.alpha });
      }
    }
  }

  dispose(): void {
    this.wordLoop?.kill();
    this.meter.destroy({ children: true, context: true });
    this.streaks.destroy();
    this.screen.destroy({ children: true, context: true });
    this.word.destroy();
  }
}

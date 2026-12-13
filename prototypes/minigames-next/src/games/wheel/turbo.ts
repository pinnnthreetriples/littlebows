// Turbo's pictures (old turbo.js, the #spin bar, fx canvas): the tap meter that rises under the wheel during cruise
// (ЖМИ! → ЕЩЁ! → ДАВАЙ!, a hot fill growing with the energy, trembling at the last stage), tap rings at the finger,
// hot light racing over the glass (heat), speed lines from the screen centre (warp), the burst and the word ТУРБО!.
// It only draws what WheelState says; spin.ts decides.
import gsap from "gsap";
import { Container, Graphics, Sprite } from "pixi.js";
import { tex } from "../../core/assets";
import { palette, ease } from "../../design/tokens";
import { t as tr } from "../../services/i18n";
import { LampButton } from "../../ui/pixi/lampButton";
import { Sticker } from "../../ui/pixi/sticker";
import { slam, surge } from "../../ui/pixi/letters";
import { ring as ringTex } from "../../fx/textures";
import { confetti, sparks, type Emitter } from "../../fx/particles";
import type { WheelState } from "./view";

const W = 300;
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
    this.bar = new LampButton(tr(WORDS[0]), W, { fit: W * 0.6 });
    const gw = W * 0.8786, gh = this.bar.h * 0.6973;
    this.fill.anchor.set(0, 0.5);
    this.fill.blendMode = "add";
    this.fill.tint = palette.orange5;
    this.fill.height = gh;
    this.fill.position.set(-gw / 2, this.bar.h * (0.1456 + 0.6973 / 2) - this.bar.h / 2);
    this.bar.addChildAt(this.fill, 3);
    this.meter.addChild(this.bar);
    this.meter.alpha = 0;
    this.meter.visible = false;
    this.streaks.blendMode = "add";
    this.lines.blendMode = "add";
    this.screen.addChild(this.lines);
    this.screen.eventMode = "none";
    this.word = new Sticker({ text: tr("wheel.turbo"), style: "btnGreen", tone: { size: 60, sw: 6, depth: 6 }, fit: 340, letters: true, hot: true });
    this.word.visible = false;
  }

  /** the meter comes up when cruise starts, goes when the wheel settles */
  show(on: boolean): void {
    if (on) {
      this.setStage(0);
      this.meter.visible = true;
      gsap.fromTo(this.meter, { alpha: 0, y: this.meter.y + 150 }, { alpha: 1, y: this.meter.y, duration: 0.5, ease: ease.pop, overwrite: true });
      this.wordLoop?.kill();
      this.wordLoop = surge(this.bar.word);
    } else {
      this.wordLoop?.kill();
      gsap.to(this.meter, { alpha: 0, duration: 0.3, overwrite: true, onComplete: () => void (this.meter.visible = false) });
    }
    this.shown = on ? 1 : 0;
  }

  setStage(st: number): void {
    this.bar.word.text = tr(WORDS[Math.min(2, st)]);
    gsap.fromTo(this.bar.scale, { x: 1.08 + 0.02 * st, y: 1.08 + 0.02 * st }, { x: 1, y: 1, duration: 0.2, ease: ease.out });
  }

  /** a tap at (x, y) of the screen layer */
  tap(x: number, y: number, stage: number, fx: Emitter): void {
    this.ring(x, y, 1.6, 2.6);
    sparks(fx, x, y, 6 + 2 * stage, 1 + 0.2 * stage);
    gsap.fromTo(this.bar.scale, { x: 1.06 + 0.02 * stage, y: 1.06 + 0.02 * stage }, { x: 1, y: 1, duration: 0.2, ease: ease.out, overwrite: true });
  }

  /** the meter is full: it bursts, TURBO! slams in at (x, y) of the scene's stage parent */
  burst(fx: Emitter, front: Emitter, screenW: number, wordHost: Container, wx: number, wy: number): void {
    const b = this.meter.getBounds();
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    for (const [k, v] of [[2.6, 1.7], [3.6, 1.45], [4.8, 1.25]]) this.ring(cx, cy, k, v);
    sparks(fx, cx, cy, 38, 2.2);
    confetti(front, screenW, cy - 200, 26);
    this.show(false);
    const w = this.word;
    wordHost.addChild(w);
    w.position.set(wx, wy);
    w.visible = true;
    w.alpha = 1;
    w.scale.set(1);
    slam(w);
    gsap.timeline()
      .to(w, { y: wy - 70, alpha: 0, duration: 0.45, ease: "power2.in" }, 1.35)
      .to(w.scale, { x: 1.3, y: 1.3, duration: 0.45, ease: "power2.in" }, 1.35)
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
    const gw = W * 0.8786;
    this.fill.width = gw * (0.14 + 0.86 * S.energy);
    this.fill.alpha = this.shown * (0.35 + 0.4 * S.energy + 0.15 * Math.sin(t * 14));
    this.bar.x = S.stage >= 2 ? 1.6 * Math.sin(t * 52) : 0;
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
      r.s.width = r.s.height = (40 + r.a * 150) * r.k * 0.5;
      r.s.alpha = (1 - r.a) * 0.9;
    }
    // heat: 28 arcs of hot light racing over the glass (wheel units)
    const g = this.streaks;
    g.clear();
    if (S.heat > 0.01) {
      for (let k = 0; k < 28; k++) {
        const r = 120 + ((k * 97) % 280);
        const a0 = S.theta * (1.3 + (k % 3) * 0.18) + 1.2 * t + k * 2.399;
        const len = 0.24 + (k % 4) * 0.08;
        g.arc(0, 0, r, a0, a0 + len).stroke({ color: k % 2 ? palette.gold1 : palette.gold6, width: 3 + (k % 3) * 1.8, alpha: 0.55 * S.heat, cap: "round" });
      }
    }
    // warp: 52 speed lines out of the screen centre
    const L = this.lines;
    L.clear();
    if (S.warp > 0.01) {
      for (let k = 0; k < 52; k++) {
        const ph = (t * 1.6 + k * 0.618) % 1;
        const a = k * 2.399;
        const r0 = (120 + ph * ph * 520) * scr, len = (50 + 230 * ph) * scr;
        const c = Math.cos(a), s = Math.sin(a);
        L.moveTo(cx + c * r0, cy + s * r0).lineTo(cx + c * (r0 + len), cy + s * (r0 + len))
          .stroke({ color: k % 2 ? palette.gold1 : palette.gold8, width: (2 + (k % 4) * 1.7) * scr, alpha: S.warp * Math.sin(Math.PI * ph) * 0.8 });
      }
    }
  }

  dispose(): void {
    this.wordLoop?.kill();
    this.meter.destroy({ children: true });
    this.streaks.destroy();
    this.screen.destroy({ children: true });
    this.word.destroy();
  }
}

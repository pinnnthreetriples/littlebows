// The slider (staking's term, owner 2026-12-19): the gold bar as its track, a star as its thumb in its own warm light,
// the values named under the track. The finger drags the star anywhere on the slider's height (a tap jumps there); the
// value snaps to its steps, each new step a light tick of the phone.
import { Container, type FederatedPointerEvent, Rectangle, Sprite } from "pixi.js";
import { sfx } from "../../core/sound";
import { haptic } from "../../core/telegram";
import { sheetsLook } from "../../design/parts/sheets";
import { soundLook } from "../../design/parts/sound";
import { stakingLook } from "../../design/parts/staking";
import { palette } from "../../design/tokens";
import { glow } from "../../fx/textures";
import { label, pic } from "../../ui/pixi/kit";
import { Bar } from "./parts";

const S = stakingLook.layout.sheet.slider, BH = sheetsLook.bar.h;

export interface Range { min: number; max: number; step: number }

export class Slider extends Container {
  private bar: Bar;
  private knob = new Container({ label: "knob" });
  private dragging = false;
  private value: number;
  /** the star's middle runs between the middles of the track's round ends: the first and the last value stand on the
   *  ends, and the gold fill always ends under the star */
  private x0: number;
  private x1: number;
  /** called with each new value the finger picks */
  onChange: ((v: number) => void) | null = null;

  constructor(w: number, private range: Range, value: number) {
    super({ label: "slider" });
    this.x0 = BH / 2;
    this.x1 = w - BH / 2;
    this.bar = new Bar(w);
    this.bar.y = -BH / 2;
    const light = new Sprite(glow());
    light.anchor.set(0.5);
    light.width = light.height = S.glow;
    light.tint = palette[S.glowTint];
    light.alpha = S.glowAlpha;
    light.blendMode = "add";
    this.knob.addChild(light, pic("rb_star", S.thumb));
    this.addChild(this.bar);
    for (const m of S.marks) {
      const t = label(String(m), "cap", { align: "center" });
      t.position.set(this.xOf(m), S.markY);
      this.addChild(t);
    }
    this.addChild(this.knob);
    // the marks' row takes taps too: a tap there lands on the nearest mark
    this.hitArea = new Rectangle(0, -S.h / 2, w, S.h / 2 + S.markY + S.markHit);
    this.eventMode = "static";
    this.cursor = "pointer";
    this.on("pointerdown", this.down);
    this.on("globalpointermove", this.move);
    this.on("pointerup", this.up);
    this.on("pointerupoutside", this.up);
    this.value = value;
    this.show();
  }

  get v(): number {
    return this.value;
  }

  tick(t: number): void {
    this.bar.tick(t);
  }

  private xOf(v: number): number {
    const { min, max } = this.range;
    return this.x0 + ((v - min) / (max - min)) * (this.x1 - this.x0);
  }

  private show(): void {
    this.knob.x = this.xOf(this.value);
    this.bar.fillTo(this.knob.x);
  }

  /** when it ticked last, ms */
  private said = 0;
  private pick(e: FederatedPointerEvent): void {
    const { min, max, step } = this.range, x = this.toLocal(e.global).x;
    const k = Math.min(1, Math.max(0, (x - this.x0) / (this.x1 - this.x0))), at = min + k * (max - min);
    const onMarks = !this.dragging && this.toLocal(e.global).y > S.h / 2;
    const v = onMarks ? S.marks.reduce((a, m) => (Math.abs(m - at) < Math.abs(a - at) ? m : a)) : Math.round(at / step) * step;
    if (v === this.value) return;
    this.value = v;
    this.show();
    haptic("tick");
    // (a quick finger passes many days: not every one is heard)
    if (e.timeStamp - this.said > soundLook.win.tick.every * 1000) {
      this.said = e.timeStamp;
      sfx("count", 0, 1, soundLook.slider.low + k * soundLook.slider.span);
    }
    this.onChange?.(v);
  }

  private down = (e: FederatedPointerEvent): void => {
    this.pick(e);
    this.dragging = true;
  };
  private move = (e: FederatedPointerEvent): void => {
    if (this.dragging) this.pick(e);
  };
  private up = (): void => {
    this.dragging = false;
  };
}

// The welcome window of the tutorial's first step: the stars on top, the ribbon with the greeting laid over the top edge of
// the gold panel, the big line, the words and the button. On a wide, low window it goes in two columns.
// The words are a list read point by point: one is lit, the round arrow leads to the next, the button comes with the last.
// It lays itself out for the screen it is given and shrinks to fit (never under its own minimum scale).
import gsap from "gsap";
import { Container } from "pixi.js";
import type { Arrange, Rect } from "../../core/layout";
import { openStarsRules } from "../../core/telegram";
import { stopTweens } from "../../core/tweens";
import { introLook } from "../../design/parts/intro";
import { uiLook } from "../../design/parts/ui";
import { panel, type Frame } from "../pixi/frames";
import { pic, pressable } from "../pixi/kit";
import { LampButton } from "../pixi/lampButton";
import { Ribbon } from "../pixi/ribbon";
import { isRtlText, letterSize, measure, Sticker } from "../pixi/sticker";
import { grey, TAU } from "../../fx/curves";
import { Stars } from "./stars";
import { Words } from "./words";

const V = introLook.welcome;
const RB = uiLook.ribbon;
/** the ribbon's band on its own box: where its middle and its bottom edge are */
const BAND_H = (RB.band.w * RB.band.texH) / RB.band.texW;
const BAND_END = RB.band.pad + BAND_H;
/** the whole ribbon box's width (band, margins and the tails' reach) */
const RIBBON_W = RB.band.x * 2 + RB.band.w;

export interface WelcomeText { title: string; big: string; body: string; go: string }

export class Welcome extends Container {
  readonly stars = new Stars();
  private ribbon: Ribbon;
  private frame: Frame | null = null;
  private body: Words;
  private button: LampButton;
  /** the arrow to the next point; its picture breathes inside it */
  private arrow = new Container({ label: "introArrow" });
  private arrowPic = new Container({ label: "arrowPic" });
  /** the window's own brightness while the list is read; it lifts with the last point */
  private lamp: { k: number } = { k: V.points.shade };
  /** the lit point of the list, from 0 */
  point = -1;
  private bigLines: Sticker[] = [];
  /** everything laid out at scale 1 sits in here; the window scales and centres it */
  private comp = new Container({ label: "welcomeComp" });
  private panelW = 0;
  private bottom = 0;

  constructor(private text: WelcomeText, onGo: () => void) {
    super({ label: "welcome" });
    this.ribbon = new Ribbon(text.title, "legend");
    this.body = new Words(text.body, openStarsRules);
    this.button = new LampButton(text.go, V.button.w, { onTap: onGo });
    const face = pic("bt_next", V.points.size);
    if (isRtlText(text.body)) face.scale.x *= -1;
    this.arrowPic.addChild(face);
    this.arrow.addChild(this.arrowPic);
    pressable(this.arrow, () => this.nextPoint());
    this.button.alpha = 0;
    this.button.visible = false;
    this.addChild(this.comp);
    this.nextPoint(0);
  }

  /** the window stands in the shade until the last point; the list and what leads on stay out of it */
  private shade(): void {
    const c = grey(this.lamp.k);
    this.ribbon.tint = this.stars.tint = c;
    if (this.frame) this.frame.tint = c;
    for (const l of this.bigLines) l.tint = c;
  }

  /** the next point of the list is lit; with the last one the button takes the arrow's place. The arrow answers every tap
   *  at once (owner 2026-12-22: a tap lost to a pause felt broken); the button when it has come, so a tap meant for the arrow
   *  does not close the window */
  private nextPoint(fade: number = V.points.fade): void {
    const P = V.points, last = ++this.point >= this.body.count - 1, go = this.button;
    this.body.focus(this.point, last ? 1 : P.rest, fade);
    if (!last) return;
    this.arrow.eventMode = go.eventMode = "none";
    go.visible = true;
    gsap.to(this.lamp, { k: 1, duration: fade, onUpdate: () => this.shade() });
    gsap.to(go, { alpha: 1, duration: fade, onComplete: () => void (go.eventMode = "static") });
    gsap.to(this.arrow, { alpha: 0, duration: fade, onComplete: () => void (this.arrow.visible = false) });
  }

  /** its motion stops (before it is destroyed) */
  still(): void {
    this.body.still();
    stopTweens(this.lamp, this.arrow, this.arrow.scale, this.button);
  }

  /** Lays the window out in `room` (in two columns on a split screen), scales and centres it. */
  fit(room: Rect, arrange: Arrange): void {
    const { w: availW, h: availH } = room, wide = arrange === "split";
    const comp = this.comp;
    // the greeting and the big line are main words: they never show under `mainPx` on the screen, so they grow past their share
    // when the window shrinks it (a narrow screen crops its cloth, never its words)
    // a window shrunk under its own size grows as wide as the screen lets it, so its words take fewer lines; a screen too
    // short for the whole window even at its smallest scale leaves out the stars over the ribbon, then the big line (the
    // list under it says the same)
    let rk: number = V.ribbon.k, bk = 1, s = 1;
    for (let drop = 0; ; drop++) {
      // Before dropping the headline, use the spare width of a low landscape window to wrap the list into fewer lines.
      let colW: number = wide ? V.colW : V.panelW;
      if (wide && drop) colW = Math.max(colW, (availW / V.minScale - V.colGap) / 2);
      let leftEnd = 0;
      rk = V.ribbon.k;
      bk = 1;
      for (let i = 0; i < V.fitPasses; i++) {
        leftEnd = this.compose(wide, rk, bk, drop, colW);
        s = Math.max(V.minScale, Math.min(1, availW / this.panelW, availH / this.bottom));
        if (!wide && s < 1) colW = Math.max(V.panelW, availW / s);
        rk = Math.max(V.ribbon.k, V.mainPx / (this.ribbon.title.style.size * s));
        bk = Math.max(1, V.mainPx / (letterSize("head") * s));
      }
      // In two columns dropping the headline cannot shorten the list on the right.
      if (this.bottom * s <= availH || drop === 2 || (wide && drop === 1 && leftEnd * s <= availH)) break;
    }
    comp.scale.set(s);
    // the composition is symmetric about x = 0 and runs from y = 0 to its bottom edge: its middle lands on the free room's
    comp.position.set(room.x + availW / 2, room.y + (availH - this.bottom * s) / 2);
  }

  /** the one line of the big words, broken into lines of at most `w` */
  private lines(w: number): string[] {
    const out: string[] = [];
    let cur = "";
    for (const word of this.text.big.split(/\s+/)) {
      const next = cur ? `${cur} ${word}` : word;
      if (cur && measure(next, "head") > w) {
        out.push(cur);
        cur = word;
      } else cur = next;
    }
    if (cur) out.push(cur);
    return out;
  }

  /** drop: 0 all of it, 1 without the stars, 2 also without the big line */
  private compose(wide: boolean, rk: number, bk: number, drop: number, colW: number): number {
    const comp = this.comp;
    comp.removeChildren();
    for (const l of this.bigLines) l.destroy({ children: true });
    this.bigLines = [];
    const innerW = colW - V.padX * 2;
    const xL = wide ? -(colW + V.colGap) / 2 : 0, xR = wide ? (colW + V.colGap) / 2 : 0;
    const panelW = wide ? colW * 2 + V.colGap : colW;
    this.panelW = panelW;
    const ribbonTop = drop ? 0 : V.stars.h - V.stars.overlap;
    this.stars.visible = !drop;
    // Without the stars, the ribbon can sit inside the left column. The list starts at the top of the right one.
    const panelTop = wide && drop ? 0 : ribbonTop + V.ribbon.panelDrop * rk;
    // left (or the only) column: stars, ribbon, the big words
    this.stars.position.set(xL, V.stars.h);
    this.ribbon.scale.set(rk);
    this.ribbon.position.set(xL - (RIBBON_W * rk) / 2, ribbonTop);
    let y = ribbonTop + BAND_END * rk + V.ribbon.below;
    const bigLines = (drop > 1 ? [] : this.lines(innerW / bk)).map((t, i) => {
      const st = new Sticker({ text: t, role: "head", fit: innerW / bk });
      st.scale.set(bk);
      st.position.set(xL, y + (i + 0.5) * V.big.line * bk);
      this.bigLines.push(st);
      return st;
    });
    const leftEnd = y + bigLines.length * V.big.line * bk;
    // right (or the same) column: the words, the button
    y = wide ? panelTop + V.padTop : leftEnd + (bigLines.length ? V.big.gap : 0);
    const text = this.body.layout(innerW);
    this.body.position.set(xR, y);
    y += text.h + V.body.gap;
    this.button.position.set(xR, y + this.button.h / 2);
    this.arrow.position.copyFrom(this.button.position);
    const rightEnd = y + this.button.h;
    const bottom = Math.max(wide ? leftEnd : 0, rightEnd) + V.padB;
    if (wide && drop) {
      const offset = (bottom - leftEnd) / 2;
      this.ribbon.y += offset;
      for (const line of bigLines) line.y += offset;
    }
    this.bottom = bottom;
    this.frame?.destroy({ children: true });
    this.frame = panel(panelW, bottom - panelTop);
    this.frame.position.set(-panelW / 2, panelTop);
    comp.addChild(this.frame, this.stars, this.ribbon, ...bigLines, this.body, this.button, this.arrow);
    this.shade();
    return leftEnd;
  }

  update(dt: number, t: number): void {
    this.stars.update(dt, t);
    this.ribbon.update(t);
    this.button.update(t);
    this.arrowPic.scale.set(1 + V.points.breath * Math.sin((t / V.points.period) * TAU)); // not-look: a breath around its own size
  }
}

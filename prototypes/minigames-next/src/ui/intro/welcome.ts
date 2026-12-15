// The welcome window of the tutorial's first step: the stars on top, the ribbon with the greeting laid over the top edge of
// the gold panel, the big line, the words, the button and a small «skip» link. On a wide, low window it goes in two columns.
// It lays itself out for the screen it is given and shrinks to fit (never under its own minimum scale).
import { Container, Graphics } from "pixi.js";
import { introLook } from "../../design/parts/intro";
import { palette } from "../../design/tokens";
import { uiLook } from "../../design/parts/ui";
import { panel, type Frame } from "../pixi/frames";
import { LampButton } from "../pixi/lampButton";
import { label, pressable, type Label } from "../pixi/kit";
import { Ribbon } from "../pixi/ribbon";
import { Sticker, measure } from "../pixi/sticker";
import { sticker as STYLES } from "../../design/catalog";
import { Stars } from "./stars";
import { Words } from "./words";

const V = introLook.welcome;
const RB = uiLook.ribbon;
/** the ribbon's band on its own box: where its middle and its bottom edge are */
const BAND_H = (RB.band.w * RB.band.texH) / RB.band.texW;
const BAND_END = RB.band.pad + BAND_H;
/** the whole ribbon box's width (band, margins and the tails' reach) */
const RIBBON_W = RB.band.x * 2 + RB.band.w;

export interface WelcomeText { title: string; big: string; body: string; go: string; skip: string }

export class Welcome extends Container {
  readonly stars = new Stars();
  private ribbon: Ribbon;
  private frame: Frame | null = null;
  private body: Words;
  private button: LampButton;
  private link = new Container({ label: "skip" });
  private linkText: Label;
  private linkLine = new Graphics();
  private bigLines: Sticker[] = [];
  /** everything laid out at scale 1 sits in here; the window scales and centres it */
  private comp = new Container({ label: "welcomeComp" });
  private panelW = 0;
  private bottom = 0;

  constructor(private text: WelcomeText, onGo: () => void, onSkip: () => void) {
    super({ label: "welcome" });
    this.ribbon = new Ribbon(text.title, "legend");
    this.body = new Words(text.body, { size: V.body.size, line: V.body.line, space: V.body.space, color: V.body.color, gold: V.body.color, shadow: V.body.shadow });
    this.button = new LampButton(text.go, V.button.w, { onTap: onGo, fit: V.button.w * V.button.fit, tone: { size: V.button.size, sw: V.button.sw, depth: V.button.depth } });
    this.linkText = label(text.skip, "bodyStrong", V.link.color, { size: V.link.size, shadow: V.link.shadow, align: "center" });
    this.link.addChild(this.linkLine, this.linkText);
    pressable(this.link, onSkip, { hit: { x: -V.link.hit.w / 2, y: -V.link.hit.h / 2, w: V.link.hit.w, h: V.link.hit.h } });
    this.addChild(this.comp);
  }

  /** Lays the window out for a `W` × `H` screen, between `top` and `bottom`, `m` from the sides; scales and centres it. */
  fit(W: number, top: number, bottom: number, m: number): void {
    const availW = W - m * 2, availH = bottom - top;
    const wide = availW > availH * V.wide;
    const comp = this.comp;
    // the ribbon's greeting is a main word: it never shows under `mainPx` on the screen, so the ribbon grows past its share
    // when the window shrinks it (a narrow screen crops its cloth, never its words)
    let rk: number = V.ribbon.k, s = 1;
    for (let i = 0; i < V.fitPasses; i++) {
      this.compose(wide, rk);
      s = Math.max(V.minScale, Math.min(1, availW / this.panelW, availH / this.bottom));
      rk = Math.max(V.ribbon.k, V.mainPx / (this.ribbon.title.style.size * s));
    }
    comp.scale.set(s);
    // the composition is symmetric about x = 0 and runs from y = 0 to its bottom edge: its middle lands on the free room's
    comp.position.set(W / 2, top + (availH - this.bottom * s) / 2);
  }

  /** the one line of the big words, broken into lines of at most `w` */
  private lines(w: number): string[] {
    const st = STYLES.gold, size = V.big.size, out: string[] = [];
    let cur = "";
    for (const word of this.text.big.split(/\s+/)) {
      const next = cur ? `${cur} ${word}` : word;
      if (cur && measure(next, size, st.track) > w) {
        out.push(cur);
        cur = word;
      } else cur = next;
    }
    if (cur) out.push(cur);
    return out;
  }

  private compose(wide: boolean, rk: number): void {
    const comp = this.comp;
    comp.removeChildren();
    for (const l of this.bigLines) l.destroy({ children: true });
    this.bigLines = [];
    const colW = wide ? V.colW : V.panelW;
    const innerW = colW - V.padX * 2;
    const xL = wide ? -(V.colW + V.colGap) / 2 : 0, xR = wide ? (V.colW + V.colGap) / 2 : 0;
    const panelW = wide ? V.colW * 2 + V.colGap : V.panelW;
    this.panelW = panelW;
    const ribbonTop = V.stars.h - V.stars.overlap;
    const panelTop = ribbonTop + V.ribbon.panelDrop * rk;
    // left (or the only) column: stars, ribbon, the big words
    this.stars.position.set(xL, V.stars.h);
    this.ribbon.scale.set(rk);
    this.ribbon.position.set(xL - (RIBBON_W * rk) / 2, ribbonTop);
    let y = ribbonTop + BAND_END * rk + V.ribbon.below;
    const bigLines = this.lines(innerW).map((t, i) => {
      const st = new Sticker({ text: t, style: "gold", tone: { size: V.big.size, sw: V.big.sw, depth: V.big.depth, track: V.big.track }, fit: innerW, letters: false });
      st.position.set(xL, y + (i + 0.5) * V.big.line);
      this.bigLines.push(st);
      return st;
    });
    const leftEnd = y + bigLines.length * V.big.line;
    // right (or the same) column: the words, the button, the link
    y = wide ? panelTop + V.padTop : leftEnd + V.big.gap;
    const text = this.body.layout(innerW);
    this.body.position.set(xR, y);
    y += text.h + V.body.gap;
    this.button.position.set(xR, y + this.button.h / 2);
    y += this.button.h + V.button.gap;
    const ly = y + V.link.size / 2;
    this.link.position.set(xR, ly);
    this.linkText.position.set(0, 0);
    const lw = this.linkText.textWidth;
    this.linkLine.clear().moveTo(-lw / 2, V.link.underlineDy).lineTo(lw / 2, V.link.underlineDy).stroke({ width: V.link.underline, color: palette[V.link.color] });
    const rightEnd = ly + V.link.size / 2 + V.link.underlineDy;
    const bottom = Math.max(wide ? leftEnd : 0, rightEnd) + V.padB;
    this.bottom = bottom;
    this.frame?.destroy({ children: true });
    this.frame = panel(panelW, bottom - panelTop);
    this.frame.position.set(-panelW / 2, panelTop);
    comp.addChild(this.frame, this.stars, this.ribbon, ...bigLines, this.body, this.button, this.link);
  }

  update(dt: number, t: number): void {
    this.stars.update(dt, t);
    this.ribbon.update(t);
    this.button.update(t);
  }
}

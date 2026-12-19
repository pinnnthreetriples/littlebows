// The welcome window of the tutorial's first step: the stars on top, the ribbon with the greeting laid over the top edge of
// the gold panel, the big line, the words and the button. On a wide, low window it goes in two columns.
// It lays itself out for the screen it is given and shrinks to fit (never under its own minimum scale).
import { Container } from "pixi.js";
import { openPage } from "../../core/telegram";
import { introLook } from "../../design/parts/intro";
import { uiLook } from "../../design/parts/ui";
import { panel, type Frame } from "../pixi/frames";
import { LampButton } from "../pixi/lampButton";
import { Ribbon } from "../pixi/ribbon";
import { letterSize, measure, Sticker } from "../pixi/sticker";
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

/** Telegram's own rules on the 21 days before earned Stars can be withdrawn (the link in the list's last point) */
export const STARS_RULES_URL = "https://telegram.org/tos/content-creator-rewards#4-1-balance";

export class Welcome extends Container {
  readonly stars = new Stars();
  private ribbon: Ribbon;
  private frame: Frame | null = null;
  private body: Words;
  private button: LampButton;
  private bigLines: Sticker[] = [];
  /** everything laid out at scale 1 sits in here; the window scales and centres it */
  private comp = new Container({ label: "welcomeComp" });
  private panelW = 0;
  private bottom = 0;

  constructor(private text: WelcomeText, onGo: () => void) {
    super({ label: "welcome" });
    this.ribbon = new Ribbon(text.title, "legend");
    this.body = new Words(text.body, () => openPage(STARS_RULES_URL));
    this.button = new LampButton(text.go, V.button.w, { onTap: onGo });
    this.addChild(this.comp);
  }

  /** Lays the window out for a `W` × `H` screen, between `top` and `bottom`, `m` from the sides; scales and centres it. */
  fit(W: number, top: number, bottom: number, m: number): void {
    const availW = W - m * 2, availH = bottom - top;
    const wide = availW > availH * V.wide;
    const comp = this.comp;
    // the greeting and the big line are main words: they never show under `mainPx` on the screen, so they grow past their share
    // when the window shrinks it (a narrow screen crops its cloth, never its words)
    // a window shrunk under its own size grows as wide as the screen lets it, so its words take fewer lines; a screen too
    // short for the whole window even at its smallest scale leaves out the stars over the ribbon, then the big line (the
    // list under it says the same)
    let rk: number = V.ribbon.k, bk = 1, s = 1;
    for (let drop = 0; ; drop++) {
      let colW: number = V.panelW;
      rk = V.ribbon.k;
      bk = 1;
      for (let i = 0; i < V.fitPasses; i++) {
        this.compose(wide, rk, bk, drop, colW);
        s = Math.max(V.minScale, Math.min(1, availW / this.panelW, availH / this.bottom));
        if (!wide && s < 1) colW = Math.max(V.panelW, availW / s);
        rk = Math.max(V.ribbon.k, V.mainPx / (this.ribbon.title.style.size * s));
        bk = Math.max(1, V.mainPx / (letterSize("head") * s));
      }
      if (this.bottom * s <= availH || drop === 2) break;
    }
    comp.scale.set(s);
    // the composition is symmetric about x = 0 and runs from y = 0 to its bottom edge: its middle lands on the free room's
    comp.position.set(W / 2, top + (availH - this.bottom * s) / 2);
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
  private compose(wide: boolean, rk: number, bk: number, drop: number, oneW: number): void {
    const comp = this.comp;
    comp.removeChildren();
    for (const l of this.bigLines) l.destroy({ children: true });
    this.bigLines = [];
    const colW = wide ? V.colW : oneW;
    const innerW = colW - V.padX * 2;
    const xL = wide ? -(V.colW + V.colGap) / 2 : 0, xR = wide ? (V.colW + V.colGap) / 2 : 0;
    const panelW = wide ? V.colW * 2 + V.colGap : oneW;
    this.panelW = panelW;
    const ribbonTop = drop ? 0 : V.stars.h - V.stars.overlap;
    this.stars.visible = !drop;
    const panelTop = ribbonTop + V.ribbon.panelDrop * rk;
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
    const rightEnd = y + this.button.h;
    const bottom = Math.max(wide ? leftEnd : 0, rightEnd) + V.padB;
    this.bottom = bottom;
    this.frame?.destroy({ children: true });
    this.frame = panel(panelW, bottom - panelTop);
    this.frame.position.set(-panelW / 2, panelTop);
    comp.addChild(this.frame, this.stars, this.ribbon, ...bigLines, this.body, this.button);
  }

  update(dt: number, t: number): void {
    this.stars.update(dt, t);
    this.ribbon.update(t);
    this.button.update(t);
  }
}

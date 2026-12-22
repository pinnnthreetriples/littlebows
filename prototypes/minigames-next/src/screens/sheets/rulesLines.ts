// The lines of a rules window: a picture that lives beside each text, a small line under them, the main button. «КАК ИГРАТЬ» of «Сапёр»
// (sapperRules.ts) and the secret room's «?» (roomRules.ts) are made of it. Its look: design/parts/sapper.ts `rules`.
import { Container, type TextureSource } from "pixi.js";
import { drawAhead } from "../../core/ahead";
import { openStarsRules } from "../../core/telegram";
import { layout } from "../../core/viewport";
import { sapperLook } from "../../design/parts/sapper";
import { sheetsLook } from "../../design/parts/sheets";
import { t as tr } from "../../services/i18n";
import { Words } from "../../ui/intro/words";
import { sourcesOf } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { Sheet } from "./base";

const R = sapperLook.rules;
/** a swing from −1 to 1 and back in `period` s */
export const wave = (t: number, period: number, lag = 0): number => Math.sin(((t + lag) / period) * Math.PI * 2);
export type Icon = { node: Container; tick(t: number): void };
export type RuleLine = readonly [make: () => Icon, key: Parameters<typeof tr>[0], vars?: Parameters<typeof tr>[1]];
/** the main button's width in a sheet on the screen as it is now */
export const ctaW = (): number => Sheet.ctaW(R.cta.w);

/** The window's lines, made once (by the scene, ahead) and shown by every sheet that opens while the scene stands. */
export class Rules {
  readonly rows: Container[] = [];
  private made: { row: Container; icon: Icon; words: Words }[] = [];
  private cost: Words | null = null;
  private cta: LampButton | null = null;
  /** what «ИГРАТЬ» does in the sheet that shows the lines now */
  onGo: (() => void) | null = null;
  /** the stand the lines are drawn on ahead (core/ahead.ts drawAhead) */
  private stand = new Container({ label: "rulesStand" });

  /** `lines`: a picture and a text (a key of the texts) each; `cost`: the small line under them; `go`: the button's words */
  constructor(private lines: readonly RuleLine[], private go: string, private costText = "") {}

  /** one line: its picture and its words (a link in them, «_правилам Telegram_», opens Telegram's rules on the 21 days) */
  line(i: number): void {
    if (this.made.length > i) return;
    const [make, key, vars] = this.lines[i], icon = make(), row = new Container({ label: "rulesRow" }), words = new Words(tr(key, vars), openStarsRules);
    row.addChild(icon.node, words);
    this.made.push({ row, icon, words });
    this.rows.push(row);
  }
  note(): void {
    if (this.costText && !this.cost) this.rows.push((this.cost = new Words(this.costText)));
  }
  button(): void {
    if (!this.cta) this.rows.push((this.cta = new LampButton(this.go, ctaW(), { onTap: () => this.onGo?.() })));
  }
  /** whatever of it is not made yet is made now, in one go */
  finish(): void {
    this.lines.forEach((_, i) => this.line(i));
    this.note();
    this.button();
  }
  get whole(): boolean {
    return !!this.cta;
  }

  /** Lays the lines out in the sheet `s` with the pictures and the room between the lines at `k` of their size; returns the panel's
   *  height. */
  private place(s: Sheet, k: number): number {
    const left = sheetsLook.layout.border, cw = s.inner, cx = s.bw / 2, rtl = layout().rtl, dir = rtl ? -1 : 1;
    const icon = R.icon * k, gap = R.gap * k, textW = cw - icon - gap, cost = this.cost, cta = this.cta!;
    let y = s.top;
    for (const { row, icon: ic, words } of this.made) {
      const size = words.layout(textW), h = Math.max(R.iconH * k, size.h);
      // the picture on the reading side, the words after it, both on the row's middle
      ic.node.scale.set(k);
      ic.node.position.set(rtl ? left + cw - icon / 2 : left + icon / 2, h / 2);
      const textStart = rtl ? left + cw - icon - gap : left + icon + gap;
      words.position.set(textStart + (dir * size.w) / 2, (h - size.h) / 2);
      row.y = y;
      y += h + R.row * k;
    }
    if (cost) {
      y += R.note * k;
      cost.position.set(cx, y);
      y += cost.layout(cw).h;
    }
    const ctop = y + R.cta.top;
    cta.position.set(cx, ctop + cta.h / 2);
    return ctop + cta.h + R.cta.bottom + sheetsLook.layout.border;
  }
  /** The lines in their places for the sheet `s` (the screen as it is now); returns the panel's height. A low screen (a phone on its
   *  side): the pictures and the gaps shrink until the window fits. */
  lay(s: Sheet): number {
    // the screen changed since the button was made (a phone turned): another one at the new width
    if (this.cta && this.cta.w !== ctaW()) {
      this.rows.pop();
      this.cta.destroy({ children: true });
      this.cta = null;
      this.button();
    }
    let k = 1, h = this.place(s, k);
    while (h > s.maxH && k > R.shrink.min) h = this.place(s, (k = Math.max(R.shrink.min, k - R.shrink.step)));
    // a sheet that closed while a line was still rising, or while the button was held, left them so
    for (const r of this.rows) r.alpha = 1;
    this.cta!.scale.set(1); // not-look: its own size, as it was made
    return h;
  }
  /** the pictures turn, the button's light passes (the sheet's frame calls it; nothing is made here) */
  tick = (t: number): void => {
    const lines = this.made;
    for (let i = 0; i < lines.length; i++) lines[i].icon.tick(t);
    this.cta?.update(t);
  };
  /** line `i` is drawn once, unseen: its first drawing in the sheet then makes nothing */
  draw(i: number): void {
    const r = this.rows[i];
    if (r && !r.parent) drawAhead(r, this.stand);
  }
  /** the pictures its lines draw (the scene keeps them on the graphics card) */
  sources(): TextureSource[] {
    const seen = new Set<TextureSource>();
    for (const r of this.rows) sourcesOf(r, seen);
    return [...seen];
  }
  destroy(): void {
    for (const r of this.rows) {
      r.removeFromParent();
      r.destroy({ children: true, context: true });
    }
    this.stand.destroy();
    this.rows.length = this.made.length = 0;
    this.cost = this.cta = null;
  }
}

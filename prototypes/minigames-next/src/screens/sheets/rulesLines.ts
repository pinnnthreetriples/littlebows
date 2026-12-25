// The lines of a rules window: a picture that lives beside each text, a small line under them, the main button. «КАК ИГРАТЬ» of «Сапёр»
// (sapperRules.ts) and the secret room's «?» (roomRules.ts) are made of it. Its look: design/parts/sapper.ts `rules`.
import { Container, type TextureSource } from "pixi.js";
import { drawAhead, type Step } from "../../core/ahead";
import { warm } from "../../core/assets";
import { openStarsRules } from "../../core/telegram";
import { layout } from "../../core/viewport";
import type { RibbonTone } from "../../design/catalog";
import { homeLook } from "../../design/parts/home";
import { sapperLook } from "../../design/parts/sapper";
import { sheetsLook } from "../../design/parts/sheets";
import { t as tr } from "../../services/i18n";
import { Words, wordsOf } from "../../ui/intro/words";
import { sharpPic, sourcesOf, warmWord } from "../../ui/pixi/kit";
import { lampBakes, LampButton } from "../../ui/pixi/lampButton";
import { Sheet } from "./base";

const R = sapperLook.rules;
/** a swing from −1 to 1 and back in `period` s */
export const wave = (t: number, period: number, lag = 0): number => Math.sin(((t + lag) / period) * Math.PI * 2);
export type Icon = { node: Container; tick(t: number): void };
export type RuleLine = readonly [make: () => Icon, key: Parameters<typeof tr>[0] | (() => string), vars?: Parameters<typeof tr>[1]];
/** a line's words: a key of the texts, or a scene's own (its texts come with it) */
const said = ([, key, vars]: RuleLine): string => (typeof key === "function" ? key() : tr(key, vars));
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
    const [make] = this.lines[i], icon = make(), row = new Container({ label: "rulesRow" }), words = new Words(said(this.lines[i]), openStarsRules);
    row.addChild(icon.node, words);
    this.made.push({ row, icon, words });
    this.rows.push(row);
  }
  note(): void {
    if (this.costText && !this.cost) this.rows.push((this.cost = new Words(this.costText)));
  }
  button(): LampButton {
    if (!this.cta) this.rows.push((this.cta = new LampButton(this.go, ctaW(), { onTap: () => this.onGo?.() })));
    return this.cta;
  }
  /** the picture and the words of each line */
  get parts(): { icon: Container; words: Container }[] {
    return this.made.map(({ icon, words }) => ({ icon: icon.node, words }));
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

  /** Lays the lines out in the sheet `s` with the pictures (or without them) and the room between the lines at `k` of their size;
   *  returns the panel's height. */
  private place(s: Sheet, k: number, pictures: boolean): number {
    const left = sheetsLook.layout.border, cw = s.inner, cx = s.bw / 2, rtl = layout().rtl, dir = rtl ? -1 : 1;
    const pk = pictures ? k : 0, icon = R.icon * pk, gap = R.gap * pk, textW = cw - icon - gap, cost = this.cost, cta = this.cta!;
    // without the pictures the words begin at the panel's side, where the ribbon's tail hangs: under it, however low the screen
    let y = pictures ? s.top : Math.max(s.top, left + sheetsLook.layout.padTop);
    for (const { row, icon: ic, words } of this.made) {
      const size = words.layout(textW), h = Math.max(R.iconH * pk, size.h);
      // the picture on the reading side, the words after it, both on the row's middle
      ic.node.visible = pictures;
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
  /** The largest pictures and gaps the window fits the screen with, else the smallest; returns the panel's height. */
  private shrink(s: Sheet, pictures: boolean): number {
    let k = 1, h = this.place(s, k, pictures);
    while (h > s.maxH && k > R.shrink.min) h = this.place(s, (k = Math.max(R.shrink.min, k - R.shrink.step)), pictures);
    return h;
  }
  /** The lines in their places for the sheet `s` (the screen as it is now); returns the panel's height. A low screen (a phone on its
   *  side): the pictures and the gaps shrink until the window fits. Where the smallest are not enough (the words take a line more than
   *  the window has: a narrow phone, a longer language) the pictures go, if in their room too the words are few enough lines: the cross
   *  and the title stay on the screen. */
  lay(s: Sheet): number {
    // the screen changed since the button was made (a phone turned): another one at the new width
    if (this.cta && this.cta.w !== ctaW()) {
      this.rows.pop();
      this.cta.destroy({ children: true });
      this.cta = null;
      this.button();
    }
    let h = this.shrink(s, true);
    if (h > s.maxH && (h = this.shrink(s, false)) > s.maxH) h = this.shrink(s, true);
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

export interface RulesOpts {
  title: () => string;
  tone: RibbonTone;
  lines: () => readonly RuleLine[];
  /** the main button's words */
  go: () => string;
  /** the small line under the rules */
  cost?: () => string;
  /** what else the window shows later (a second page), made ahead in steps; `inner`: the panel's inside */
  more?: (inner: number) => Step[];
  /** it moves in its own way (else its lines rise as every sheet's do), and falls so */
  moves?: (s: Sheet, lines: { icon: Container; words: Container }[], cta: Container) => void;
  fall?: string;
}
/** A rules window that is made ahead, in small steps, and kept for all its openings while its scene stands. */
export class RulesWindow {
  private kept: Rules | null = null;
  /** the pictures the sheet's frame draws (its ribbon, panel and cross), as the last dry sheet had them */
  private frame: TextureSource[] = [];
  constructor(private o: RulesOpts) {}

  private make(): Rules {
    return new Rules(this.o.lines(), this.o.go(), this.o.cost?.());
  }
  /** The letters of the window's words and its baked pictures, a small step each, put at the end of the queue `q`: they need no picture
   *  of the game itself, so the home can make them while it rests (screens/atRest.ts), and the scene only what is still missing (the
   *  scene's own «?» button is one of the pictures). */
  letters(q: Step[]): void {
    const { title, tone, lines, cost, more } = this.o, texts = lines().map(said);
    if (cost) texts.push(cost());
    for (const text of texts) for (const w of wordsOf(text)) for (const p of w.pieces) q.push(() => warmWord(p.gold || p.link ? "hot" : "text", p.text));
    // a sheet that is never shown: its ribbon's letters are drawn with it, its frame's pictures a step each, then the button's
    q.push(() => {
      const dry = Sheet.dry({ title: title(), tone });
      q.unshift(...dry.frameSteps(), ...lampBakes(ctaW()), () => void sharpPic("cx_base", homeLook.starsChip.h).destroy(), ...(more?.(dry.inner) ?? []), () => {
        this.frame = dry.frameSources();
        dry.drop();
      });
    });
  }
  /** The whole window in steps, put at the end of the queue `q` (the scene runs them as it comes in): the letters and the baked pictures
   *  the home has not made, then the lines one by one, each drawn once unseen. */
  ahead(q: Step[]): void {
    this.kept?.destroy();
    const r = (this.kept = this.make()), n = this.o.lines().length;
    this.letters(q);
    for (let i = 0; i < n; i++) q.push(() => r.line(i), () => r.draw(i));
    if (this.o.cost) q.push(() => r.note(), () => r.draw(n));
    q.push(() => void r.button(), () => r.draw(r.rows.length - 1));
    // what the lines draw is on the graphics card before the sheet shows them, a picture a step
    q.push(() => q.unshift(...this.sources().map((s) => () => warm([s]))));
  }
  /** the pictures the made window draws: the scene keeps them on the graphics card (core/assets.ts park) */
  sources(): TextureSource[] {
    return [...(this.kept?.sources() ?? []), ...this.frame];
  }
  /** The scene goes: the lines go with it (their pictures are the scene's). */
  drop(): void {
    this.kept?.destroy();
    this.kept = null;
  }
  /** `go`: what the main button does; `shown`: the window is before the player */
  async open(bundles: string[], go: (s: Sheet) => void, shown?: () => void): Promise<void> {
    const s = await Sheet.open({ title: this.o.title(), tone: this.o.tone, bundles, fall: this.o.fall });
    // the scene made the lines ahead; opened without it (or before it had the time), they are made here, in one go
    const r = (this.kept ??= this.make());
    r.finish();
    r.onGo = () => go(s);
    const h = r.lay(s);
    s.content.addChild(...r.rows);
    s.keep(...r.rows);
    s.tick(r.tick);
    s.present(h, this.o.moves ? [] : r.rows);
    this.o.moves?.(s, r.parts, r.button());
    shown?.();
    await s.done;
  }
}

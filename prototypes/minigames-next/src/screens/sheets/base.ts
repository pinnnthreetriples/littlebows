// The sheet base (old ds sheet.css + funnel kit.js sheet()): a dim, a panel that rises from the bottom, the ribbon title
// (with its tone) on the panel's top edge; in its corner a round cross, only where Telegram has no Back (ui/pixi/back.ts). Pixi, on its own layer above every scene. One
// sheet at a time; Back, Escape, the cross and a tap on the dim close it.
import gsap from "gsap";
import { BitmapFontManager, BitmapText, Container, Graphics, type TextureSource } from "pixi.js";
import { drawAhead, type Step } from "../../core/ahead";
import { app } from "../../core/app";
import { acquire, release, warm } from "../../core/assets";
import { keepDrawn, onFrame, stir } from "../../core/loop";
import { overDom } from "../../core/overDom";
import { popOverlay, pushOverlay } from "../../core/nav";
import { accent, sfx } from "../../core/sound";
import { haptic } from "../../core/telegram";
import { layout, onLayout } from "../../core/viewport";
import { stopTweens } from "../../core/tweens";
import type { RibbonTone } from "../../design/catalog";
import { sheetsLook } from "../../design/parts/sheets";
import { ease, grid, palette, time, touch, z } from "../../design/tokens";
import { D2R, keyframesInto } from "../../fx/curves";
import { DigitClock } from "../../ui/pixi/clock";
import { Frame, panel, plate } from "../../ui/pixi/frames";
import { type CloseCross, crossSteps, ownCross } from "../../ui/pixi/back";
import { screenHit } from "../../ui/pixi/hit";
import { label, pressable, sourcesOf } from "../../ui/pixi/kit";
import { notice } from "../../ui/notice";
import { Ribbon } from "../../ui/pixi/ribbon";

const K = sheetsLook, LY = K.layout, M = K.motion;
let host: Container | null = null;
let current: Sheet | null = null;
let seq = 0;
/** the cross's turn and size at a moment (written every frame, never made anew) */
const FLIP = [0, 1];

/** the tweens of a part and of everything in it end before it is destroyed (a tween that writes to a destroyed part throws on every frame, and the whole game's clock stops with it).
 *  One object at a time: `killTweensOf([a, b])` leaves a tween of `a` alone that has not begun yet, and it begins later. An error in its
 *  first frame then switches off every later `tl.call` and `delayedCall` of the page (GSAP never clears its `_reverting`): the
 *  way home from the secret room never ended (2026-12-23). */
export function stopTree(c: Container): void {
  gsap.killTweensOf(c);
  gsap.killTweensOf(c.scale);
  for (const k of c.children) stopTree(k as Container);
}

/** The last steps of a sheet made ahead (sheets/spare.ts), its lines on it: its frame's pieces are made, it is drawn once where nobody sees it,
 *  its pictures go to the graphics card. */
export function aheadOf(dry: Sheet): Step[] {
  const stand = new Container({ label: "sheetStand" });
  return [
    ...dry.frameSteps(),
    () => drawAhead(dry.content, stand),
    () => warm(dry.frameSources()),
    () => stand.destroy(),
  ];
}

/** A page in the panel over the sheet's lines, or over the page before it: `under` is the height the panel comes back to. The page has a ribbon
 *  of its own: one laid again with new words drifts along its band. */
interface Page { node: Container; ribbon: Ribbon; id: string; under: number; tick?: (t: number) => void }

/** the panel has just become another height for another page: its pieces, for who moves them; `back`: it is the page before again */
export interface Turned { back: boolean; from: number; to: number; body: Frame; ribbon: Container; cross: Container | null }

export interface SheetOpts {
  title: string;
  tone: RibbonTone;
  /** a home sheet (gap 12, dim .72) rather than a funnel one (gap 10, dim .74) */
  home?: boolean;
  /** how dark the screen behind is, instead of the two above */
  dim?: number;
  /** picture bundles the sheet needs besides the ribbon's (released when it closes) */
  bundles?: string[];
  /** The red ribbon and the rest of this sheet use only core and the named bundles. */
  coreRibbon?: boolean;
  /** how it falls when it closes, if not as every sheet does */
  fall?: string;
}

const sheetBundles = (o: SheetOpts): string[] => o.coreRibbon ? o.bundles ?? [] : ["win", ...(o.bundles ?? [])];

export class Sheet {
  /** the panel's width; the content is laid out inside the border */
  readonly bw: number;
  /** the lines of the sheet: its origin is the panel's top-left */
  readonly content = new Container({ label: "sheetContent" });
  readonly done: Promise<void>;
  readonly gap: number;
  /** where the first line starts (the panel's border and the room above the line) */
  readonly top: number;
  private finish!: () => void;
  private root = new Container({ label: "sheet" });
  private dim = new Graphics();
  private box = new Container({ label: "sheetBox" });
  private ribbon: Ribbon;
  /** none where Telegram's Back closes the sheet (ui/pixi/back.ts) */
  private cross: CloseCross | null = null;
  private ticks: ((t: number) => void)[] = [];
  private loops: gsap.core.Animation[] = [];
  private stops: (() => void)[] = [];
  private h = 0;
  private body: Frame | null = null;
  private errAt = 0;
  private errBelow: Container[] = [];
  private errBox: Container | null = null;
  private errShift = 0;
  /** the pages shown in the same panel (the pay window, then its confirmation), the one seen last */
  private pages: Page[] = [];
  /** told of every turn of the page, in the frame it is made */
  onTurn: ((t: Turned) => void) | null = null;
  private fall: string;
  readonly tone: RibbonTone;
  private restY = 0;
  private lifted = 0;
  private closed = false;
  private dimA: number;
  /** a screen narrower than the grid's narrow mark: the sheet keeps the grid's narrow margin, its buttons stay inside it */
  private narrow: boolean;
  /** the ribbon's size: its own, less where the screen is narrower than the ribbon with its tails */
  private rk: number;
  private bundles: string[];
  private kept: Container[] = [];

  /** the panel's width on the screen as it is now, and whether the screen is a narrow one */
  static fit(): { bw: number; narrow: boolean } {
    const l = layout(), narrow = l.widthClass === "narrow";
    return { narrow, bw: Math.min(l.zone.w, LY.maxW) - (narrow ? grid.marginNarrow : LY.side) * 2 };
  }
  /** the screen a sheet kept between its openings was made for (a part of its key) */
  static screen(): string {
    const { width, height, zone } = layout();
    return `${width}x${height}:${zone.w}x${zone.h}`;
  }
  /** `ctaW` of a sheet opened on the screen as it is now (for a button made ahead of its sheet) */
  static ctaW(w: number): number {
    const f = Sheet.fit();
    return f.narrow ? Math.min(w, f.bw - LY.border * 2) : w;
  }

  private constructor(o: SheetOpts, private id: string, private turn = seq) {
    const l = layout(), f = Sheet.fit();
    this.narrow = f.narrow;
    this.bw = f.bw;
    this.rk = Math.min(LY.ribbon.scale, (l.zone.w - LY.ribbon.side * 2) / LY.ribbon.w);
    const tight = l.height < LY.tight.under;
    this.gap = tight ? LY.tight.gap : o.home ? LY.gap.home : LY.gap.funnel;
    this.top = LY.border + (tight ? LY.tight.padTop : LY.padTop);
    this.dimA = o.dim ?? (o.home ? LY.dim.home : LY.dim.funnel);
    this.bundles = sheetBundles(o);
    this.done = new Promise<void>((r) => (this.finish = r));
    this.ribbon = new Ribbon(o.title, o.tone);
    this.tone = o.tone;
    this.fall = o.fall ?? ease.in;
  }

  /** Loads what the sheet draws, then builds it (the caller fills `content` and calls `present`). */
  static async open(o: SheetOpts): Promise<Sheet> {
    current?.close();
    const turn = ++seq, id = `sheet-${turn}`;
    await Promise.all(sheetBundles(o).map((b) => acquire(b, id, undefined, true)));
    return new Sheet(o, id, turn);
  }

  /** A sheet that is not shown, to draw its lines ahead of time: the pieces they are made of stay made, or `wake` opens it as it is. */
  static dry(o: SheetOpts): Sheet {
    return new Sheet(o, "dry");
  }
  /** A dry sheet becomes the one that opens now: what `open` does, with nothing to build (the caller calls `present`). */
  async wake(): Promise<void> {
    current?.close();
    this.turn = ++seq;
    this.id = `sheet-${this.turn}`;
    await Promise.all(this.bundles.map((b) => acquire(b, this.id, undefined, true)));
  }
  /** The sheet's frame pieces drawn ahead of the sheet: the panel's gold border and the cross (pictures drawn once at their size
   *  by smooth(), kept: the sheet finds them made, and its opening draws and sends nothing of them). */
  warmFrame(): void {
    for (const step of this.frameSteps()) step();
  }
  /** the same, a picture a step (core/ahead.ts) */
  frameSteps(): (() => void)[] {
    return [
      ...crossSteps(LY.close.size, LY.close.inner),
      () => panel(this.bw, 40, LY.border).destroy({ children: true }), // not-look: any height, the pieces are cut for the border alone
    ];
  }
  /** The pictures the sheet's own frame draws: its ribbon with the title's letters, the panel, the cross. Whoever makes a sheet ahead
   *  (a dry one) sends them to the graphics card ahead too, and a scene that parks what it does not draw keeps them
   *  (core/assets.ts park): else the sheet's first frame sends them there, 10–40 ms on a slow phone. */
  frameSources(): TextureSource[] {
    const seen = new Set<TextureSource>();
    const cross = ownCross(LY.close.size, LY.close.inner, "sheetClose"), made = [...(cross ? [cross] : []), panel(this.bw, 40, LY.border)]; // not-look: any height
    for (const m of [this.ribbon, ...made]) sourcesOf(m, seen);
    for (const m of made) m.destroy({ children: true });
    return [...seen];
  }
  /** Lines that were made ahead and outlive the sheet (core/ahead.ts): when it closes they are taken out of it, not destroyed, and
   *  their owner shows them again in the next one. */
  keep(...nodes: Container[]): void {
    this.kept.push(...nodes);
  }
  /** The letters of its words, one step for each line of letters: a letter page is drawn with the first frame that shows a new letter
   *  (with its pairs: 20–90 ms), and a dry sheet is never shown. */
  glyphSteps(): (() => void)[] {
    const out: (() => void)[] = [];
    const walk = (c: Container): void => {
      if (c instanceof BitmapText) {
        const t = c;
        out.push(() => void BitmapFontManager.getFont(t.text, t.style));
      }
      // a clock's cell shows every digit in turn: all of them are drawn ahead, not each in the second it first shows
      if (c instanceof DigitClock) out.push(...c.warmSteps());
      for (const k of c.children) walk(k as Container);
    };
    walk(this.content);
    return out;
  }
  /** The pictures its lines draw, one step for each (a picture goes to the graphics card with the first frame that draws it: 20 ms
   *  at a slow phone, in the very frame the sheet opens). */
  uploadSteps(): (() => void)[] {
    const seen = new Set<TextureSource>();
    sourcesOf(this.content, seen);
    return [...seen].map((s) => () => warm([s]));
  }
  /** takes a dry sheet apart */
  drop(): void {
    stopTree(this.content);
    stopTree(this.ribbon);
    this.ribbon.destroy({ children: true });
    this.content.destroy({ children: true, context: true });
  }

  /** it falls or is gone: nothing more is said in it */
  get isClosed(): boolean {
    return this.closed;
  }

  /** the tallest the panel can be on this screen with its ribbon and cross still in view */
  get maxH(): number {
    const l = layout();
    return l.zone.y + l.zone.h - LY.bottom - LY.hang;
  }

  /** the width of what lies inside the panel's border */
  get inner(): number {
    return this.bw - LY.border * 2;
  }

  /** the width of a main button `w` wide: on a narrow screen never wider than the panel's inside (its star ends stood out of the frame) */
  ctaW(w: number): number {
    return this.narrow ? Math.min(w, this.inner) : w;
  }

  tick(fn: (t: number) => void): void {
    this.ticks.push(fn);
  }
  loop(a: gsap.core.Animation): void {
    this.loops.push(a);
  }

  /** Greys the content out and stops its taps while a request runs. */
  busy(on: boolean): void {
    if (this.content.destroyed) return; // the answer came after Back
    if (on) this.showError(null);
    this.content.alpha = on ? M.busyAlpha : 1;
    this.content.interactiveChildren = !on;
  }

  /** Where the refusal stands (old: between the sheet's lines and its button): `y` is the top of the place, `below` are the
   * content children under it, which move down when a refusal appears. */
  errorSlot(y: number, below: Container[] = []): void {
    this.errAt = y;
    this.errBelow = below;
  }

  /** Says the server's refusal inside the sheet, in red (the panel grows); `null` takes it away. A panel with no room to grow on this
   *  screen (its ribbon and cross would go over the top) leaves the words to the plate over it. */
  showError(text: string | null): void {
    if (this.closed) return;
    if (text) sfx("deny");
    const E = K.err;
    if (this.errBox) {
      this.errBox.destroy({ children: true, context: true });
      this.errBox = null;
    }
    let shift = 0;
    if (text && this.errAt) {
      const w = this.inner - E.margin * 2;
      const line = label(text, "row", { align: "center", wrap: w - E.padX * 2 });
      const h = line.height + E.padY * 2;
      if (this.h && this.h - this.errShift + h + this.gap > this.maxH) {
        line.destroy({ children: true });
        notice("alert", text);
        return this.showError(null);
      }
      const box = new Container({ label: "sheetError" });
      box.addChild(plate(w, h, { r: E.radius, fill: E.fill, alpha: E.fillAlpha, rim: E.rim, rimAlpha: E.rimAlpha, rimW: E.rimW }));
      line.position.set(w / 2, h / 2 - line.drop);
      box.addChild(line);
      box.position.set(LY.border + E.margin, this.errAt);
      this.content.addChild(box);
      this.errBox = box;
      shift = h + this.gap;
    }
    const d = shift - this.errShift;
    this.errShift = shift;
    // rows still rising in go to the places they had: the entrance ends first
    if (d && this.entrance?.isActive()) this.entrance.progress(1);
    for (const c of this.errBelow) c.y += d;
    if (d && this.h) this.resize(this.h + d);
  }

  /** Other lines in the place of the ones shown (`keep`: they outlive the sheet as those did); the panel becomes `h` tall. */
  swap(h: number, rows: Container[]): void {
    if (this.closed) return;
    this.content.removeChildren();
    this.content.addChild(...rows);
    this.keep(...rows);
    this.resize(h);
  }

  /** Where a tap is the panel's, not the dim's: the panel and its ribbon, which stands over the panel's top (a tap on the title closed
   *  the sheet). */
  private solid(h: number): { contains(x: number, y: number): boolean } {
    const R = LY.ribbon, half = (R.w * this.rk) / 2, top = LY.border + R.top + R.pivotY * (1 - this.rk);
    return { contains: (x, y) => y < h && (y >= 0 ? x >= 0 && x < this.bw : y >= top && Math.abs(x - this.bw / 2) <= half) };
  }

  /** The panel becomes `h` tall (its top moves, the bottom stays on the safe edge). */
  private resize(h: number): void {
    this.h = h;
    if (this.body) {
      this.box.removeChild(this.body);
      this.body.destroy();
      this.body = panel(this.bw, h, LY.border);
      this.box.addChildAt(this.body, 0);
    }
    this.box.hitArea = this.solid(h);
    gsap.killTweensOf(this.box);
    this.layoutAll();
    this.box.y = this.restY - this.lifted;
  }

  /** The panel stands `dy` over its place (the phone's keyboard covers its bottom); 0 brings it back. */
  lift(dy: number): void {
    this.over = null;
    this.raise(dy);
  }
  private raise(dy: number): void {
    if (this.closed || dy === this.lifted) return;
    this.lifted = dy;
    gsap.to(this.box, { y: this.restY - dy, duration: M.lift.duration, ease: ease.out, overwrite: true });
  }

  /** Lifts the panel just so its line at `y` (the panel's own px) stays over `bottom` (a screen y: the keyboard's top). */
  keepOver(y: number, bottom: number): void {
    this.over = { y, bottom };
    this.raise(this.overBy());
  }
  /** what `keepOver` asked for: worked out again when the window changes under it (a keyboard may make the whole window shorter) */
  private over: { y: number; bottom: number } | null = null;
  private overBy(): number {
    return this.over ? Math.max(0, Math.round(this.restY + this.over.y + M.lift.room - this.over.bottom)) : this.lifted;
  }

  /** The panel is `h` tall: puts everything in place and plays the entrance. `rows` rise in one after another. */
  present(h: number, rows: Container[] = []): void {
    // another sheet was asked for while this one's pictures were on their way (quick taps, a slow network): only the last one shows
    if (this.turn !== seq) return this.skip();
    current = this;
    h += this.errShift; // a refusal said before the panel came up
    this.h = h;
    const inside = this.box;
    this.box.eventMode = "static";
    this.ribbon.pivot.set(LY.ribbon.pivotX, LY.ribbon.pivotY);
    this.ribbon.position.set(this.bw / 2, LY.border + LY.ribbon.top + LY.ribbon.pivotY);
    this.ribbon.scale.set(this.rk);
    this.body = panel(this.bw, h, LY.border);
    inside.addChild(this.body, this.content, this.ribbon);
    const cross = (this.cross = ownCross(LY.close.size, LY.close.inner, "sheetClose"));
    if (cross) {
      const half = LY.close.size / 2;
      cross.position.set(this.bw - LY.border - LY.close.right - half, LY.border + LY.close.top + half);
      pressable(cross, () => this.dismiss(), { surface: "close", hit: { x: -half, y: -half, w: LY.close.size, h: LY.close.size }, tone: touch.tone.away });
      screenHit(cross, { x: -half, y: -half, w: LY.close.size, h: LY.close.size });
      inside.addChild(cross);
    }
    this.box.hitArea = this.solid(h);
    this.dim.eventMode = "static";
    this.dim.on("pointerdown", () => sfx("tap", 0, 1, touch.tone.away));
    this.dim.on("pointertap", () => this.dismiss());
    this.root.addChild(this.dim, this.box);
    this.layoutAll();
    this.root.eventMode = "passive";
    if (!host) {
      host = new Container({ label: "sheets" });
      app.stage.addChild(host);
    }
    host.addChild(this.root);
    this.stops.push(overDom(z.sheet, true));

    pushOverlay("sheet", this.id, () => this.close());
    document.addEventListener("keydown", this.onKey, true);
    this.stops.push(onLayout(() => this.layoutAll()));
    this.stops.push(onFrame((_dt, now) => this.frame(now / 1000)), keepDrawn());
    accent("lift");
    haptic("press");

    // in: the panel rises with a pop, the ribbon and the cross pop in after it, the lines rise one by one
    this.box.y = this.restY + h * M.hideK;
    this.dim.alpha = 0;
    const tl = gsap.timeline();
    tl.to(this.dim, { alpha: this.dimA, duration: time.medium2 }, 0);
    tl.to(this.box, { y: this.restY, duration: time.long2, ease: ease.pop }, 0);
    const ry = this.ribbon.y, rs = this.rk;
    tl.fromTo(this.ribbon, { y: ry + M.ribbon.dy }, { y: ry, duration: time.long3, ease: ease.popStrong }, M.ribbon.at);
    tl.fromTo(this.ribbon.scale, { x: M.ribbon.from, y: M.ribbon.from }, { x: rs, y: rs, duration: time.long3, ease: ease.popStrong }, M.ribbon.at);
    if (cross) {
      tl.fromTo(cross.scale, { x: 0, y: 0 }, { ...K.rest, duration: time.long1, ease: ease.pop }, M.cross.at);
      tl.fromTo(cross, { rotation: M.cross.turn * D2R }, { rotation: 0, duration: time.long1, ease: ease.pop }, M.cross.at);
    }
    rows.forEach((r, i) => {
      const y = r.y;
      // lazy: false, the first place is written now: a put-off write (GSAP's default) is not stopped by `stopTree` and hits a line taken apart meanwhile
      tl.fromTo(r, { y: y + M.rows.rise, alpha: 0 }, { y, alpha: 1, duration: time.medium4, ease: ease.pop, lazy: false }, M.rows.at + i * M.rows.step);
    });
    this.loops.push(tl);
    this.entrance = tl;
  }
  private entrance: gsap.core.Timeline | null = null;

  private onKey = (e: KeyboardEvent): void => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    this.dismiss();
  };

  /** The cross, the dim, Escape: from a page one step back, from the sheet's lines the sheet closes. */
  private dismiss(): void {
    if (this.onPage) this.leavePage();
    else this.close();
  }

  /** what the panel shows now: the last page, or the sheet's lines under their ribbon */
  private seen(on: boolean): void {
    const p = this.pages.at(-1);
    (p?.node ?? this.content).visible = on;
    (p?.ribbon ?? this.ribbon).visible = on;
  }

  /** The panel shows `node` (origin: the panel's top-left) with `title` on its ribbon, `h` tall, instead of the sheet's lines;
   * Back (Telegram's, the browser's, Escape, the cross, the dim) and `leavePage` bring the lines back, as they were. `next`: it is a page
   * over the page that is there (without it a second page is not opened: a second tap); `tick`: called every frame while it is seen. */
  page(node: Container, h: number, title: string, { next = false, tick }: { next?: boolean; tick?: (t: number) => void } = {}): void {
    if (this.closed || this.onPage !== next) return;
    const from = this.h, id = `${this.id}-page${this.pages.length}`;
    accent("page");
    this.seen(false);
    this.box.addChildAt(node, this.box.getChildIndex(this.ribbon));
    const r = new Ribbon(title, this.tone);
    r.pivot.copyFrom(this.ribbon.pivot);
    // its own place and size: after a quick tap the first ribbon is still on its way to them
    r.position.set(this.bw / 2, LY.border + LY.ribbon.top + LY.ribbon.pivotY);
    r.scale.set(this.rk);
    this.box.addChildAt(r, this.cross ? this.box.getChildIndex(this.cross) : this.box.children.length);
    this.pages.push({ node, ribbon: r, id, under: from, tick });
    this.resize(h);
    pushOverlay("sheet", id, () => this.leavePage());
    this.onTurn?.({ back: false, from, to: h, body: this.body!, ribbon: r, cross: this.cross });
  }

  /** One page back. */
  leavePage(): void {
    const p = this.pages.pop(), from = this.h;
    if (!p) return;
    accent("back");
    popOverlay(p.id);
    for (const c of [p.node, p.ribbon]) {
      stopTree(c);
      c.destroy({ children: true });
    }
    this.seen(true);
    this.resize(p.under);
    this.onTurn?.({ back: true, from, to: p.under, body: this.body!, ribbon: this.pages.at(-1)?.ribbon ?? this.ribbon, cross: this.cross });
  }
  /** Back to the sheet's own lines, from any page. */
  leavePages(): void {
    while (this.onPage) this.leavePage();
  }
  /** The lines of the page `node` were laid out again: the panel becomes `h` tall, now or once the page over it is left. */
  refitPage(node: Container, h: number): void {
    const over = this.pages[this.pages.findIndex((p) => p.node === node) + 1];
    if (over) over.under = h;
    else this.refit(h);
  }

  /** The lines were laid out again (the sheet's state changed while it was open): the panel becomes `h` tall. */
  refit(h: number): void {
    if (!this.closed) this.resize(h);
  }

  /** a page is on screen, not the sheet's own lines */
  get onPage(): boolean {
    return this.pages.length > 0;
  }

  private frame(t: number): void {
    const S = M.sway;
    const w = Math.sin((t / S.period) * Math.PI * 2);
    this.ribbon.rotation = w * S.deg * D2R;
    this.ribbon.update(t);
    const over = this.pages.at(-1);
    if (over) {
      over.ribbon.rotation = this.ribbon.rotation;
      over.ribbon.update(t);
      over.tick?.(t);
    }
    if (this.cross) {
      keyframesInto(FLIP, (t % M.flip.period) / M.flip.period, M.flip.frames);
      this.cross.sign.rotation = FLIP[0] * D2R;
      this.cross.sign.scale.set(FLIP[1]);
    }
    for (const fn of this.ticks) fn(t);
  }

  private layoutAll(): void {
    const l = layout();
    this.dim.clear().rect(0, 0, l.width, l.height).fill(palette.ink6);
    this.box.x = l.zone.x + (l.zone.w - this.bw) / 2;
    const was = this.restY;
    this.restY = l.zone.y + l.zone.h - LY.bottom - this.h;
    if (this.closed) return;
    // still on its way (the window grew as the sheet rose): the old way ends where the old window did
    if (this.restY !== was) {
      gsap.killTweensOf(this.box);
      this.lifted = this.overBy();
    }
    if (!gsap.isTweening(this.box)) this.box.y = this.restY - this.lifted;
  }

  close(): void {
    if (this.closed) return;
    accent("fall");
    this.closed = true;
    for (const p of this.pages) popOverlay(p.id);
    popOverlay(this.id);
    document.removeEventListener("keydown", this.onKey, true);
    this.root.interactiveChildren = false;
    stir(); // Telegram's Back is no touch of the page: the fall is drawn at the full pace from its first frame
    const tl = gsap.timeline({ onComplete: () => this.dispose() });
    tl.to(this.box, { y: this.restY + this.h * M.hideK, duration: time.sheetOut, ease: this.fall }, 0);
    tl.to(this.dim, { alpha: 0, duration: time.sheetOut }, 0);
  }

  /** `n` is somewhere inside this sheet */
  private holds(n: Container): boolean {
    for (let p = n.parent; p; p = p.parent) if (p === this.root) return true;
    return false;
  }

  /** a sheet that never came up: taken apart as a closed one is */
  private skip(): void {
    this.closed = true;
    this.box.addChild(this.content, this.ribbon);
    this.root.addChild(this.dim, this.box);
    stopTree(this.root);
    this.dispose();
  }

  private dispose(): void {
    for (const s of this.stops) s();
    for (const a of this.loops) a.kill();
    for (const p of this.pages) stopTree(p.node);
    stopTweens(this.box, this.dim, this.ribbon, this.ribbon.scale);
    if (this.cross) stopTweens(this.cross, this.cross.scale);
    for (const n of this.kept) {
      // a kept node may be on the next sheet already (the window opened again while this one was falling): it is that sheet's now,
      // with its tweens; taken out here, the new window stood empty
      if (n.destroyed || !this.holds(n)) continue;
      stopTree(n);
      n.removeFromParent();
    }
    this.root.destroy({ children: true, context: true });
    for (const b of this.bundles) release(b, this.id);
    if (current === this) current = null;
    this.finish();
  }
}


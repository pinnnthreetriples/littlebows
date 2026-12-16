// The discount window's rows (old win/discount.js, wheel/win-rows.css): the gold divider, «Сгорит через» with the
// stopwatch and the digit timer, «СКОЛЬКО ВИДЕО?», the 1 / 3 / 5 / 10 chips, and the prices: the old one struck out,
// the new one landing. Rows are placed on the 390 x 700 stage; the window fades them in with the other lines.
import gsap from "gsap";
import { Container, Sprite } from "pixi.js";
import { winLook } from "../../design/parts/win";
import { palette, rgba, type as TY } from "../../design/tokens";
import { glow } from "../../fx/textures";
import { atlasPiece } from "../../ui/pixi/atlas";
import { capsule, jelly } from "../../ui/pixi/frames";
import { label, legibleSize, pic, pressable } from "../../ui/pixi/kit";
import { shine, slam, stamp } from "../../ui/pixi/letters";
import { clockCells } from "../../ui/pixi/clock";
import { Sticker } from "../../ui/pixi/sticker";
import { getOffer } from "../../services/game";
import { num, t as tr, time as hms } from "../../services/i18n";

const D = winLook.discount;
const CX: number = winLook.layout.cx;
const clock = hms;

interface Cell { box: Container; w: number; ch: string; cur: Sticker | null }
interface Chip { n: number; holder: Container; rest: Container; on: Container; lv: Sticker; lg: Sticker; glow: Sprite }

/** The divider: two gold lines fading out from a star (old .orn), drawn into `c`. */
export function ornament(c: Container): { lines: Sprite[]; star: Sprite } {
  const O = D.orn;
  const lineW = (O.w - 2 * O.gap - O.star) / 2;
  const lines: Sprite[] = [];
  for (const side of [-1, 1]) {
    const sp = new Sprite(atlasPiece(lineW, O.lineH, (x) => {
      const g = x.createLinearGradient(0, 0, lineW, 0);
      g.addColorStop(0, rgba(O.color, side < 0 ? O.from : O.to));
      g.addColorStop(1, rgba(O.color, side < 0 ? O.to : O.from));
      x.fillStyle = g;
      x.fillRect(0, 0, lineW, O.lineH);
    }));
    sp.anchor.set(side < 0 ? 1 : 0, 0.5);
    sp.x = side * (O.star / 2 + O.gap);
    lines.push(sp);
    c.addChild(sp);
  }
  const star = pic("fx_star", O.star);
  c.addChild(star);
  return { lines, star };
}

export class DiscountRows {
  /** rows that come in like the other lines of the window */
  readonly lines: Container[] = [];
  /** the rest: the question, the chips, the prices (fade in a little later) */
  readonly later: Container[] = [];
  private loops: gsap.core.Animation[] = [];
  readonly orn = new Container({ label: "ornament" });
  private ornLines: Sprite[] = [];
  private ornStar: Sprite;
  private watch = new Container({ label: "stopwatch" });
  private swBtn!: Sprite;
  private swHand!: Sprite;
  private swFlame!: Sprite;
  private cells: Cell[] = [];
  private left: number = D.timer.start;
  private chips: Chip[] = [];
  private pick: number = D.chip.pick;
  private tot = new Container({ label: "prices" });
  private oldBox = new Container({ label: "oldPrice" });
  private oldS!: Sticker;
  private oldStar!: Sprite;
  private newS!: Sticker;
  private newBox = new Container({ label: "newPrice" });
  private newStar!: Sprite;
  /** the shop's price of one video in stars (0: the server stated none: there is no price row, never dollars) */
  private unit = getOffer()?.unit ?? 0;
  private strike!: Sprite;
  private priceTl: gsap.core.Timeline | null = null;
  private cellW = 0;
  private colonW = 0;
  /** the window's flash, lit when the new price lands */
  onLand: () => void = () => {};
  private alive = true;

  /** `stage`: the 390 × 700 stage's scale on the screen (the small lines grow back to legible.px under 1) */
  constructor(private pct: number, private stage = 1) {
    this.orn.position.set(CX, D.y.orn);
    const o = ornament(this.orn);
    this.ornLines = o.lines;
    this.ornStar = o.star;
    this.buildTimer();
    this.buildAsk();
    this.buildChips();
    this.buildPrices();
    this.setQty(this.pick, 0);
  }

  // ------------------------------------------------------------------ «Сгорит через 23:59:59»
  private buildTimer(): void {
    const T = D.timer, SW = T.sw;
    const row = new Container({ label: "burnRow" });
    row.position.set(CX, D.y.timer);
    // the stopwatch (34 x 44): case, crown button, spinning hand, flame
    const w = this.watch;
    const cs = pic("sw_case", SW.w, 0, 1);
    cs.position.set(SW.caseX, SW.h);
    this.swBtn = pic("sw_btn", SW.btn.w, 0, 0);
    this.swBtn.position.set(SW.btn.x, 0);
    this.swHand = pic("sw_hand", SW.hand.w, 0.5, SW.hand.ay);
    this.swHand.position.set(SW.hand.x + SW.hand.w / 2, SW.h - SW.hand.bottom - this.swHand.height * (1 - SW.hand.ay));
    this.swFlame = pic("sw_flame", SW.flame.w, 0.5, SW.flame.ay);
    this.swFlame.position.set(SW.flame.x + SW.flame.w / 2, SW.flame.y + this.swFlame.height * SW.flame.ay);
    w.addChild(cs, this.swBtn, this.swHand, this.swFlame);
    w.pivot.set(SW.w / 2, SW.h * SW.pivotY);
    const text = label(tr("win.burnsIn"), "body", T.color, { size: legibleSize(TY.body.size, this.stage) });
    // digit cells: as wide as the widest digit
    const cells = clockCells("price", T.tone);
    this.cellW = cells.digit;
    this.colonW = cells.colon;
    const chars = [...clock(this.left)];
    const digitsW = chars.reduce((a, ch) => a + (ch === ":" ? this.colonW : this.cellW), 0);
    const total = SW.w + T.gap + text.width + T.gap + T.digitsGap - T.gap + digitsW;
    let x = -total / 2;
    w.position.set(x + SW.w / 2, SW.dy + SW.h * SW.pivotY - SW.h / 2);
    x += SW.w + T.gap;
    text.x = x;
    x += text.width + T.digitsGap;
    row.addChild(w, text);
    for (const ch of chars) {
      const cw = ch === ":" ? this.colonW : this.cellW;
      const box = new Container({ label: "cell" });
      box.x = x + cw / 2;
      row.addChild(box);
      const cell: Cell = { box, w: cw, ch, cur: null };
      this.cells.push(cell);
      this.put(cell, ch, false);
      x += cw;
    }
    this.lines.push(row);
    const K = D.digit;
    this.loops.push(gsap.to({}, { duration: K.tick.duration, repeat: -1, onRepeat: () => {
      if (!this.alive) return;
      this.left = Math.max(0, this.left - 1);
      [...clock(this.left)].forEach((ch, n) => {
        if (this.cells[n].ch !== ch) this.put(this.cells[n], ch, true);
      });
    } }));
    this.loops.push(gsap.to(this.cells.filter((c) => c.ch === ":").map((c) => c.box), { alpha: K.colon.alpha, duration: K.colon.duration, ease: K.colon.ease, yoyo: true, repeat: -1 }));
  }

  /** a digit changes: the old one drops out, the new one lands with a flash */
  private put(cell: Cell, ch: string, live: boolean): void {
    const K = D.digit;
    const s = new Sticker({ text: ch, style: "price", tone: D.timer.tone, hot: true });
    const old = cell.cur;
    cell.cur = s;
    cell.ch = ch;
    cell.box.addChild(s);
    if (live) {
      if (old) gsap.to(old, { y: K.out.y, alpha: 0, duration: K.out.duration, ease: K.out.ease, onComplete: () => old.destroy() });
      gsap.fromTo(s, { y: K.in.y, alpha: 0 }, { y: 0, alpha: 1, duration: K.in.duration, ease: K.in.ease });
      const h = { a: K.flash.from };
      gsap.to(h, { a: 0, duration: K.flash.duration, onUpdate: () => s.destroyed || s.setHot(0, h.a) });
    } else old?.destroy();
  }

  // ------------------------------------------------------------------ «СКОЛЬКО ВИДЕО?»
  private buildAsk(): void {
    const q = label(tr("win.howMany"), "caption", D.question.color, { family: "display", upper: true, track: D.question.track, align: "center", size: legibleSize(TY.caption.size, this.stage) });
    q.position.set(CX, D.y.question);
    this.later.push(q);
  }

  // ------------------------------------------------------------------ 1 / 3 / 5 / 10
  private buildChips(): void {
    const C = D.chip;
    C.values.forEach((n, i) => {
      const holder = new Container({ label: `chip${n}` });
      holder.position.set(CX + (i - (C.values.length - 1) / 2) * C.pitch, D.y.chips);
      const g = new Sprite(glow());
      g.anchor.set(0.5);
      g.blendMode = "add";
            g.tint = palette[C.glow.tint];
      g.width = C.glow.w;
      g.height = C.glow.h;
      g.alpha = 0;
      // a tall plate: violet at rest, green glass when picked (owner 2026-12-15: the thin lamp buttons were small and pale)
      const rest = capsule(C.w, C.h), on = jelly(C.w, C.h, "green");
      rest.position.set(-C.w / 2, -C.h / 2);
      on.position.set(-C.w / 2, -C.h / 2);
      const btn = new Container({ label: "plate" });
      btn.addChild(rest, on);
      pressable(holder, () => this.setQty(n, 1), { hit: { x: -C.pitch / 2, y: -C.h / 2, w: C.pitch, h: C.h } });
      const lv = new Sticker({ text: String(n), style: "btnViolet", tone: C.tone });
      const lg = new Sticker({ text: String(n), style: "btnGreen", tone: C.tone });
      holder.addChild(g, btn, lv, lg);
      this.chips.push({ n, holder, rest, on, lv, lg, glow: g });
      this.later.push(holder);
    });
  }

  private setQty(n: number, live: 0 | 1): void {
    const C = D.chip;
    this.pick = n;
    for (const c of this.chips) {
      const on = c.n === n;
      c.rest.visible = !on;
      c.on.visible = on;
      c.holder.alpha = on ? 1 : C.restAlpha;
      c.lv.visible = !on;
      c.lg.visible = on;
      c.glow.alpha = on ? C.glow.alpha : 0;
      if (live) gsap.to(c.holder, { y: D.y.chips + (on ? C.up.y : 0), duration: C.move.duration, ease: C.move.ease });
      else c.holder.y = D.y.chips + (on ? C.up.y : 0);
      if (live) gsap.to(c.holder.scale, { x: on ? C.up.scale : 1, y: on ? C.up.scale : 1, duration: C.move.duration, ease: C.move.ease });
      else c.holder.scale.set(on ? C.up.scale : 1);
    }
    this.priceSeq(live);
  }

  // ------------------------------------------------------------------ 400 ★ → 320 ★
  private buildPrices(): void {
    this.tot.position.set(CX, D.y.price);
    this.oldS = new Sticker({ text: " ", style: "price", tone: { ...D.price.oldTone, fill: [...D.price.oldTone.fill] }, letters: true, hot: true });
    this.newS = new Sticker({ text: " ", style: "price", tone: D.price.newTone, letters: true, hot: true });
    this.oldStar = pic("rb_star", D.price.star);
    this.newStar = pic("rb_star", D.price.star);
    this.oldBox.addChild(this.oldS, this.oldStar);
    this.newBox.addChild(this.newS, this.newStar);
    this.tot.addChild(this.oldBox, this.newBox);
    if (this.unit > 0) this.later.push(this.tot);
  }

  private priceSeq(live: 0 | 1): void {
    const P = D.price, n = this.pick;
    if (this.unit <= 0) return;
    this.priceTl?.kill();
    this.strike?.destroy();
    this.oldBox.scale.set(winLook.rest.x, winLook.rest.y);
    // the server's rule for a discount: the total less its percent, the cut rounded down (services/payables.py take_off)
    const total = this.unit * n;
    this.oldS.text = num(total);
    this.newS.text = num(total - Math.floor((total * this.pct) / 100));
    const wo = this.oldW();
    // the struck line: red gradient, a dark outline and a soft red glow
    const sw = wo + 2 * P.strikeOver, sh = P.strikeH;
    const pad = P.strike.glowBlur;
    this.strike = new Sprite(atlasPiece(sw + 2 * pad, sh + 2 * pad, (c) => {
      c.shadowColor = rgba(P.strike.glow, P.strike.glowAlpha);
      c.shadowBlur = pad * c.getTransform().d; // the blur ignores the canvas scale
      c.fillStyle = rgba(P.strike.outline, P.strike.outlineAlpha);
      c.fillRect(pad - 1, pad - 1, sw + 2, sh + 2);
      c.shadowBlur = 0;
      const g = c.createLinearGradient(pad, 0, pad + sw, 0);
      g.addColorStop(0, rgba(P.strike.from, 1));
      g.addColorStop(P.strike.midAt, rgba(P.strike.mid, 1));
      g.addColorStop(1, rgba(P.strike.to, 1));
      c.fillStyle = g;
      c.fillRect(pad, pad, sw, sh);
    }));
    this.strike.anchor.set(0, 0.5);
    this.strike.position.set(-wo - P.strikeOver - pad, P.strikeY);
    this.oldBox.addChild(this.strike);
    this.oldS.x = -wo + this.oldS.textWidth / 2;
    this.oldStar.position.set(-P.star / 2, 0);
    this.newBox.visible = false;
    this.oldBox.x = wo / 2;
    this.oldS.parts.forEach((p) => (p.alpha = 0));
    this.strike.scale.x = 0;
    if (!live) return;
    this.playPrice();
  }

  /** the price scene: the old price stamps in, a red line strikes it out, it steps aside and the new price lands */
  playPrice(): void {
    if (this.unit <= 0) return;
    const P = D.price;
    const wo = this.oldW(), wn = this.newW();
    const total = P.shrink * wo + P.marginR + P.gap + wn;
    const finalRight = -total / 2 + P.shrink * wo;
    this.newBox.x = finalRight + P.marginR + P.gap + wn / 2;
    this.newS.x = -wn / 2 + this.newS.textWidth / 2;
    this.newStar.position.set(wn / 2 - P.star / 2, 0);
    const tl = gsap.timeline();
    this.priceTl = tl;
    this.oldBox.x = wo / 2;
    this.oldS.parts.forEach((p) => (p.alpha = 0));
    this.strike.scale.x = 0;
    this.newBox.visible = false;
    tl.add(stamp(this.oldS, P.stamp), 0);
    tl.fromTo(this.strike.scale, { x: 0 }, { ...winLook.rest, duration: P.line.duration, ease: P.line.ease }, P.line.at);
    tl.fromTo(this.oldBox.scale, { ...winLook.rest }, { x: P.hop.scale, y: P.hop.scale, duration: P.hop.duration, yoyo: true, repeat: 1 }, P.hop.at);
    tl.call(() => {
      if (!this.alive) return;
      this.newBox.visible = true;
      gsap.fromTo(this.oldBox, { x: wo / 2 }, { x: finalRight, ...P.land.move });
      gsap.to(this.oldBox.scale, { x: P.shrink, y: P.shrink, ...P.land.move });
      slam(this.newS);
      this.onLand();
      this.loops.push(shine(this.newS, P.shine));
    }, [], P.land.at);
    this.loops.push(tl);
  }

  /** a price's width: its figures, a gap and the star */
  private oldW = (): number => this.oldS.textWidth + D.price.starGap + D.price.star;
  private newW = (): number => this.newS.textWidth + D.price.starGap + D.price.star;

  /** the window plays the price scene on its cue; until then the old price waits hidden */
  cue(): void {
    this.playPrice();
  }

  update(t: number): void {
    const W = D.watch;
    // stopwatch: tiny shakes near the end of each period, the crown button presses, the hand ticks, the flame flickers
    const k = (t % W.shake.period) / W.shake.period;
    let rot = 0, sc = 1;
    for (let i = 1; i < W.shake.keys.length; i++) {
      const [a, ra, sa] = W.shake.keys[i - 1], [b, rb, sb] = W.shake.keys[i];
      if (k >= a && k <= b) {
        const u = (k - a) / (b - a);
        rot = ra + (rb - ra) * u;
        sc = sa + (sb - sa) * u;
      }
    }
    this.watch.rotation = (rot * Math.PI) / 180;
    this.watch.scale.set(sc);
    const q = (t % W.press.period) / W.press.period;
    this.swBtn.y = q > W.press.from && q < W.press.to ? W.press.drop * (q < W.press.at ? (q - W.press.from) / (W.press.at - W.press.from) : (W.press.to - q) / (W.press.to - W.press.at)) : 0;
    this.swHand.rotation = (Math.floor(((t % W.hand.period) / W.hand.period) * W.hand.steps) / W.hand.steps) * Math.PI * 2;
    const f = 0.5 + 0.5 * Math.sin((t / W.flame.period) * Math.PI);
    const F = W.flame;
    this.swFlame.scale.set((F.from.x + (F.to.x - F.from.x) * f) * (D.timer.sw.flame.w / this.swFlame.texture.width), (F.from.y + (F.to.y - F.from.y) * f) * (D.timer.sw.flame.w / this.swFlame.texture.width));
    this.swFlame.rotation = ((F.from.deg + (F.to.deg - F.from.deg) * f) * Math.PI) / 180;
  }

  /** the divider draws itself: lines out from the star, the star turns in */
  enterOrn(tl: gsap.core.Timeline, at: number): void {
    const E = D.enter.orn;
    this.ornLines.forEach((l) => tl.fromTo(l.scale, { x: 0 }, { ...winLook.rest, ...E.lines }, at + E.at));
    tl.fromTo(this.ornStar.scale, { x: 0, y: 0 }, { x: this.ornStar.scale.x, y: this.ornStar.scale.y, duration: E.star.duration, ease: E.star.ease }, at + E.at);
    tl.fromTo(this.ornStar, { rotation: E.turn }, { rotation: 0, duration: E.star.duration, ease: E.star.ease }, at + E.at);
  }

  dispose(): void {
    this.alive = false;
    this.priceTl?.kill();
    this.loops.forEach((l) => l.kill());
  }
}

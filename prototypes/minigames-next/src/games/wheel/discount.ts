// The discount window's rows (old win/discount.js, wheel/win-rows.css): the gold divider, «СКОЛЬКО ВИДЕО?», the
// 1 / 3 / 5 / 10 chips, the prices (the old one struck out, the new one landing) and, last, over the button, the
// stopwatch with the digit timer. Rows are placed on the 390 x 700 stage; the window fades them in with the other lines.
import gsap from "gsap";
import { Container, Sprite } from "pixi.js";
import { stopTweens } from "../../core/tweens";
import { winLook } from "../../design/parts/win";
import { rgba, touch } from "../../design/tokens";
import { D2R } from "../../fx/curves";
import { atlasPiece } from "../../ui/pixi/atlas";
import { Sheen } from "../../ui/pixi/sheen";
import { sheenLook } from "../../design/parts/sheen";
import { pill } from "../../screens/sheets/parts";
import { pic, pressable } from "../../ui/pixi/kit";
import { Stopwatch } from "../../ui/pixi/stopwatch";
import { slam, stamp } from "../../ui/pixi/letters";
import { clockCells } from "../../ui/pixi/clock";
import { Price } from "../../ui/pixi/starLine";
import { strikeBar } from "../../ui/pixi/strike";
import { letterSize, Sticker } from "../../ui/pixi/sticker";
import { offerLeft, videoUnit, type Offer } from "../../services/game";
import { num, t as tr, time as hms } from "../../services/i18n";

const D = winLook.discount;
const CX: number = winLook.layout.cx;
const clock = hms;

interface Cell { box: Container; w: number; ch: string; cur: Sticker | null }
interface Chip { n: number; holder: Container; rest: Container; on: Container; sheen: Sheen }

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
  private sw = new Stopwatch(D.timer.sw.look);
  private cells: Cell[] = [];
  private left: number = D.timer.start;
  private chips: Chip[] = [];
  /** how many videos are picked */
  pick: number = D.chip.pick;
  private tot = new Container({ label: "prices" });
  private oldP: Price;
  private newP: Price;
  /** the shop's price of one video in stars (0: the server stated none: there is no price row, never dollars) */
  private unit = videoUnit();
  private strike!: Sprite;
  /** the glint on the new price's star; the star sways once it has popped in */
  private starGlint = pic("fx_glint", D.price.star.glint.size);
  private starLive = false;
  /** the light over the new price's number, once it has landed */
  private priceLight: Sheen | null = null;
  private t = 0;
  private priceTl: gsap.core.Timeline | null = null;
  private cellW = 0;
  private colonW = 0;
  /** the window's flash, lit when the new price lands */
  onLand: () => void = () => {};
  private alive = true;

  /** the percent the purchase really gets: the won one, or the bigger one the player already has */
  private pct: number;
  /** that bigger percent (0: the won discount is the one the purchase gets) */
  private own: number;

  /** `won`: the percent this play gave. `held`: the discount the player's next purchase gets now, the won one counted
   *  (services/game.ts getOffer; null: none known, as in the owner's practice). The server gives a purchase the biggest
   *  discount the player has (game_discount.py `best`), so with a bigger one in hand the prices and the clock are that
   *  one's, and the row over the counts says so; the won one stays for the purchase after it.
   *  `stage`: the 390 × 700 stage's scale on the screen (the small lines grow back to legible.px under 1) */
  constructor(won: number, private stage = 1, held: Offer | null = null) {
    this.oldP = new Price(" ", "num", { live: true, shown: stage });
    this.newP = new Price(" ", "big", { live: true, shown: stage });
    this.own = held && held.pct > won ? held.pct : 0;
    this.pct = this.own || won;
    if (held) this.left = offerLeft(held);
    this.orn.position.set(CX, D.y.orn);
    const o = ornament(this.orn);
    this.ornLines = o.lines;
    this.ornStar = o.star;
    // top to bottom (owner 2026-12-20): the question, the counts, their price, and the clock last, over the button
    this.buildAsk();
    this.buildChips();
    this.buildPrices();
    this.buildTimer();
    this.setQty(this.pick, 0);
  }

  // ------------------------------------------------------------------ «Сгорит через 23:59:59»
  private buildTimer(): void {
    const T = D.timer, SW = T.sw;
    const row = new Container({ label: "burnRow" });
    row.position.set(CX, D.y.timer);
    // the game's one stopwatch (ui/pixi/stopwatch.ts) in a box SW.w x SW.h, its case on the box's bottom; the box shakes
    const w = this.watch;
    this.sw.position.set(SW.w / 2, SW.h - this.sw.getLocalBounds().maxY);
    w.addChild(this.sw);
    w.pivot.set(SW.w / 2, SW.h * SW.pivotY);
    // digit cells: as wide as the widest digit
    const cells = clockCells("numS", letterSize("numS", this.stage));
    this.cellW = cells.digit;
    this.colonW = cells.colon;
    const chars = [...clock(this.left)];
    const digitsW = chars.reduce((a, ch) => a + (ch === ":" ? this.colonW : this.cellW), 0);
    // the stopwatch and the countdown alone (owner 2026-12-17: «"действует еще" убери вообще»)
    const total = SW.w + T.digitsGap + digitsW;
    let x = -total / 2;
    w.position.set(x + SW.w / 2, SW.dy + SW.h * SW.pivotY - SW.h / 2);
    x += SW.w + T.digitsGap;
    row.addChild(w);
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
    this.later.push(row);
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
    const s = new Sticker({ text: ch, role: "numS", hot: true, shown: this.stage });
    const old = cell.cur;
    cell.cur = s;
    cell.ch = ch;
    cell.box.addChild(s);
    if (live) {
      if (old) {
        // after a stopped picture two seconds may follow each other in 0.1 s: the old digit is still landing then, and a landing longer
        // than its way out went on moving it after it was destroyed (an error in every frame)
        gsap.killTweensOf(old);
        gsap.to(old, { y: K.out.y, alpha: 0, duration: K.out.duration, ease: K.out.ease, onComplete: () => old.destroy() });
      }
      gsap.fromTo(s, { y: K.in.y, alpha: 0 }, { y: 0, alpha: 1, duration: K.in.duration, ease: K.in.ease });
      const h = { a: K.flash.from };
      gsap.to(h, { a: 0, duration: K.flash.duration, onUpdate: () => s.destroyed || s.setHot(0, h.a) });
    } else old?.destroy();
  }

  // ------------------------------------------------------------------ «СКОЛЬКО ВИДЕО?»
  private buildAsk(): void {
    const q = new Sticker({ text: this.own ? tr("win.pricesWith", { n: this.own }) : tr("win.howMany"), role: "head", shown: this.stage, fit: winLook.layout.valueFit });
    q.position.set(CX, D.y.question);
    this.later.push(q);
  }

  // ------------------------------------------------------------------ 1 / 3 / 5 / 10
  private buildChips(): void {
    const C = D.chip, hitH = Math.max(C.h, touch.min / this.stage); // the tap zone is 48 px on the screen, whatever the stage's scale
    C.values.forEach((n, i) => {
      const holder = new Container({ label: `chip${n}` });
      holder.position.set(CX + (i - (C.values.length - 1) / 2) * C.pitch, D.y.chips);
      // the game's button body: violet at rest, green when picked, both in the gold rim
      const rest = pill(C.w, C.h, "cap"), on = pill(C.w, C.h, "jelly");
      const sheen = new Sheen().box(-C.w / 2, -C.h / 2, C.w, C.h);
      const btn = new Container({ label: "plate" });
      btn.addChild(rest, on);
      btn.position.set(-C.w / 2, -C.h / 2);
      pressable(holder, () => this.setQty(n, 1), { hit: { x: -C.pitch / 2, y: -hitH / 2, w: C.pitch, h: hitH } });
      holder.addChild(btn, new Sticker({ text: String(n), role: "num", shown: this.stage }), sheen);
      this.chips.push({ n, holder, rest, on, sheen });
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
    this.tot.addChild(this.oldP, this.newP);
    const G = D.price.star.glint, s = this.newP.star;
    this.starGlint.blendMode = "add";
    this.starGlint.alpha = 0;
    this.starGlint.position.set(s.x + s.width * G.x, s.y + s.height * G.y);
    this.newP.addChild(this.starGlint);
    if (this.unit > 0) this.later.push(this.tot);
  }

  private priceSeq(live: 0 | 1): void {
    const n = this.pick;
    if (this.unit <= 0) return;
    this.priceTl?.kill();
    this.strike?.destroy();
    this.oldP.scale.set(winLook.rest.x, winLook.rest.y);
    // the server's rule for a discount: the total less its percent, the cut rounded down (services/payables.py take_off)
    const total = this.unit * n;
    this.oldP.text = num(total);
    this.newP.text = num(total - Math.floor((total * this.pct) / 100));
    const wo = this.oldP.textWidth;
    this.strike = strikeBar(wo);
    this.oldP.addChild(this.strike);
    this.newP.visible = false;
    this.oldP.x = 0;
    this.oldP.num.parts.forEach((p) => (p.alpha = 0));
    this.strike.scale.x = 0;
    this.resetStar();
    if (!live) return;
    this.playPrice();
  }

  /** the price scene: the old price stamps in, a red line strikes it out, it steps aside and the new price lands */
  playPrice(): void {
    if (this.unit <= 0) return;
    const P = D.price;
    // the two prices as one row in the middle: the old one, then the new one
    const wo = this.oldP.textWidth, wn = this.newP.textWidth;
    this.newP.x = (wo + P.gap) / 2;
    const tl = gsap.timeline();
    this.priceTl = tl;
    this.oldP.x = 0;
    this.oldP.num.parts.forEach((p) => (p.alpha = 0));
    this.strike.scale.x = 0;
    this.newP.visible = false;
    this.resetStar();
    tl.add(stamp(this.oldP.num, P.stamp), 0);
    tl.fromTo(this.strike.scale, { x: 0 }, { ...winLook.rest, duration: P.line.duration, ease: P.line.ease }, P.line.at);
    // the old price dims under its line; the line stays bright
    tl.to([this.oldP.num, this.oldP.star], { alpha: P.strike.dim, duration: P.strike.dimFor }, P.line.at + P.line.duration);
    tl.fromTo(this.oldP.scale, { ...winLook.rest }, { x: P.hop.scale, y: P.hop.scale, duration: P.hop.duration, yoyo: true, repeat: 1 }, P.hop.at);
    tl.call(() => {
      if (!this.alive) return;
      this.newP.visible = true;
      gsap.fromTo(this.oldP, { x: 0 }, { x: -(wn + P.gap) / 2, ...P.land.move });
      slam(this.newP.num);
      const SP = P.star.pop, star = this.newP.star;
      gsap.fromTo(star.scale, { x: SP.from, y: SP.from }, { ...winLook.rest, duration: SP.duration, ease: SP.ease, onComplete: () => (this.starLive = true) });
      gsap.fromTo(star, { rotation: SP.turn * D2R }, { rotation: 0, duration: SP.duration, ease: SP.turnEase });
      this.onLand();
      this.priceLight?.destroy();
      this.priceLight = new Sheen(this.t + sheenLook.word).word(this.newP.num);
    }, [], P.land.at);
    this.loops.push(tl);
  }

  /** the new price's star before it pops in: hidden at rest, no glint; the old price undimmed */
  private resetStar(): void {
    const star = this.newP.star;
    stopTweens(star, star.scale, this.oldP.num, this.oldP.star);
    this.starLive = false;
    star.rotation = 0;
    star.scale.set(winLook.rest.x, winLook.rest.y);
    this.starGlint.alpha = 0;
    this.oldP.num.alpha = this.oldP.star.alpha = 1;
  }

  /** the window plays the price scene on its cue; until then the old price waits hidden */
  cue(): void {
    this.playPrice();
  }

  update(t: number): void {
    for (const c of this.chips) if ((c.sheen.visible = c.on.visible)) c.sheen.tick(t);
    this.priceLight?.tick(t);
    this.t = t;
    if (this.starLive) {
      const S = D.price.star, star = this.newP.star;
      star.rotation = S.sway.deg * D2R * Math.sin((t / S.sway.period) * Math.PI * 2);
      star.scale.set(S.breath.base + S.breath.amp * Math.sin((t / S.breath.period) * Math.PI * 2));
      const g = Math.max(0, Math.sin((t / S.glint.period) * Math.PI * 2));
      this.starGlint.alpha = S.glint.peak * g * g;
      this.starGlint.rotation = t;
    }
    const W = D.watch;
    // stopwatch: tiny shakes near the end of each period, the crown button presses, the hand ticks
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
    this.sw.tick(t);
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

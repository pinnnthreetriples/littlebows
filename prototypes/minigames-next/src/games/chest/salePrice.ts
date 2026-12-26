// The price in a buying button's pocket on the sale's screen (games/chest/sale.ts; owner 2026-12-21: «старая цена исчезала и на
// ней появлялась новая»): one price at a time. The full price stands, a line strikes it, it dims and hops, then sinks away
// shrinking while the discounted price slams in on its place, its ticket spinning in (videos are paid with tries). The pocket is as wide as the wider of
// the two, so nothing moves around it. Look and timing: design/parts/sale.ts motion.strike; the line is the coupon
// window's (ui/pixi/strike.ts).
import { Container, type Sprite } from "pixi.js";
import { saleLook } from "../../design/parts/sale";
import { winLook } from "../../design/parts/win";
import { D2R } from "../../fx/curves";
import { num } from "../../services/i18n";
import { slam } from "../../ui/pixi/letters";
import { Price } from "../../ui/pixi/starLine";
import { strikeBar } from "../../ui/pixi/strike";
import type { Line } from "./trioParts";

const K = saleLook.motion.strike, REST = winLook.rest;

export class SwapPrice implements Line {
  readonly node = new Container({ label: "salePrice" });
  readonly w: number;
  private readonly old: Price;
  private readonly now: Price;
  private readonly bar: Sprite;
  private played = false;

  constructor(full: number, unit: number) {
    this.old = new Price(num(full), "numS", { tries: true });
    this.now = new Price(num(unit), "numS", { live: true, tries: true });
    this.bar = strikeBar(this.old.textWidth);
    this.old.addChild(this.bar);
    this.w = Math.max(this.old.textWidth, this.now.textWidth);
    this.node.addChild(this.old, this.now);
    this.bar.scale.x = 0;
    this.now.visible = false;
  }

  /** from the start of `play` to the moment the discounted price lands (s) */
  static readonly lands = K.line + K.hold + K.landAt;

  /** the discounted price stands there at once: he has seen the full one struck as the page came */
  landed(): void {
    this.played = true;
    this.old.visible = false;
    this.now.visible = true;
  }
  /** the change on `tl` from `at` (s); once only: a bar shown again keeps the discounted price */
  play(tl: gsap.core.Timeline, at: number): void {
    if (this.played) return;
    this.played = true;
    const { old, now, bar } = this, sink = at + K.line + K.hold, land = sink + K.landAt;
    tl.fromTo(bar.scale, { x: 0 }, { x: REST.x, duration: K.line, ease: K.lineEase }, at);
    tl.to([old.num, old.star], { alpha: K.dim, duration: K.dimFor }, at + K.line);
    tl.to(old.scale, { x: K.hop, y: K.hop, duration: K.hopFor, ease: K.hopEase, yoyo: true, repeat: 1 }, at + K.line);
    tl.to(old, { y: K.sink, alpha: 0, duration: K.sinkFor, ease: K.sinkEase }, sink);
    tl.to(old.scale, { x: K.shrink, y: K.shrink, duration: K.sinkFor, ease: K.sinkEase }, sink);
    tl.set(now, { visible: true }, land);
    tl.fromTo(now, { alpha: 0 }, { alpha: 1, duration: K.inFor }, land);
    tl.call(() => void slam(now.num), [], land); // the coupon window's landing (games/wheel/discount.ts)
    tl.fromTo(now.star.scale, { x: 0, y: 0 }, { x: REST.x, y: REST.y, duration: K.star.duration, ease: K.star.ease }, land);
    tl.fromTo(now.star, { rotation: K.star.turn * D2R }, { rotation: 0, duration: K.star.duration, ease: K.star.turnEase }, land);
  }

}

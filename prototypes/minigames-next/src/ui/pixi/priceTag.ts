// What the next play costs, on the screens of the games: the green glass tag of the home's ticket with the price in stars, only while the
// next play is paid with them (owner 2026-12-24: 25 stars went with a tap on the wheel, and nothing there said so).
import gsap from "gsap";
import { Container } from "pixi.js";
import { homeLook } from "../../design/parts/home";
import { uiLook } from "../../design/parts/ui";
import { ease, legibleScale, time } from "../../design/tokens";
import { jelly } from "./frames";
import { Price } from "./starLine";

const MIN = homeLook.badge.tag.minW, T = uiLook.tag;

export class PriceTag extends Container {
  private bg = jelly(MIN, T.h, "green");
  private price = new Price("0");
  private shown = false;
  constructor() {
    super({ label: "priceTag" });
    this.addChild(this.bg, this.price);
    this.eventMode = "none";
    this.alpha = 0;
    this.visible = false;
  }
  set text(v: string) {
    if (this.price.num.text === v) return;
    this.price.text = v;
    const w = Math.max(MIN, Math.ceil(this.price.textWidth) + T.pad * 2);
    this.bg.resize(w, T.h);
    this.bg.position.set(-w / 2, -T.h / 2);
  }
  /** Its size on a stage drawn at the scale `s` (it may stand in it already: `host`, that part's scale): the number stays legible. */
  fit(s: number, host = 1): void {
    this.scale.set(legibleScale(s, this.price.num.style.size) / host);
  }
  /** Asked every frame: it moves only when the answer changes. */
  show(on: boolean): void {
    if (on === this.shown) return;
    this.shown = on;
    if (on) this.visible = true;
    gsap.to(this, { alpha: on ? 1 : 0, duration: on ? time.medium3 : time.short3, ease: ease.out, overwrite: true, onComplete: () => void (this.visible = this.shown) });
  }
}

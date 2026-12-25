// «Скидка сгорит!»: the window over the discount's page before it is given up. The number itself burns out of the top of the panel; what is lost is said in one line; to stay is the
// green button, the first one. A tap beside the panel and Back both stay. Look: design/parts/sale.ts `ask`.
import gsap from "gsap";
import { Container, Rectangle, Sprite, Texture } from "pixi.js";
import { saleLook } from "../../design/parts/sale";
import { ease, palette } from "../../design/tokens";
import type { Emitter } from "../../fx/particles";
import { panel } from "../../ui/pixi/frames";
import { LampButton } from "../../ui/pixi/lampButton";
import { Sticker } from "../../ui/pixi/sticker";
import { tk } from "./common";
import { SaleSum } from "./saleSum";

const A = saleLook.ask, M = A.motion, REST = { x: 1, y: 1 };

export class SaleAsk extends Container {
  readonly lamps: LampButton[];
  private readonly veil = new Sprite(Texture.WHITE);
  private readonly body = new Container({ label: "askBody" });
  private readonly sum: SaleSum;
  constructor(W: number, H: number, percent: number, fx: Emitter, stay: () => void, close: () => void) {
    super({ label: "saleAsk" });
    const { veil, body } = this, k = Math.min(1, (W - 2 * A.side) / A.w), top = -A.h / 2, fit = A.w - 2 * A.pad;
    // over the notch and the home bar too
    veil.tint = palette[A.veil];
    veil.setSize(3 * W, 3 * H); // not-look: more than the screen
    veil.position.set(-W, -H);
    veil.eventMode = "static";
    veil.on("pointertap", stay);
    const frame = panel(A.w, A.h, A.border), title = new Sticker({ text: tk("sale.askTitle"), role: "big", fit, shown: k }), line = new Sticker({ text: tk("sale.askLine"), role: "name", fit, shown: k });
    frame.position.set(-A.w / 2, top);
    title.y = top + A.title;
    line.y = top + A.line;
    this.sum = new SaleSum(tk("sale.sum", { n: percent }), A.sum.zoom, fit, A.sum.flames, fx);
    this.sum.y = top + A.sum.y;
    const lamp = (text: string, b: { w: number; h: number; y: number }, violet: boolean, fn: () => void): LampButton => {
      const l = new LampButton(text, b.w, { violet, h: b.h, shown: k, onTap: fn });
      l.y = top + b.y;
      return l;
    };
    this.lamps = [lamp(tk("sale.stay"), A.stay, false, stay), lamp(tk("sale.close"), A.close, true, close)];
    body.addChild(frame, this.sum, title, line, ...this.lamps);
    body.position.set(W / 2, H / 2);
    body.scale.set(k);
    // a finger on the panel itself is no tap beside it
    body.eventMode = "static";
    body.hitArea = new Rectangle(-A.w / 2, top, A.w, A.h);
    this.k = k;
    this.addChild(veil, body);
    this.visible = false;
  }
  private readonly k: number;
  open(): void {
    const { body, veil, sum, k } = this;
    gsap.killTweensOf([body, body.scale, veil, sum]);
    this.visible = true;
    this.interactiveChildren = true;
    body.alpha = 1;
    sum.sparks = saleLook.burn.embers.calm;
    sum.burnt = 0;
    gsap.fromTo(veil, { alpha: 0 }, { alpha: A.veilAlpha, duration: M.outS, ease: ease.out });
    gsap.fromTo(body.scale, { x: k * M.from, y: k * M.from }, { x: k * REST.x, y: k * REST.y, duration: M.inS, ease: ease.pop });
    gsap.fromTo(sum, { heat: 0 }, { heat: A.tongues, duration: M.lightS, ease: ease.out });
    gsap.to(sum, { burnt: A.char.from, duration: M.lightS, ease: ease.out, onComplete: () => void gsap.to(sum, { burnt: A.char.to, duration: A.char.s, ease: ease.wave, yoyo: true, repeat: -1 }) });
  }
  shut(): void {
    const { body, veil, sum, k } = this;
    this.interactiveChildren = false;
    sum.sparks = 0;
    gsap.killTweensOf([body, body.scale, veil]);
    gsap.to(veil, { alpha: 0, duration: M.outS, ease: ease.out });
    gsap.to(body.scale, { x: k * M.from, y: k * M.from, duration: M.outS, ease: ease.in });
    gsap.to(body, { alpha: 0, duration: M.outS, ease: ease.in, onComplete: () => {
      gsap.killTweensOf(sum);
      this.visible = false;
    } });
  }
  update(t: number, dt: number): void {
    if (!this.visible) return;
    this.sum.update(t, dt);
    for (const l of this.lamps) l.update(t);
  }
}

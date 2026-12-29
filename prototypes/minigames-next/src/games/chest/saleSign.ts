// The sign over the discount's chests: a gilded cartouche on two chains, the crown on its seat, lights that run round its frame, its rubies that glow and fade. The ribbon lies across its
// upper part and the great number under it: both are children of it (sale.ts), so the sign drops in and hangs as one thing. Origin: the middle of the picture's top. Look: design/parts/sale.ts.
import gsap from "gsap";
import { Container, Sprite, type TextureSource } from "pixi.js";
import { tex } from "../../core/assets";
import { ribbonTone, type RibbonTone } from "../../design/catalog";
import { saleLook } from "../../design/parts/sale";
import { palette } from "../../design/tokens";
import { TAU } from "../../fx/curves";
import { glow } from "../../fx/textures";
import { pic, sourcesOf } from "../../ui/pixi/kit";
import { onArc } from "../../ui/pixi/ribbon";
import { Sticker, type StickerOpts } from "../../ui/pixi/sticker";
import { Bulbs } from "./bulbs";
import type { SaleLayout } from "./saleLayout";

const L = saleLook.layout.sign, M = saleLook.motion.sign;

/** The arched game-font title laid straight onto the integrated crimson banner of `sale_sign` (same Unbounded font & arc as Ribbon, without a second floating cloth). */
export class SignTitle extends Container {
  readonly title: Sticker;
  private readonly look: Omit<StickerOpts, "text">;
  private readonly arcR: number;
  private said: string;
  constructor(text: string, tone: RibbonTone, k: number, signW: number, short?: string) {
    super({ label: "signTitle" });
    this.said = text;
    this.arcR = (L.ribbon.arcR * signW) / k;
    this.look = { role: "ribbon", ink: ribbonTone[tone], zoom: 1 / k, fit: (L.ribbon.fit * signW) / k, letters: true };
    this.title = new Sticker({ text, short, ...this.look });
    this.addChild(this.title);
    this.layoutTitle();
  }
  ahead(words: readonly (readonly [text: string, short?: string])[], pictures?: Set<TextureSource>): void {
    for (const [text, short] of words) {
      const word = new Sticker({ text, short, ...this.look });
      if (pictures) sourcesOf(word, pictures);
      word.destroy();
    }
  }
  setText(text: string, short?: string): void {
    if (text === this.said) return;
    this.said = text;
    this.title.say(text, short);
    this.layoutTitle();
  }
  private layoutTitle(): void {
    const parts = this.title.parts;
    const along = parts.length <= 1 ? [0] : parts.map((p) => p.x);
    const slots = onArc(along, this.arcR);
    for (let i = 0; i < parts.length; i++) {
      const sl = slots[i];
      if (!sl) continue;
      parts[i].x = sl.x;
      parts[i].y = sl.y;
      parts[i].rotation = sl.r;
    }
  }
  update(_t: number): void {
    // static inside the sculpted frame; hook kept for SalePage's frame loop
  }
}

export class SaleSign extends Container {
  private readonly bulbs = new Bulbs(L.bulb.period, L.bulb.idle);
  private readonly stones: Sprite[];
  private readonly lights = new Container();
  /** what shines on it */
  readonly shine: Container[] = [this.bulbs.on, this.lights];
  constructor(cx: number, private readonly lay: SaleLayout) {
    super({ label: "saleSign" });
    const { w, h, k } = lay.sign, plate = new Sprite(tex("sale_sign")), crown = pic("sc_crown", L.crown.w * k, 0.5, 1), N = L.sockets.length;
    // the chains go up out of the screen, over the notch too: one piece on another
    for (const side of [-1, 1])
      for (let y = L.chain.foot * h; y > -2 * lay.sign.y; ) {
        const c = pic("sc_chain", L.chain.w * k, 0.5, 1);
        c.position.set(side * L.chain.x * w, y);
        this.addChild(c);
        y -= c.height * L.chain.lap;
      }
    plate.anchor.set(0.5, 0);
    plate.setSize(w, h);
    crown.y = L.seat * h + L.crown.sink * k;
    crown.visible = lay.sign.crown;
    // one round of sockets: down the left half, back up the right one
    L.sockets.forEach(([x, y], i) => {
      this.bulbs.add((x - 0.5) * w, y * h, L.bulb.size * w, i);
      this.bulbs.add((0.5 - x) * w, y * h, L.bulb.size * w, 2 * N - 1 - i);
    });
    this.bulbs.order((L.bulb.period * L.bulb.trains) / (2 * N));
    this.stones = L.stones.list.map((o) => {
      const s = new Sprite(glow());
      s.anchor.set(0.5);
      s.blendMode = "add";
      s.tint = palette[L.stones.tint];
      s.setSize(o.w * w);
      s.position.set((o.x - 0.5) * w, o.y * h);
      return this.lights.addChild(s);
    });
    // the picture has its bulbs' dark glass already: only the lit ones are laid over it
    this.addChild(plate, crown, this.bulbs.on, this.lights);
    this.position.set(cx, lay.sign.y);
  }
  /** it comes down on its chains */
  enter(): gsap.core.Tween {
    return gsap.fromTo(this, { y: -this.lay.sign.h }, { y: this.lay.sign.y, duration: M.s, ease: M.ease });
  }
  update(t: number): void {
    this.bulbs.update(t);
    for (let i = 0; i < this.stones.length; i++) this.stones[i].alpha = L.stones.alpha * (0.5 + 0.5 * Math.sin((t * L.stones.hz + i / 2) * TAU));
  }
}

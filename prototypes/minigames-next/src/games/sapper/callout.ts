// The words of «Сапёр» in the middle of the screen, over a dimmed room. Three looks (design/parts/sapper.ts `callout`): the game's
// plate, a ribbon, a wide plate sliding in. Whatever the look, it never takes a touch (the hat under it is tapped as if it were not
// there), a finger on the screen takes it away at once, and it stays only for a moment.
import gsap from "gsap";
import { Container, Sprite, Texture } from "pixi.js";
import { sapperLook } from "../../design/parts/sapper";
import { ease, palette } from "../../design/tokens";
import { HintPlate } from "../../ui/pixi/hintPlate";
import { Ribbon } from "../../ui/pixi/ribbon";

const C = sapperLook.callout;
export type CalloutKind = "start" | "line" | "end";

export class Callout extends Container {
  private dim = new Sprite(Texture.WHITE);
  private box = new Container({ label: "calloutBox" });
  private plate: HintPlate | null = null;
  /** the plates made so far, one for each words (they are made ahead, `prepare`, and only shown and hidden: the first sight of words
   *  costs a measure and a drawing of its letters, 20–30 ms at a slow phone, in the very frame the plate begins to slide) */
  private made = new Map<string, HintPlate>();
  private ribbon: Ribbon | null = null;
  private tl: gsap.core.Timeline | null = null;
  private clock = 0;
  /** the words are coming in or going out (their motion is the only thing the screen must keep smooth: no work is begun then) */
  private moving = false;
  private w = 0;
  private h = 0;
  private look: (typeof C.v)[number];
  /** the words on the screen (or on their way out) */
  text = "";
  constructor(n: 1 | 2 | 3, private still: boolean) {
    super({ label: "callout" });
    this.look = C.v[n - 1];
    this.dim.tint = palette[C.tint];
    this.dim.alpha = 0;
    this.addChild(this.dim, this.box);
    this.visible = false;
    this.eventMode = "none";
  }

  resize(w: number, h: number): void {
    if (w !== this.w) {
      // a plate is as wide as the screen allows: the ones made for another width are made again
      for (const p of this.made.values()) p.destroy({ children: true });
      this.made.clear();
      this.plate = null;
    }
    this.w = w;
    this.h = h;
    this.dim.width = w;
    this.dim.height = h;
    this.box.position.set(w / 2, h * C.y);
  }

  /** how dark the room is made now (for the checks) */
  get dimAlpha(): number {
    return this.dim.alpha;
  }
  /** nothing of the words moves now: they are away, or stand still in their time (the scene's work ahead runs only then) */
  get calm(): boolean {
    return !this.moving;
  }
  /** the words are on the screen */
  get shown(): boolean {
    return this.visible && this.box.alpha > 0 && !!this.text;
  }

  /** Makes the plate of `text` ahead of its showing (the plate look only; the ribbon is made when shown). */
  prepare(text: string, short?: string): void {
    if (this.look.kind === "plate" && this.w && !this.made.has(text)) this.plateOf(text, short);
  }
  private plateOf(text: string, short?: string): HintPlate {
    let p = this.made.get(text);
    if (!p) {
      p = new HintPlate(1, (this.w - C.side * 2) / this.look.k);
      p.say(text, short);
      p.visible = false;
      this.box.addChild(p);
      this.made.set(text, p);
    }
    return p;
  }

  /** Puts the words up, for `hold` seconds. */
  show(text: string, kind: CalloutKind, short?: string): void {
    this.kill();
    this.clear();
    const L = this.look, k = L.k;
    this.text = text;
    this.visible = true;
    this.moving = !this.still;
    if (L.kind === "plate") {
      this.plate = this.plateOf(text, short);
      this.plate.visible = true;
    } else {
      const r = (this.ribbon = new Ribbon(text, L.tone));
      r.pivot.set(L.pivot.x, L.pivot.y);
      this.box.addChild(r);
    }
    this.box.position.set(this.w / 2, this.h * C.y);
    const hold = kind === "start" ? C.hold.start : kind === "end" ? C.hold.end : C.hold.line;
    if (this.still) {
      this.box.alpha = 1;
      this.box.scale.set(k);
      this.dim.alpha = L.dim;
      this.tl = gsap.timeline().call(() => this.hide(), [], hold);
      return;
    }
    const f = L.in.from, tl = (this.tl = gsap.timeline());
    tl.call(() => (this.moving = false), [], Math.max(L.in.time, L.dimIn, "tails" in L ? L.tails.at + L.tails.in : 0) + C.calm);
    this.box.alpha = f.alpha;
    this.box.scale.set(f.k * k);
    this.box.position.set(this.w / 2 + ("dx" in f ? f.dx : 0), this.h * C.y + f.dy);
    tl.to(this.dim, { alpha: L.dim, duration: L.dimIn, ease: ease.linear }, 0);
    tl.to(this.box, { alpha: 1, duration: L.in.time, ease: L.in.ease }, 0);
    tl.to(this.box.scale, { x: k, y: k, duration: L.in.time, ease: L.in.ease }, 0);
    tl.to(this.box.position, { x: this.w / 2, y: this.h * C.y, duration: L.in.time, ease: L.in.ease }, 0);
    if (this.ribbon && "tails" in L) {
      const r = this.ribbon;
      r.tailK = r.starK = 0;
      tl.to(r, { tailK: 1, starK: 1, duration: L.tails.in, ease: L.in.ease }, L.tails.at);
    }
    tl.call(() => this.hide(), [], hold);
  }

  /** The words go: at once (`now`: a finger touched the screen, a window opens) or as they were made to. */
  hide(now = false): void {
    if (!this.visible) return;
    const L = this.look;
    this.kill();
    const done = () => this.clear(true);
    this.moving = true;
    if (this.still || now) {
      const tl = (this.tl = gsap.timeline({ onComplete: done }));
      tl.to(this.box, { alpha: 0, duration: C.away, ease: ease.linear }, 0);
      tl.to(this.dim, { alpha: 0, duration: C.away, ease: ease.linear }, 0);
      return;
    }
    const o = L.out, tl = (this.tl = gsap.timeline({ onComplete: done }));
    tl.to(this.box, { alpha: o.to.alpha, duration: o.time, ease: o.ease }, 0);
    tl.to(this.box.scale, { x: o.to.k * L.k, y: o.to.k * L.k, duration: o.time, ease: o.ease }, 0);
    tl.to(this.box.position, { x: this.w / 2 + ("dx" in o.to ? o.to.dx : 0), y: this.h * C.y + o.to.dy, duration: o.time, ease: o.ease }, 0);
    tl.to(this.dim, { alpha: 0, duration: L.dimOut, ease: ease.linear }, 0);
  }

  /** the ribbon waves by the scene's clock */
  update(now: number): void {
    this.clock = now / 1000;
    if (this.visible) this.ribbon?.update(this.clock);
  }

  private kill(): void {
    this.tl?.kill();
    this.tl = null;
    gsap.killTweensOf([this.dim, this.box, this.box.scale, this.box.position, this.ribbon]);
  }
  private clear(hidden = false): void {
    // a plate stays (made once, shown again); a ribbon goes
    for (const c of [...this.box.children]) {
      if (c instanceof HintPlate) c.visible = false;
      else {
        this.box.removeChild(c);
        c.destroy({ children: true });
      }
    }
    this.plate = this.ribbon = null;
    if (hidden) {
      this.moving = false;
      this.visible = false;
      this.text = "";
      this.dim.alpha = 0;
    }
  }
  override destroy(options?: Parameters<Container["destroy"]>[0]): void {
    this.kill();
    super.destroy(options);
  }
}

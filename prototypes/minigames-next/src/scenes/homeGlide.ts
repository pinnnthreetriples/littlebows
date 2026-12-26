// The home's way from one layout to the next while the player looks at it: a discount came or ended, and the wheel gives the plate its room
// or takes it back (scenes/homeFit.ts `stack`). Everything is laid out for the new place first (scenes/home.ts `layoutAll`); here the wheel, its
// light, the ticket, the cards and the backdrop only come there from where they stood, as one.
import gsap from "gsap";
import type { Container, Sprite } from "pixi.js";
import type { Layout } from "../core/layout";
import { homeLook as H } from "../design/parts/home";
import { ease, time } from "../design/tokens";
import { lerp, smooth } from "../fx/curves";
import type { Stand } from "../games/wheel/fit";
import type { Backdrop } from "../ui/pixi/backdrop";
import type { HomeFit } from "./homeFit";

export interface GlideParts { halo: Sprite; ticket: Container; cards: Container; gifts: Container; plate: Container; backdrop: Backdrop }

export class HomeGlide {
  /** where the home's wheel stands in this frame */
  readonly wheel: Stand = { x: 0, y: 0, k: 1 };
  private way = { k: 1 };
  private tween: gsap.core.Tween | null = null;
  private was!: HomeFit;
  private to!: HomeFit;
  private l!: Layout;
  /** the plate is new: it comes in once the wheel and the cards have left its place */
  private fades = false;

  constructor(private parts: GlideParts) {}

  /** Everything stands where the layout `to` has it, a way not gone yet is dropped. */
  put(to: HomeFit, l: Layout): void {
    this.tween?.kill();
    this.tween = null;
    this.was = this.to = to;
    this.l = l;
    this.way.k = 1;
    this.step();
    this.fades = false;
  }

  /** From the layout `was` to the one just put; `fades`: with a plate that was not there. */
  from(was: HomeFit, fades: boolean): void {
    this.was = was;
    this.fades = fades;
    this.way.k = 0;
    this.step();
    this.tween = gsap.to(this.way, { k: 1, duration: time.long3, ease: ease.inOut, onUpdate: this.step, onComplete: () => (this.tween = null) });
  }

  /** At once at the end of the way. */
  end(): void {
    this.tween?.progress(1);
  }

  private step = (): void => {
    const { was, to, l } = this, { k } = this.way, { halo, ticket, cards, gifts, plate, backdrop } = this.parts, a = was.hero, b = to.hero, w = this.wheel;
    w.x = lerp(a.wheel.x, b.wheel.x, k);
    w.y = lerp(a.wheel.y, b.wheel.y, k);
    w.k = lerp(a.wheel.k, b.wheel.k, k);
    const hero = lerp(a.k, b.k, k);
    halo.position.set(lerp(a.halo.x, b.halo.x, k), lerp(a.halo.y, b.halo.y, k));
    halo.width = halo.height = H.layout.haloRef * H.layout.haloK * hero;
    ticket.position.set(lerp(was.ticket.x, to.ticket.x, k), lerp(was.ticket.y, to.ticket.y, k));
    ticket.scale.set(lerp(was.ticket.s, to.ticket.s, k));
    // the cards are laid out in their row: the row as a whole is so far from its place
    cards.y = lerp(was.cards.y - to.cards.y, 0, k);
    gifts.position.set(to.gifts.x, lerp(was.gifts.y, to.gifts.y, k));
    if (this.fades) plate.alpha = smooth(H.offerBar.fadeFrom, 1, k);
    // the backdrop is focused on the wheel
    backdrop.resize(l.width, l.height, w.x, w.y - H.comp.bdLift, hero, l.arrange === "stack");
  };
}

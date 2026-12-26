// The home's way from one layout to the next while the player looks at it: a discount came or ended, and the wheel gives the plate its room
// or takes it back (scenes/homeFit.ts `stack`). Everything is laid out for the new place first (scenes/home.ts `layoutAll`); here the wheel, its
// light, the ticket, the cards and the backdrop only come there from where they stood, as one.
import gsap from "gsap";
import type { Container, Sprite } from "pixi.js";
import type { Layout } from "../core/layout";
import { homeLook as H } from "../design/parts/home";
import { ease, time } from "../design/tokens";
import type { Stand } from "../games/wheel/fit";
import type { Backdrop } from "../ui/pixi/backdrop";
import type { HomeFit } from "./homeFit";

export class HomeGlide {
  /** where the home's wheel stands in this frame */
  readonly wheel: Stand = { x: 0, y: 0, k: 1 };
  private way: gsap.core.Timeline | null = null;
  private fit!: HomeFit;
  private l!: Layout;

  constructor(private halo: Sprite, private ticket: Container, private cards: Container, private gifts: Container, private plate: Container, private backdrop: Backdrop) {}

  /** Everything stands where the layout `fit` has it. */
  put(fit: HomeFit, l: Layout): void {
    this.end();
    this.fit = fit;
    this.l = l;
    Object.assign(this.wheel, fit.hero.wheel);
    this.ticket.position.copyFrom(fit.ticket);
    this.ticket.scale.set(fit.ticket.s);
    this.gifts.position.copyFrom(fit.gifts);
    this.light();
  }

  /** From the layout `was` to the one just put; `fresh`: with a plate that was not there, it comes in once its place is free. */
  from({ hero, ticket: { x, y, s }, cards, gifts }: HomeFit, fresh: boolean): void {
    const duration = time.long3, at = duration * H.offerBar.fadeFrom;
    this.way = gsap.timeline({ defaults: { duration, ease: ease.inOut }, onUpdate: this.light })
      .from(this.wheel, { ...hero.wheel }, 0)
      .from(this.ticket, { x, y }, 0)
      .from(this.ticket.scale, { x: s, y: s }, 0)
      // the cards are laid out in their row: the row as a whole is so far from its place
      .from(this.cards, { y: cards.y - this.fit.cards.y }, 0)
      .from(this.gifts, { y: gifts.y }, 0);
    if (fresh) this.way.from(this.plate, { alpha: 0, duration: duration - at }, at);
    this.light();
  }

  /** At once at the end of the way. */
  end(): void {
    this.way?.progress(1);
    this.way = null;
  }

  /** The light behind the wheel and the backdrop, focused on it, go with it. */
  private light = (): void => {
    const { wheel: w, halo, l } = this, { k, wheel, halo: h } = this.fit.hero, u = w.k / wheel.k;
    halo.position.set(w.x + (h.x - wheel.x) * u, w.y + (h.y - wheel.y) * u);
    halo.width = halo.height = H.layout.haloRef * H.layout.haloK * k * u;
    this.backdrop.resize(l.width, l.height, w.x, w.y - H.comp.bdLift, k * u, l.arrange === "stack");
  };
}

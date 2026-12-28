// The first-visit tutorial (owner 2026-12-15): four steps over the home, each one tap. 1 — the welcome window, its list read point by point; 2 — the
// wheel with its «КРУТИТЬ» lit and a hint beside it; 3 — the edge tab, the way to the secret room, lit with a hand that pokes it: the player taps it
// and the home slides to the door (owner 2026-12-22); 4 — the door lit, with what the room plays for and where a key comes from; its «ПОНЯТНО» closes the tutorial and the home slides back to the wheel. The dim
// over the home eats every tap (only the tutorial's own buttons answer); Telegram's Back and finishing the last
// step set the device's «done» flag. What is lit comes from the home's live objects every frame, so the window follows a
// resize and the wheels' moves. All of its look is design/parts/intro.ts.
import gsap from "gsap";
import { Container, Rectangle } from "pixi.js";
import { app } from "../../core/app";
import { onFrame } from "../../core/loop";
import { popOverlay, pushOverlay } from "../../core/nav";
import { probeHook } from "../../core/probe";
import { haptic } from "../../core/telegram";
import { freeRoom } from "../../core/layout";
import { layout, onLayout } from "../../core/viewport";
import { stopTweens } from "../../core/tweens";
import { introLook } from "../../design/parts/intro";
import { accountPays, getRoom } from "../../services/game";
import { markIntroDone } from "../../services/intro";
import { t as tr } from "../../services/i18n";
import { Card } from "./card";
import { around, Lit, type Spot } from "./lit";
import { TapHand } from "./tapHand";
import { pressable } from "../pixi/kit";
import { Welcome } from "./welcome";

// what the home needs to open it, in the same late download
export { introLook };
export * as lit from "./lit";

const I = introLook;

export interface IntroHooks {
  /** the container the tutorial goes on top of (the home's root) */
  parent: Container;
  /** the wheel with its «КРУТИТЬ» ticket, live on the screen */
  wheel(): Spot;
  /** makes sure the night slide (the secret room's wheel, a swipe from the day's) is there; false when it cannot */
  night(): Promise<boolean>;
  /** the edge tab, the way to it, live on the screen */
  nightSpot(): Spot | null;
  /** slides the home to the door; false when it cannot */
  toDoor(): Promise<boolean>;
  /** the door on its slide */
  doorSpot(): Spot | null;
  /** the tutorial is over: the home is free again */
  closed(): void;
}

/** the room wheel's biggest star prize, from the data the server sent (0 when the client has none) */
export function roomTop(): number {
  return getRoom().reduce((m, p) => (p.kind === "stars" ? Math.max(m, p.n) : m), 0);
}

export class Intro {
  readonly root = new Container({ label: "intro" });
  private lit = new Lit();
  private welcome: Welcome;
  private card: Card | null = null;
  /** step 3: the hand that pokes the tab, and where a tap counts */
  private hand: TapHand | null = null;
  private zone: Container | null = null;
  private step = 0;
  private spot: (() => Spot | null) | null = null;
  /** the window's openness and the dim's darkness */
  private v = { win: 0, dim: 0 };
  private moving = false;
  private ended = false;
  private stops: (() => void)[] = [];
  private tl: gsap.core.Timeline | null = null;
  private size = { w: 0, h: 0, res: 0 };

  constructor(private hooks: IntroHooks) {
    this.welcome = new Welcome(
      { title: tr("intro.welcome"), big: tr("intro.big"), body: [tr("intro.text"), ...(accountPays() ? [tr("stars.buyToo")] : [])].join(" "), go: tr("intro.go") },
      () => void this.next(),
    );
    this.root.eventMode = "static";
    this.root.addChild(this.lit, this.welcome);
    this.welcome.alpha = 0;
    this.lit.fade = 0;
  }

  /** shows the first step */
  open(): void {
    this.hooks.parent.addChild(this.root);
    // Telegram's Back (and the browser's) closes the tutorial
    pushOverlay("modal", "intro", () => void this.end());
    this.fit();
    this.stops.push(onFrame(this.frame), onLayout(() => this.fit()));
    this.step = 1;
    // what the checks read: the step, the lit window's box, the card's box (screen px)
    probeHook("intro", () => {
      const spot = this.spot?.() ?? null, c = this.card?.panelBox();
      return { step: this.step, point: this.welcome.point, win: this.v.win, spot: spot && around(spot), card: c, shapes: spot };
    });
    const W = I.welcome.in;
    this.tl = gsap.timeline();
    this.tl.to(this.v, { dim: 1, duration: I.dim.fade }, 0);
    this.tl.fromTo(this.welcome.scale, { x: W.from, y: W.from }, { x: W.to, y: W.to, duration: W.duration, ease: W.ease }, W.delay);
    this.tl.to(this.welcome, { alpha: 1, duration: W.duration }, W.delay);
    this.tl.call(() => this.welcome.stars.enter(), [], W.delay);
  }

  /** the screen's size or density changed (or the tutorial just opened): the canvas, the hit area and the layouts follow */
  private fit(): void {
    const l = layout(), res = app.renderer.resolution;
    this.size = { w: l.width, h: l.height, res };
    this.lit.resize(l.width, l.height, res);
    this.root.hitArea = new Rectangle(0, 0, l.width, l.height);
    this.welcome.fit(freeRoom(l, l.margin), l.arrange);
    this.card?.loose();
  }

  private frame = (dt: number, now: number): void => {
    if (this.ended) return;
    const t = now / 1000;
    const res = app.renderer.resolution;
    if (res !== this.size.res) this.fit();
    this.lit.fade = this.v.dim;
    const spot = this.spot?.() ?? null;
    this.lit.draw(spot, this.v.win, t);
    if (this.welcome.visible) this.welcome.update(dt, t);
    const card = this.card;
    if (card && spot) {
      card.update(t);
      const b = around(spot);
      if (card.moved(b)) {
        const l = layout();
        card.place(b, spot, freeRoom(l, I.card.edge));
        this.aim(b, l.width);
      }
    }
  };

  /** the hand's fingertip and the tap's zone follow the lit tab (at the right edge, or the left one for right-to-left) */
  private aim(b: { x: number; y: number; w: number; h: number }, W: number): void {
    if (!this.hand || !this.zone) return;
    const H = I.hand, right = b.x + b.w / 2 > W / 2;
    this.hand.point(b.x + b.w * (right ? H.at.x : 1 - H.at.x), b.y + b.h * H.at.y, right ? 1 : -1); // not-look: which way it points
    this.zone.hitArea = new Rectangle(right ? b.x - H.reach.x : b.x, b.y, b.w + H.reach.x, b.h + H.reach.y);
  }

  private async next(): Promise<void> {
    if (this.moving || this.ended) return;
    this.moving = true;
    haptic("press");
    try {
      if (this.step === 1) await this.toWheel();
      else if (this.step === 2) await this.toNight();
      else if (this.step === 3) await this.toDoor();
    } finally {
      this.moving = false;
    }
  }

  /** the old step's words go (and its window closes), the new step's come */
  private async out(): Promise<void> {
    // a step still coming stops where it is and goes from there: a quick tap is never lost
    this.tl?.kill();
    const tl = (this.tl = gsap.timeline());
    const old = this.step === 1 ? this.welcome : this.card;
    if (this.v.dim < 1) tl.to(this.v, { dim: 1, duration: I.dim.fade }, 0);
    if (old) tl.to(old, { alpha: 0, duration: I.card.out.duration, ease: I.card.out.ease }, 0);
    if (this.hand) tl.to(this.hand, { alpha: 0, duration: I.card.out.duration, ease: I.card.out.ease }, 0);
    if (this.step > 1) tl.to(this.v, { win: 0, duration: I.card.out.duration, ease: I.card.out.ease }, 0);
    await tl;
    this.dropHand();
    this.welcome.visible = false;
    this.card?.destroy({ children: true });
    this.card = null;
  }

  private dropHand(): void {
    this.hand?.dispose();
    this.zone?.destroy();
    this.hand = this.zone = null;
  }

  private into(text: string, button: string | undefined, onTap: () => void, spot: () => Spot | null): void {
    if (this.ended) return;
    const card = new Card(text, button, onTap, !button);
    card.alpha = 0;
    this.card = card;
    this.root.addChild(card);
    this.spot = spot;
    if (!button) this.askTap(onTap);
    const C = I.card.in;
    const tl = (this.tl = gsap.timeline());
    if (this.hand) tl.to(this.hand, { alpha: 1, duration: C.duration }, I.step.gap);
    tl.to(this.v, { win: 1, duration: I.window.open, ease: I.window.openEase }, I.step.gap);
    tl.to(card, { alpha: 1, duration: C.duration }, I.step.gap);
    tl.fromTo(card.body, { y: C.rise }, { y: 0, duration: C.duration, ease: C.ease }, I.step.gap);
  }

  /** a step without a button: the player taps the lit object itself, and the hand shows it */
  private askTap(onTap: () => void): void {
    this.zone = new Container({ label: "introTap" });
    pressable(this.zone, onTap, { scale: 1 });
    this.hand = new TapHand();
    this.hand.alpha = 0;
    this.root.addChild(this.zone, this.hand);
  }

  private async toWheel(): Promise<void> {
    // the night slide is got ready while the wheel is read
    void this.hooks.night().catch(() => false);
    await this.out();
    this.step = 2;
    this.into(tr("intro.wheel"), tr("intro.next"), () => void this.next(), () => this.hooks.wheel());
  }

  private async toNight(): Promise<void> {
    const top = roomTop();
    const ok = top > 0 && (await this.hooks.night().catch(() => false));
    // no room's numbers or no night slide to show: the tutorial ends here, not on a step that has nothing to say
    if (!ok) return void this.end();
    await this.out();
    this.step = 3;
    this.into(tr("intro.tap"), undefined, () => void this.next(), () => this.hooks.nightSpot());
  }

  /** the tab is tapped: the home slides to the door under the same dim (it never lightens between the steps), then the door is lit */
  private async toDoor(): Promise<void> {
    await this.out();
    this.spot = null;
    if (this.ended) return;
    if (!(await this.hooks.toDoor().catch(() => false))) return void this.end();
    this.step = 4;
    this.into(tr("intro.room"), tr("intro.ok"), () => void this.end(), () => this.hooks.doorSpot());
  }

  /** closes the tutorial (any step): the flag is set, the dim goes, the home is free again */
  async end(): Promise<void> {
    if (this.ended) return;
    this.ended = true;
    markIntroDone();
    popOverlay("intro");
    this.tl?.kill();
    gsap.to(this.root, { alpha: 0, duration: I.card.out.duration, ease: I.card.out.ease });
    await new Promise<void>((r) => gsap.delayedCall(I.card.out.duration, r));
    this.dispose();
    this.hooks.closed();
  }

  dispose(): void {
    this.ended = true;
    for (const s of this.stops) s();
    this.stops = [];
    probeHook("intro", null);
    this.tl?.kill();
    stopTweens(this.root, this.v, this.welcome, this.welcome.scale);
    this.dropHand();
    this.welcome.still();
    this.lit.dispose();
    this.root.destroy({ children: true, context: true });
  }
}

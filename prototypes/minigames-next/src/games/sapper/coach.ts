// «Сапёр»'s first-game lesson (owner 2026-12-19): instead of words over the field, two steps of the player's first game, once
// for every player (services/intro.ts). 1 — the middle hat lit, a card: the hats hide prizes, tap one (any hat takes the tap,
// the dim does not stop it); 2 — when the first hat has opened and its prize lies in its nest: the nests lit, a card: three of
// a kind win, the bomb burns the game; «ПОНЯТНО» ends the lesson (the dim takes every other tap then). After it the player
// only taps. The window and the card are the home's tutorial (ui/intro); the numbers design/parts/sapper.ts `coach`.
import gsap from "gsap";
import { Container, Rectangle } from "pixi.js";
import { app } from "../../core/app";
import { popOverlay, pushOverlay } from "../../core/nav";
import { haptic } from "../../core/telegram";
import { layout } from "../../core/viewport";
import { introLook } from "../../design/parts/intro";
import { sapperLook } from "../../design/parts/sapper";
import { markSapperIntroDone } from "../../services/intro";
import { t as tr } from "../../services/i18n";
import { Card } from "../../ui/intro/card";
import { around, Lit, type Spot } from "../../ui/intro/lit";

const I = introLook, C = sapperLook.coach;

export interface CoachHooks {
  /** the layer the lesson goes on (over the field and the wallet, under the windows) */
  parent: Container;
  /** the hat the first step lights, and the nests, on the screen now */
  hat(): Spot;
  nests(): Spot;
}

export class Coach {
  readonly root = new Container({ label: "coach" });
  private lit = new Lit();
  private card: Card | null = null;
  /** 1: tap a hat; 2: the nests; 0: between them, or over */
  private step: 0 | 1 | 2 = 0;
  /** the first hat is open: the nests' step waits for the field to stand still */
  private waits = false;
  private spot: (() => Spot) | null = null;
  /** the window's openness and the dim's darkness */
  private v = { win: 0, dim: 0 };
  private ended = false;
  private tl: gsap.core.Timeline | null = null;
  private res = 0;
  private placed = "";

  constructor(private hooks: CoachHooks) {
    this.root.eventMode = "none";
    this.root.visible = false;
    this.root.addChild(this.lit);
    hooks.parent.addChild(this.root);
  }

  /** something of the lesson is on the screen or moving (the scene keeps the picture drawn then) */
  get busy(): boolean {
    return this.root.visible;
  }
  /** the nests' step is up: the field takes no tap until its «ПОНЯТНО» */
  get holds(): boolean {
    return this.step === 2;
  }
  /** the nests' step waits for the field to stand still */
  get waiting(): boolean {
    return this.waits && !this.ended;
  }
  /** what the checks read */
  report(): { step: number; card: string; waits: boolean } {
    return { step: this.step, card: this.card ? this.card.label : "", waits: this.waits };
  }

  /** the first step, once the hats have landed */
  open(): void {
    if (this.ended) return;
    this.tl = gsap.timeline().call(() => this.into(1, tr("sapper.coach.pick"), undefined, () => this.hooks.hat()), [], C.first);
  }

  /** the first hat is tapped: the first step goes (the nests' step comes when that hat has opened) */
  picked(): void {
    if (this.ended || this.waits || this.step === 2) return;
    this.waits = true;
    void this.out();
  }

  /** the first hat has opened and the field stands still: the nests' step (`last`: that hat ended the game, nothing to say) */
  opened(last: boolean): void {
    if (!this.waiting) return;
    this.waits = false;
    if (last) return void this.end();
    this.into(2, tr("sapper.coach.nest"), tr("intro.ok"), () => this.hooks.nests());
  }

  /** the screen's size changed: the canvas and the hit area follow */
  fit(): void {
    const l = layout(), res = app.renderer.resolution;
    this.res = res;
    this.lit.resize(l.width, l.height, res);
    this.root.hitArea = new Rectangle(0, 0, l.width, l.height);
    this.placed = "";
  }

  update(now: number): void {
    if (!this.root.visible) return;
    if (app.renderer.resolution !== this.res) this.fit();
    const t = now / 1000, spot = this.spot?.() ?? null;
    this.lit.fade = this.v.dim * C.dim;
    this.lit.draw(spot, this.v.win, t);
    const card = this.card;
    if (!card || !spot) return;
    card.update(t);
    const b = around(spot), key = `${Math.round(b.x)}|${Math.round(b.y)}|${Math.round(b.w)}|${Math.round(b.h)}`;
    if (key === this.placed) return;
    this.placed = key;
    const l = layout();
    card.place(b, spot, l.width, l.safe.top + I.card.edge, l.height - l.safe.bottom - I.card.edge, l.margin);
  }

  /** a step comes: the dim, the window round its object, its card */
  private into(step: 1 | 2, text: string, button: string | undefined, spot: () => Spot): void {
    if (this.ended) return;
    this.tl?.kill(); // a step still going ends now (its card is dropped)
    this.step = step;
    this.spot = spot;
    this.placed = "";
    // the first step lets the taps through (any hat takes the first one); the second takes them all but its button's
    this.root.eventMode = button ? "static" : "none";
    if (button) pushOverlay("modal", "sapperCoach", () => void this.end());
    const card = (this.card = new Card(text, button, button ? () => void this.end() : undefined));
    card.label = `coach${step}`;
    card.alpha = 0;
    this.root.addChild(card);
    if (!this.res) this.fit();
    this.root.visible = true;
    const R = I.card.in, tl = (this.tl = gsap.timeline());
    tl.to(this.v, { dim: 1, duration: I.dim.fade }, 0);
    tl.to(this.v, { win: 1, duration: I.window.open, ease: I.window.openEase }, 0);
    tl.to(card, { alpha: 1, duration: R.duration }, I.step.gap);
    tl.fromTo(card.body, { y: R.rise }, { y: 0, duration: R.duration, ease: R.ease }, I.step.gap);
  }

  /** the step on the screen goes: its card, its window and the dim */
  private out(): Promise<void> {
    this.tl?.kill(); // a step still coming stops where it is and goes from there
    const card = this.card, O = I.card.out;
    this.root.eventMode = "none";
    this.step = 0;
    return new Promise((done) => {
      const tl = (this.tl = gsap.timeline({ onComplete: () => (this.drop(card), done()), onInterrupt: () => (this.drop(card), done()) }));
      if (card) tl.to(card, { alpha: 0, duration: O.duration, ease: O.ease }, 0);
      tl.to(this.v, { win: 0, dim: 0, duration: O.duration, ease: O.ease }, 0);
    });
  }
  /** a step's card is gone (the lesson hides when no newer step came meanwhile) */
  private drop(card: Card | null): void {
    if (card && !card.destroyed) card.destroy({ children: true });
    if (this.card !== card) return;
    this.card = null;
    this.spot = null;
    this.root.visible = false;
  }

  /** the lesson is over (its «ПОНЯТНО», Back, or the first game ended at its first hat): the flag is set, nothing of it stays */
  async end(): Promise<void> {
    if (this.ended) return;
    this.ended = true;
    this.waits = false;
    markSapperIntroDone();
    if (this.step === 2) {
      popOverlay("sapperCoach");
      haptic("press");
    }
    await this.out();
  }

  dispose(): void {
    this.ended = true;
    if (this.step === 2) popOverlay("sapperCoach");
    this.tl?.kill();
    gsap.killTweensOf([this.v, this.card, this.card?.body]);
    this.lit.dispose();
    this.root.destroy({ children: true });
  }
}

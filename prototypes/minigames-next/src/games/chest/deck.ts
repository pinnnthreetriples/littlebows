// The deck on its carnival stage (owner's approved mock-up «Карнавальная сцена», 2026-12-14). The won cards stack on a
// podium under an arch; the player drags the top card LEFT to SELL it (it bursts into a key that flies to the key nest
// under the podium, nest.ts) or RIGHT to KEEP it (it slides into an envelope that flies to the «ОСТАВИТЬ» button), one card at a time.
// The card follows the finger 1:1 and tilts; the tag and the colour wash of that side and its button grow with the
// distance; past the threshold or with a fast flick the choice is made, otherwise the card springs back. A tap on one
// of the two buttons decides too. The nest says what a sale gives (its hint); after the first key it says so, then closes.
// Directions keep their meaning in right-to-left languages, as in the old deck.
// Each choice is reported (onChoice) at once, so the scene can store it; the server gets the whole deck at the end
// (summary.ts). Cards decided before a reload are counted (their keys too) and not shown.
import gsap from "gsap";
import { Container, Rectangle, Sprite, type FederatedPointerEvent } from "pixi.js";
import { ease, quality, time } from "../../design/tokens";
import { deckLook } from "../../design/parts/deck";
import { peekLook } from "../../design/parts/peek";
import { uiLook } from "../../design/parts/ui";
import { release, type SwipeKind } from "./swipe";
import { D2R } from "../../fx/curves";
import { glow } from "../../fx/textures";
import type { Step } from "../../core/ahead";
import { cue, sfx } from "../../core/sound";
import { haptic } from "../../core/telegram";
import { settings } from "../../core/quality";
import { probeHook } from "../../core/probe";
import { onCancel } from "../../core/pointer";
import { stopTweens } from "../../core/tweens";
import { pic, warmWord } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { sameSize } from "../../ui/pixi/sticker";
import { rnd, spray, tk, type Env } from "./common";
import { CARD_W, VideoCard } from "./card";
import { keepInEnvelope } from "./envelope";
import { KeyNest } from "./nest";
import { Scenery } from "./scenery";

export interface Geo {
  cx: number;
  /** the card zone's scale (1 on a 844-tall screen), the facing card's container scale */
  s: number; face: number;
  /** how far the plaque is drawn up on a short screen */
  lift: number;
  /** the facing card's centre */
  foc: { x: number; y: number };
}
const G = deckLook.geo, L = deckLook.layout, M = deckLook.motion, U = M.unit;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** when the finger was there: the input event's own time (a slow frame delivers it late, the flick speed stays true) */
const stamp = (e: FederatedPointerEvent): number => (e.nativeEvent as Event | undefined)?.timeStamp ?? performance.now();

/** the card zone: between the plaque and the hint bubble, the card stands its full size above the zone's bottom */
export function fit(w: number, h: number): Geo {
  const cx = w / 2, bottom = h - G.zoneBottom, span = G.below + G.above;
  // a short screen: the card stops shrinking at minS, and the zone's top rises with the plaque (up to zoneTopLow)
  const top = Math.min(G.zoneTop, Math.max(G.zoneTopLow, bottom - span * G.minS));
  const s = clamp((bottom - top) / span, G.minS, 1);
  return { cx, s, lift: G.zoneTop - top, face: (s * G.cardW) / CARD_W, foc: { x: cx, y: bottom - G.below * s } };
}

type Kind = SwipeKind;

/** a choice button's width: the 390 phone's, narrower on a narrower screen (`w`) so that both stand inside the margins */
const buttonW = (w: number): number => Math.min(L.choice.w, (w - L.choice.side * 2 - L.choice.gutter) / 2);
/** ПРОДАТЬ (violet, a key) or ОСТАВИТЬ (blue, the video goes to the chat) */
const choiceButton = (k: Kind, bw: number, onTap?: () => void): LampButton => k === "s"
  ? new LampButton(tk("deck.sell"), bw, { choice: { glass: "violet", icon: "nt_key", iconSize: "key", short: tk("deck.sell.short") }, onTap })
  : new LampButton(tk("deck.keep"), bw, { choice: { glass: "blue", icon: "ic_video", iconSize: "video" }, onTap });
/** the nest, as wide as the buttons' row; its two lines before the first sale say what a sale gives */
const keyNest = (w: number, sold: number, run: Env["run"]): KeyNest => {
  // the words the deck says later: a page is sent whole for every new letter, and these came while the first key lands and the summary opens
  if (!sold) for (const [role, key] of [["name", "deck.firstKey"], ["line", "deck.firstKeyRoom"]] as const) warmWord(role, tk(key));
  for (const key of ["deck.sumRoom", "deck.sumChat", "deck.sumBoth"] as const) warmWord("text", tk(key));
  return new KeyNest(2 * buttonW(w) + L.choice.gutter, sold ? null : { l1: tk("deck.hintSell"), l2: tk("deck.hintRoom") }, sold, run);
};
/** What a deck on a w × h stage is made of (its letters, its glasses, its frames: drawn once and kept), one piece a step: made while the
 *  win window waits for its tap (core/ahead.ts), the deck finds them. Needs the chest's pictures. */
export function deckAhead(w: number, h: number): Step[] {
  const gone = (c: Container): void => c.destroy({ children: true, context: true }), bw = buttonW(w);
  return [
    () => gone(new VideoCard(0, "", fit(w, h).face)),
    () => gone(keyNest(w, 0, (fn) => fn())),
    () => gone(choiceButton("s", bw)),
    () => gone(choiceButton("g", bw)),
  ];
}

export class Deck {
  readonly geo: Geo;
  readonly cards: VideoCard[];
  readonly fan = new Container({ label: "fan" });
  /** the ui above the camera: the key nest, the flying keys, the hand */
  readonly pui = new Container({ label: "deckUi" });
  /** the two choice buttons (the summary fades them) */
  readonly buttons = new Container({ label: "deckButtons" });
  readonly scenery: Scenery;
  order: number[] = [];
  readonly finished: Promise<void>;
  private end!: () => void;
  private busy = true;
  private ended = false;
  /** how many cards were sold / kept (counted when decided) */
  private chosen: Record<Kind, number> = { s: 0, g: 0 };
  private readonly early: (readonly [number, Kind])[];
  private choice!: Record<Kind, LampButton>;
  /** the one place for the keys (nest.ts); it also carries the hint until the first key */
  readonly nest: KeyNest;
  /** keys in the air (the summary waits for them) */
  private flying = 0;
  private waiting = false;
  private hand: Sprite | null = null;
  private handTl: gsap.core.Timeline | null = null;
  private drag: { card: VideoCard; x0: number; y0: number; home: { x: number; y: number }; dx: number; from: number; hist: { t: number; x: number }[] } | null = null;
  private touched = false;
  /** ids of the sold cards (now and before a reload), for the server */
  readonly soldIds: number[] = [];
  /** the blurred preview (games/chest/peek.ts): the facing card turns over and shows its piece, again on a tap */
  peek = false;
  private turning: gsap.core.Timeline | null = null;

  /** `decided`: card id -> choice made before a reload (those cards are counted and not shown)
   *  (old deck.js «+ СЮРПРИЗ»), it is shown only by the first-key scene */
  constructor(private env: Env, items: { id: number; name: string }[], private onChoice?: (id: number, kind: Kind) => void, decided: ReadonlyMap<number, Kind> = new Map()) {
    this.geo = fit(env.w, env.h);
    this.fan.sortableChildren = true;
    this.cards = items.map((it) => new VideoCard(it.id, it.name, this.geo.face));
    this.order = items.map((_, i) => i).filter((i) => !decided.has(items[i].id));
    this.early = items.map((it, i) => [i, decided.get(it.id)] as const).filter((x): x is readonly [number, Kind] => !!x[1]);
    this.finished = new Promise((r) => (this.end = r));
    this.cards.forEach((c, i) => {
      c.visible = false;
      c.eventMode = "none";
      c.cursor = "grab";
      c.hitArea = new Rectangle(c.hit.x, c.hit.y, c.hit.w, c.hit.h);
      c.on("pointerdown", (e) => env.run(() => this.down(i, e)));
      c.on("globalpointermove", (e) => this.move(i, e));
      c.on("pointerup", (e) => env.run(() => this.up(i, e)));
      c.on("pointerupoutside", (e) => env.run(() => this.up(i, e)));
      this.fan.addChild(c);
    });
    // the key nest: empty or with the keys of cards decided before a reload; the hint until the first sale (it comes in
    // when the buttons do)
    const sold = this.early.filter(([, k]) => k === "s").length;
    // on the buttons' grid: as wide as their row, `gap` above their tops (owner 2026-12-18: «отступы проверь»)
    const C = L.choice, CR = uiLook.lampButton.choice.ratio, btnTop = env.h - C.bottom - (buttonW(env.w) * CR.h) / CR.w / 2;
    // exactly the row's width: on a screen wider than the phone the buttons stop growing, and the hint stood out past them
    // (owner 2026-12-18: «плашка слишком широкая по отношению к кнопкам»)
    this.nest = keyNest(env.w, sold, env.run);
    this.nest.position.set(this.geo.cx, btnTop - L.nest.gap - this.nest.frame.h / 2);
    const P = deckLook.stage.plaque;
    this.scenery = new Scenery(this.geo.cx, this.geo.foc, this.geo.s, Math.min(this.nest.frame.y - L.nest.pad.gap, P.y + P.h - this.geo.lift));
    this.nest.alpha = 0;
    this.pui.addChild(this.nest);
    probeHook("deck", () => ({ left: this.order.length, sold: this.chosen.s, kept: this.chosen.g, keys: this.nest.count, flying: this.flying, busy: this.busy, nest: this.nest.frame, buttons: this.choice ? { s: rectOf(this.choice.s), g: rectOf(this.choice.g) } : null }));
    this.pui.once("destroyed", () => probeHook("deck", null));
  }

  /** stack slot of the card at depth k (0 = facing) */
  slot(k: number): { x: number; y: number; s: number; r: number; a: number } {
    const g = this.geo, S = G.slot, q = Math.min(k, S.max);
    return { x: g.foc.x + q * S.dx * g.s, y: g.foc.y - q * S.dy * g.s, s: g.face * (1 - q * S.scale), r: q ? (q % 2 ? S.rot : -S.rot) * D2R : 0, a: k > S.max ? 0 : 1 };
  }

  /** cards [from, from + max) leave the open chest (or the light) as a fan (old: from (x, y-12), angle -90 + o*27 degrees) */
  fanOut(tl: gsap.core.Timeline, at: number, x: number, y: number, size: number, from = 0): void {
    const F = M.fan, n = this.cards.length, K = Math.min(n - from, F.max), RX = Math.min(size / 2 + F.rx, (this.env.w / 2 - F.rxMargin) / F.rxDiv), RY = Math.min(size / 2 + F.ry, y - size * F.ryK - F.ryMargin);
    const fs = (F.scale * F.scaleW) / CARD_W;
    for (let k = 0; k < K; k++) {
      const c = this.cards[from + k], o = k - (K - 1) / 2, a = (F.arcStart + o * F.spread) * D2R;
      c.zIndex = from + k;
      const t = at + k * F.gap;
      // the card shows only when its flight starts (set at build time it sat tiny on the chest's lock from the first frame)
      tl.set(c, { visible: true, x, y: y - F.startY, rotation: (o * F.rotSpread + F.rotBase) * D2R }, t);
      tl.set(c.scale, { x: F.startScale, y: F.startScale }, t);
      tl.to(c, { x: x + Math.cos(a) * RX, y: y - F.startY + Math.sin(a) * RY, rotation: o * F.rotEnd * D2R, duration: F.duration, ease: ease.pop }, t);
      tl.to(c.scale, { x: fs, y: fs, duration: F.duration, ease: ease.pop }, t);
      tl.to(c, { y: `-=${F.bob}`, duration: F.bobBase + k * F.bobGap, ease: ease.wave, yoyo: true, repeat: 1 }, t + F.bobStart);
    }
  }

  /** all cards gather on the podium (the last one first, so the top card lands on top), the stage comes in */
  deal(): void {
    for (const [idx, kind] of this.early) {
      this.chosen[kind]++;
      if (kind === "s") this.soldIds.push(this.cards[idx].id);
    }
    const n = this.order.length, g = this.geo;
    this.fan.zIndex = 1;
    this.scenery.show(M.stageIn);
    this.setCount();
    this.order.forEach((idx, k) => {
      const c = this.cards[idx], s = this.slot(k);
      if (!c.visible) {
        c.visible = true;
        c.position.set(g.cx, this.env.h / 2 - M.fan.startY);
        c.scale.set(M.fan.startScale);
        c.rotation = M.deal.rot * D2R;
      }
      // the opening's fan (its bob may still run) lets go of the card
      stopTweens(c, c.scale);
      c.alpha = 1;
      c.zIndex = M.deal.zBase + n - k;
      const d = (n - 1 - k) * M.deal.gap;
      gsap.to(c, { x: s.x, y: s.y, rotation: s.r, alpha: s.a, duration: M.deal.duration, delay: d, ease: ease.pop });
      gsap.to(c.scale, { x: s.s, y: s.s, duration: M.deal.duration, delay: d, ease: ease.pop });
    });
    gsap.delayedCall(M.deal.readyBase + n * M.deal.gap, () => this.env.run(() => this.ready()));
  }

  private ready(): void {
    this.buildButtons();
    this.busy = false;
    for (const i of this.order) this.cards[i].eventMode = "static";
    this.showNest();
    if (!this.early.length) this.showHand();
    if (!this.order.length) this.finishSoon();
    this.rest();
    this.peekTop();
  }

  /** the facing card turns over and plays its piece (again on a tap); a card without one stays as it is */
  private peekTop(): void {
    if (!this.peek || this.ended) return;
    const c = this.cards[this.order[0]];
    if (!c) return;
    this.turning?.progress(1).kill();
    this.turning = c.turnOver(peekLook.card.delay);
  }

  /** the two choice buttons: ПРОДАТЬ (violet, a key) and ОСТАВИТЬ (blue, the video goes to the chat) */
  private buildButtons(): void {
    const C = L.choice, R = M.ready, y = this.env.h - C.bottom;
    const bw = buttonW(this.env.w), dx = (bw + C.gutter) / 2;
    this.choice = {
      s: choiceButton("s", bw, () => this.env.run(() => this.tapSide("s"))),
      g: choiceButton("g", bw, () => this.env.run(() => this.tapSide("g"))),
    };
    // one row, one size of letters
    sameSize([this.choice.s.word, this.choice.g.word]);
    (["s", "g"] as const).forEach((k, i) => {
      const b = this.choice[k];
      b.position.set(this.geo.cx + (k === "s" ? -dx : dx), y);
      this.buttons.addChild(b);
      gsap.fromTo(b, { y: y + R.buttonsRise, alpha: 0 }, { y, alpha: 1, duration: time.long1, ease: ease.pop, delay: i * R.gap });
    });
  }

  /** the nest comes in with the buttons: empty (its hint on), or with the keys already won */
  private showNest(): void {
    const R = M.nest.in, n = this.nest, y = n.y;
    gsap.fromTo(n, { alpha: 0, y: y + R.rise }, { alpha: 1, y, duration: time.long3, ease: ease.popStrong, delay: R.delay });
    gsap.fromTo(n.scale, { x: R.from, y: R.from }, { ...U, duration: time.long3, ease: ease.popStrong, delay: R.delay });
  }

  /** a hand shows the swipe (left, then right) until the player touches the deck */
  private showHand(): void {
    const c = this.cards[this.order[0]];
    if (!c || this.touched) return;
    const S = M.hand, g = this.geo, hx = g.foc.x + L.hand.dx, h = pic("hd_hand", L.hand.size);
    h.position.set(hx, g.foc.y + L.hand.dy);
    h.alpha = 0;
    h.zIndex = M.topZ;
    this.pui.addChild(h);
    this.hand = h;
    const lean = () => this.lean(c, c.x - g.foc.x);
    this.handTl = gsap.timeline({ repeat: -1, repeatDelay: S.rest, delay: S.delay })
      .to(h, { alpha: 1, duration: S.show })
      .to(h, { x: hx + S.left, duration: S.swing, ease: ease.wave })
      .to(c, { x: g.foc.x + S.cardLeft, rotation: -S.rot * D2R, duration: S.swing, ease: ease.wave, onUpdate: lean }, M.with)
      .to(h, { x: hx + S.right, duration: S.back, ease: ease.wave }, `+=${S.hold}`)
      .to(c, { x: g.foc.x + S.cardRight, rotation: S.rot * D2R, duration: S.back, ease: ease.wave, onUpdate: lean }, M.with)
      .to(h, { x: hx, alpha: 0, duration: S.out, ease: ease.wave }, `+=${S.hold}`)
      .to(c, { x: g.foc.x, rotation: 0, duration: S.out, ease: ease.wave, onUpdate: lean }, M.with);
  }
  private hideHand(): void {
    this.touched = true;
    if (!this.hand) return;
    this.handTl?.kill();
    this.handTl = null;
    const h = this.hand, c = this.cards[this.order[0]];
    this.hand = null;
    gsap.to(h, { alpha: 0, duration: time.medium1, onComplete: () => void h.destroy() });
    if (c) {
      const s = this.slot(0);
      gsap.to(c, { x: s.x, rotation: 0, duration: time.medium1 });
      this.lean(c, 0);
    }
  }

  /** «2 / 5» on the plaque: the card in hand (a decided card counts at once) */
  private setCount(bump = false): void {
    const n = this.cards.length, done = n - this.order.length;
    this.scenery.setCount(tk("deck.cardOf", { i: Math.min(done + 1, n), n }), bump);
  }

  /** the facing card breathes while it waits */
  private rest(): void {
    const c = this.cards[this.order[0]];
    if (!c || this.ended) return;
    gsap.killTweensOf(c.body);
    gsap.fromTo(c.body, { y: 0 }, { y: M.rest.y, duration: M.rest.duration, ease: ease.wave, yoyo: true, repeat: -1 });
  }
  private calm(c: VideoCard): void {
    gsap.killTweensOf(c.body);
    gsap.to(c.body, { y: 0, duration: M.calm });
  }

  // ---- swipe ----
  private down(i: number, e: FederatedPointerEvent): void {
    if (this.busy || this.order[0] !== i) return;
    const c = this.cards[i], p = this.fan.toLocal(e.global);
    this.hideHand();
    this.calm(c);
    gsap.killTweensOf(c);
    const home = this.slot(0);
    this.drag = { card: c, x0: p.x - (c.x - home.x), y0: p.y - (c.y - home.y), home: { x: home.x, y: home.y }, dx: c.x - home.x, from: p.x, hist: [{ t: stamp(e), x: p.x }] };
    // the browser took the finger away: the card goes back, nothing is decided
    onCancel(e.pointerId, () => this.env.run(() => this.cancel(i)));
  }
  private move(i: number, e: FederatedPointerEvent): void {
    const d = this.drag;
    if (!d || this.cards[i] !== d.card) return;
    const p = this.fan.toLocal(e.global), now = stamp(e);
    // the last moments of the finger, for the flick speed (the browser sends one move per frame)
    d.hist.push({ t: now, x: p.x });
    while (d.hist.length > 2 && now - d.hist[0].t > M.drag.flickWindow * 1000) d.hist.shift();
    d.dx = p.x - d.x0;
    d.card.x = d.home.x + d.dx;
    d.card.y = d.home.y + (p.y - d.y0) * M.drag.dyK;
    d.card.rotation = d.dx * M.drag.rotK * D2R;
    this.lean(d.card, d.dx);
  }
  /** everything that grows with the distance: the tag and wash on the card, the button of that side */
  private lean(c: VideoCard, dx: number): void {
    const k = Math.min(1, Math.abs(dx) / M.drag.range), kind: Kind | null = dx < 0 ? "s" : dx > 0 ? "g" : null;
    c.lean(kind, k);
    if (!this.choice) return;
    this.choice.s.lean(kind === "s" ? k : 0);
    this.choice.g.lean(kind === "g" ? k : 0);
  }
  private up(i: number, e: FederatedPointerEvent): void {
    const d = this.drag;
    if (!d || this.cards[i] !== d.card) return;
    this.move(i, e);
    this.drag = null;
    const kind = release(d.dx, d.hist, this.fan.toLocal(e.global).x - d.from);
    if (kind) return this.decide(kind);
    this.goBack(d);
    // a tap (the finger hardly moved): the piece plays again
    if (Math.abs(d.dx) < peekLook.card.slop && !this.turning?.isActive()) this.peekTop();
  }
  private cancel(i: number): void {
    const d = this.drag;
    if (!d || this.cards[i] !== d.card) return;
    this.drag = null;
    this.goBack(d);
  }
  /** the card back to its place, its lean undone */
  private goBack(d: NonNullable<Deck["drag"]>): void {
    const D = M.drag, c = d.card;
    // the lean follows the card itself: whoever takes the card on its way back (a finger, a choice) stops both with one kill
    gsap.to(c, { x: d.home.x, y: d.home.y, rotation: 0, duration: D.back.duration, ease: D.back.ease, onUpdate: () => this.lean(c, c.x - d.home.x) });
    this.rest();
  }

  /** a tap on a button: the card leans that way, then the same choice as a swipe */
  private tapSide(kind: Kind): void {
    if (this.busy || this.ended || !this.order.length || this.drag) return;
    this.hideHand();
    const c = this.cards[this.order[0]], f = { dx: 0 }, to = (kind === "s" ? -1 : 1) * M.nudge.dx, home = this.slot(0);
    this.calm(c);
    gsap.killTweensOf(c);
    this.busy = true;
    gsap.to(f, {
      dx: to, duration: M.nudge.duration, ease: ease.out,
      onUpdate: () => {
        c.x = home.x + f.dx;
        c.rotation = f.dx * M.drag.rotK * D2R;
        this.lean(c, f.dx);
      },
      onComplete: () => this.env.run(() => { this.busy = false; this.decide(kind); }),
    });
  }

  // ---- the decision ----
  /** the choice is made: it is reported first (stored by the scene), the counter moves on, the card's show plays
   *  above the stack while the next card steps up and can be dragged almost at once */
  decide(kind: Kind): void {
    if (this.busy || this.ended || !this.order.length) return;
    this.drag = null;
    this.hideHand();
    this.turning?.progress(1).kill();
    this.turning = null;
    const idx = this.order.shift()!, c = this.cards[idx];
    this.onChoice?.(c.id, kind);
    this.chosen[kind]++;
    if (kind === "s") this.soldIds.push(c.id);
    this.busy = true;
    c.eventMode = "none";
    c.zIndex = M.topZ;
    this.calm(c);
    gsap.killTweensOf(c);
    gsap.killTweensOf(c.scale);
    this.lean(c, 0);
    c.tags[kind].alpha = 1;
    sfx(kind === "s" ? "card0" : "card1");
    haptic("press");
    this.choice[kind].flash();
    this.setCount(true);
    if (kind === "s") this.sell(c);
    else this.keep(c);
    // the next card steps up at once and takes the finger after `advance.release` (the show plays above it)
    this.advance();
  }

  /** sell: the card lifts, spins up small and bursts; a key comes out of the light and flies to the key nest */
  private sell(c: VideoCard): void {
    this.flying++;
    const S = M.sell, g = this.geo, at = { x: g.foc.x, y: g.foc.y + L.burst.dy * g.s }, env = this.env, s0 = c.scale.x;
    const tl = gsap.timeline();
    tl.to(c, { x: c.x + S.lift.dx, y: c.y + S.lift.dy, rotation: S.lift.rot * D2R, duration: S.lift.t, ease: ease.out })
      .to(c.scale, { x: s0 * S.lift.s, y: s0 * S.lift.s, duration: S.lift.t, ease: ease.out }, M.with)
      .to(c, { x: at.x, y: at.y, rotation: S.rise.rot * D2R, duration: S.rise.t, ease: ease.in })
      .to(c.scale, { x: g.face * S.rise.s, y: g.face * S.rise.s, duration: S.rise.t, ease: ease.in }, M.with)
      .to(c, { alpha: 0, duration: S.fade }, `-=${S.fadeLap}`)
      .call(() => env.run(() => this.burst(at)));
    cue(tl, "gone", tl.duration(), S.sound);
    tl
      .call(() => void (c.visible = false));
  }

  private burst(at: { x: number; y: number }): void {
    const S = M.sell, env = this.env, g = this.geo;
    spray(env, S.stars.n, "fx_star", at.x, at.y, S.stars.k);
    spray(env, S.glints.n, "fx_glint", at.x, at.y, S.glints.k);
    haptic("land");
    const ring = new Sprite(glow());
    ring.anchor.set(0.5);
    ring.blendMode = "add";
    ring.position.copyFrom(at);
    const rk = (L.burst.ring * g.s) / ring.texture.width;
    ring.scale.set(rk * S.ring.from);
    this.pui.addChild(ring);
    gsap.to(ring.scale, { x: rk * S.ring.to, y: rk * S.ring.to, duration: S.ring.t, ease: ease.out });
    gsap.to(ring, { alpha: 0, duration: S.ring.t, ease: ease.out, onComplete: () => void ring.destroy() });
    this.fly(at);
  }

  /** the key comes out of the burst, flies on a curve over the cards into
   *  the nest's socket and lights it; the trail of glints behind it. It never holds the swipe: the next card is up. */
  private fly(at: { x: number; y: number }): void {
    const S = M.sell, K = S.key, env = this.env, g = this.geo, nest = this.nest, art = nest.art;
    const w0 = L.burst.key * g.s, sp = pic(art, w0), k0 = sp.scale.x;
    sp.label = "flyKey";
    sp.position.copyFrom(at);
    sp.scale.set(k0 * K.from);
    sp.rotation = K.rot * D2R;
    this.pui.addChild(sp);
    // every second key bends the other way, so keys sold one after another weave
    const side = this.chosen.s % 2 ? 1 : -1, grown = w0 * K.grow, p = { t: 0 };
    const trail = Math.max(1, Math.round(K.trail.n * Math.min(1, settings().particles / quality.high.particles)));
    let sent = 0;
    const tl = gsap.timeline({
      onComplete: () => env.run(() => {
        const to = nest.socketAt(this.pui);
        sp.destroy();
        haptic("press");
        spray(env, S.arrive.n, "fx_glint", to.x, to.y, S.arrive.k);
        nest.gain({ l1: tk("deck.firstKey"), l2: tk("deck.firstKeyRoom") });
        this.flying--;
        this.tryEnd();
      }),
    });
    tl.to(sp.scale, { x: k0 * K.grow, y: k0 * K.grow, duration: K.growT, ease: ease.popStrong })
      .to(sp, { rotation: K.tilt * D2R, duration: K.growT, ease: ease.popStrong }, M.with)
      .to(p, {
        t: 1, duration: K.flyT, ease: ease.inOut,
        onUpdate: () => {
          const to = nest.socketAt(this.pui), u = p.t, v = 1 - u;
          // a curve: it leaves sideways and drops into the socket
          const cx = (at.x + to.x) / 2 + side * K.arc.dx * g.s, cy = at.y + (to.y - at.y) * K.arc.cy;
          sp.position.set(v * v * at.x + 2 * v * u * cx + u * u * to.x, v * v * at.y + 2 * v * u * cy + u * u * to.y);
          const w = grown + (nest.keyWidth - grown) * u;
          sp.scale.set((w / grown) * k0 * K.grow);
          sp.rotation = (K.tilt * D2R) * v + nest.keyTurn * u + Math.sin(u * Math.PI) * side * K.wobble * D2R;
          while (sent < trail && u * (trail + 1) > sent + 1) {
            sent++;
            env.fx.add({ art: K.trail.art, x: sp.x, y: sp.y, vx: rnd(-K.trail.drift, K.trail.drift), vy: rnd(-K.trail.drift, K.trail.drift), g: 0, size: K.trail.size, life: K.trail.life });
          }
        },
      });
    // it is heard as it drops into the socket; every next key a little higher
    cue(tl, "take", tl.duration(), 1, 1 + Math.min(M.keyTone.most, (this.chosen.s - 1) * M.keyTone.step));
  }

  /** keep: into an envelope that flies to the «ОСТАВИТЬ» button */
  private keep(c: VideoCard): void {
    const g = this.geo, b = this.choice.g, K = M.keep;
    keepInEnvelope(this.env, this.fan, c, g.foc, g.s, g.face, { x: b.x, y: b.y }, M.topZ, () => void (c.visible = false));
    const tl = gsap.timeline();
    cue(tl, "take", K.arrive.at, M.keptSound.level, M.keptSound.rate);
    tl.call(() => this.env.run(() => {
      b.flash();
      haptic("win");
      spray(this.env, K.arrive.n, "fx_star", b.x, b.y, K.arrive.k);
    }), [], K.arrive.at);
  }

  private finishSoon(): void {
    if (this.ended) return;
    this.ended = true;
    gsap.delayedCall(M.endWait, () => this.env.run(() => {
      this.waiting = true;
      this.tryEnd();
    }));
  }
  /** the deck is over once the last card's show has played and every key has landed */
  private tryEnd(): void {
    if (!this.waiting || this.flying) return;
    this.waiting = false;
    this.end();
  }

  /** the next card steps up; the stack closes in */
  private advance(): void {
    const n = this.order.length, A = M.advance;
    for (const k of ["s", "g"] as const) this.choice[k].lean(0);
    this.order.forEach((idx, k) => {
      const c = this.cards[idx], s = this.slot(k);
      c.zIndex = M.deal.zBase + n - k;
      gsap.to(c, { x: s.x, y: s.y, rotation: s.r, alpha: s.a, duration: A.duration, delay: k * A.gap, ease: ease.pop, overwrite: "auto" });
      gsap.to(c.scale, { x: s.s, y: s.s, duration: A.duration, delay: k * A.gap, ease: ease.pop, overwrite: "auto" });
    });
    if (!n) return this.finishSoon();
    gsap.delayedCall(A.release, () => this.env.run(() => {
      if (this.ended) return;
      this.busy = false;
      for (const i of this.order) this.cards[i].eventMode = "static";
      this.rest();
      this.peekTop();
    }));
  }

  /** per frame: clock t (seconds) */
  update(t: number): void {
    for (let k = 0; k < this.order.length && k <= G.slot.max; k++) this.cards[this.order[k]].draw(t);
    this.scenery.update(t);
    if (this.choice) for (const k of ["s", "g"] as const) this.choice[k].update(t);
  }

  /** nobody drags, no card turns or flies away, no key is in the air: only the loops of the stage (a deck that is over: of its summary) */
  get still(): boolean {
    return !this.flying && !this.drag && (this.ended ? !this.waiting : !this.busy);
  }

  get sold(): number {
    return this.chosen.s;
  }
  get kept(): number {
    return this.chosen.g;
  }
}

/** a part's box on the screen (the checks keep the buttons inside the screen) */
function rectOf(c: Container): { x: number; y: number; w: number; h: number } {
  const b = c.getBounds();
  return { x: b.x, y: b.y, w: b.width, h: b.height };
}

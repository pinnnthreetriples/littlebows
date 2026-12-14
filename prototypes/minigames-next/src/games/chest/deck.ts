// The deck (old deck.js, swipe only): the won cards stack on the table; the player drags the top card LEFT to SELL it
// (a key) or RIGHT to KEEP it (the video goes to the chat), one card at a time. The card follows the finger 1:1, tilts,
// and the «ПРОДАНО» stamp / the tick and the target pile's glow grow with the distance; past the threshold or with a fast
// flick the choice is made, otherwise the card springs back. A tap on a side label under the stack decides too (the same
// motion, for players who cannot drag). Directions keep their meaning in right-to-left languages, as in the old deck.
// Each choice is reported (onChoice) before the card flies, so the scene can store it; the server gets the whole deck at
// the end (summary.ts). Cards decided before a reload start in their piles.
// Laid out on the game stage: geometry = the old fit() formulas with the stage height in place of the screen.
import gsap from "gsap";
import { Container, Graphics, Rectangle, Sprite, type FederatedPointerEvent } from "pixi.js";
import { ease, palette, time } from "../../design/tokens";
import { deckLook } from "../../design/parts/deck";
import { release, type SwipeKind } from "./swipe";
import { D2R } from "../../fx/curves";
import { glow } from "../../fx/textures";
import { haptic } from "../../core/telegram";
import { probeHook } from "../../core/probe";
import { pic } from "../../ui/pixi/kit";
import { dashedRoundRect } from "../../ui/pixi/dash";
import { Sticker } from "../../ui/pixi/sticker";
import { spray, tk, type Env } from "./common";
import { CARD_W, VideoCard } from "./card";

export interface Geo {
  cx: number; a0: number; top: number; H: number; STEP: number;
  /** card scale (container scale: 1 = the 270 px face) of the facing card, of a pile card */
  face: number; pile: number;
  foc: { x: number; y: number };
  piles: { s: { x: number; y: number }; g: { x: number; y: number } };
}
const G = deckLook.geo, L = deckLook.layout, M = deckLook.motion, U = M.unit;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** when the finger was there: the input event's own time (a slow frame delivers it late, the flick speed stays true) */
const stamp = (e: FederatedPointerEvent): number => (e.nativeEvent as Event | undefined)?.timeStamp ?? performance.now();

export function fit(n: number, w: number, h: number): Geo {
  const cx = w / 2, a0 = Math.round(clamp(h * G.aTop.k, G.aTop.min, G.aTop.max)), top = a0 + G.topGap;
  const H = Math.max(G.minH, h - G.bottom - top), q = Math.min(n - 1, G.maxStack), STEP = clamp(H * G.step.k, G.step.min, G.step.max);
  const S = Math.max(G.face.minS, Math.min(w - G.face.sideMargin, G.face.maxS, (H - q * STEP) / (G.face.a - G.face.b * q)));
  const over = q * (STEP - G.face.b * S), dx = Math.min(G.dxMax, w * G.dxK);
  return {
    cx, a0, top, H, STEP, face: S / CARD_W, pile: (G.pileK * G.pileW) / CARD_W,
    foc: { x: cx, y: top + over + (H - over) / 2 },
    piles: { s: { x: cx - dx, y: a0 + G.pilesDy }, g: { x: cx + dx, y: a0 + G.pilesDy } },
  };
}

type Kind = SwipeKind;
export interface Pile {
  kind: Kind; root: Container; x: number; y: number; cards: number[];
  slot: Graphics; halo: Sprite; name: Sticker; badge: Container; badgeNum: Sticker;
}

export class Deck {
  readonly geo: Geo;
  readonly cards: VideoCard[];
  readonly fan = new Container({ label: "fan" });
  readonly pui = new Container({ label: "deckUi" });
  readonly piles: Record<Kind, Pile>;
  /** the side labels under the stack (named buttons for the summary, which fades them) */
  readonly buttons = new Container({ label: "deckHints" });
  order: number[] = [];
  readonly finished: Promise<void>;
  private end!: () => void;
  private busy = true;
  private ended = false;
  private moving = new Set<number>();
  /** how many cards were sold / kept (counted when decided, before they land) */
  private chosen: Record<Kind, number> = { s: 0, g: 0 };
  private readonly early: (readonly [number, Kind])[];
  private parked = new Set<number>();
  private count: Sticker;
  private hints!: Record<Kind, Container>;
  private capL!: Container;
  private hand: Sprite | null = null;
  private handTl: gsap.core.Timeline | null = null;
  private drag: { card: VideoCard; x0: number; y0: number; home: { x: number; y: number }; dx: number; hist: { t: number; x: number }[] } | null = null;
  private sells = 0;
  private lastCount = "";

  /** `decided`: card id -> choice made before a reload (those cards start in their piles) */
  /** found: the room is known — a sale says «+1 КЛЮЧ»; before that it is «+ СЮРПРИЗ» (old deck.js), the key a surprise */
  constructor(private env: Env, items: { id: number; name: string }[], private onChoice?: (id: number, kind: Kind) => void, decided: ReadonlyMap<number, Kind> = new Map(), readonly found = true) {
    this.geo = fit(items.length, env.w, env.h);
    this.fan.sortableChildren = true;
    this.cards = items.map((it) => new VideoCard(it.id, it.name));
    this.order = items.map((_, i) => i).filter((i) => !decided.has(items[i].id));
    this.early = items.map((it, i) => [i, decided.get(it.id)] as const).filter((x): x is readonly [number, Kind] => !!x[1]);
    this.finished = new Promise((r) => (this.end = r));
    this.cards.forEach((c, i) => {
      c.visible = false;
      c.eventMode = "none";
      c.cursor = "grab";
      c.hitArea = new Rectangle(c.hit.x, c.hit.y, c.hit.w, c.hit.h);
      c.on("pointerdown", (e) => this.down(i, e));
      c.on("globalpointermove", (e) => this.move(i, e));
      c.on("pointerup", (e) => env.run(() => this.up(i, e)));
      c.on("pointerupoutside", (e) => env.run(() => this.up(i, e)));
      this.fan.addChild(c);
    });
    this.piles = { s: this.mkPile("s", tk("deck.sold")), g: this.mkPile("g", tk("chest.kept")) };
    this.count = new Sticker({ text: " ", style: "gold", tone: { size: L.count.size, sw: L.count.sw, depth: L.count.depth }, letters: false });
    this.count.position.set(this.geo.cx, this.geo.piles.s.y + L.count.dy);
    this.count.alpha = 0;
    this.pui.addChild(this.piles.s.root, this.piles.g.root, this.count);
    probeHook("deck", () => ({ left: this.order.length, sold: this.chosen.s, kept: this.chosen.g }));
    this.pui.once("destroyed", () => probeHook("deck", null));
  }

  private mkPile(kind: Kind, text: string): Pile {
    const p = this.geo.piles[kind], root = new Container({ label: "pile" + kind });
    root.position.set(p.x, p.y);
    // the empty place: a dashed outline (old .pslot, border: 2px dashed)
    const slot = new Graphics().roundRect(-L.slot.w / 2, -L.slot.h / 2, L.slot.w, L.slot.h, L.slot.r).fill({ color: palette.violet16, alpha: L.slot.fill });
    dashedRoundRect(slot, -L.slot.w / 2, -L.slot.h / 2, L.slot.w, L.slot.h, L.slot.r, L.slot.dash, L.slot.gap, { color: palette.gold4, width: L.slot.line, alpha: L.slot.lineAlpha, cap: "butt" });
    const halo = new Sprite(glow());
    halo.anchor.set(0.5);
    halo.blendMode = "add";
    halo.tint = palette.gold3;
    halo.width = halo.height = L.halo;
    const name = new Sticker({ text, style: "name", tone: { size: L.name.size, sw: L.name.sw, depth: L.name.depth }, fit: L.name.fit, letters: false });
    name.y = L.name.y;
    const badge = new Container();
    badge.position.set(L.badge.x, L.badge.y);
    const badgeNum = new Sticker({ text: "0", style: "gold", tone: { size: L.badge.size, sw: L.name.sw, depth: L.name.depth }, letters: false });
    badge.addChild(new Graphics().roundRect(-L.badge.w / 2, -L.badge.h / 2, L.badge.w, L.badge.h, L.badge.r).fill({ color: palette.violet16, alpha: L.badge.alpha }).stroke({ color: palette.gold6, width: L.badge.line }), badgeNum);
    badge.alpha = 0;
    root.addChild(slot, halo, name, badge);
    root.alpha = 0;
    return { kind, root, x: p.x, y: p.y, cards: [], slot, halo, name, badge, badgeNum };
  }

  /** stack slot of the card at depth k (0 = facing) */
  slot(k: number): { x: number; y: number; s: number; r: number; a: number } {
    const g = this.geo, S = G.slot, q = Math.min(k, S.max);
    return { x: g.foc.x + (q % 2 ? S.dx : -S.dx) * q * S.k, y: g.foc.y - q * g.STEP, s: g.face * (1 - q * S.scale), r: q ? (q % 2 ? S.rot : -S.rot) * D2R : 0, a: k > S.max ? 0 : 1 };
  }

  /** the first cards leave the open chest as a fan (old: from (x, y-12), angle -90 + o*27 degrees) */
  fanOut(tl: gsap.core.Timeline, at: number, x: number, y: number, size: number): void {
    const F = M.fan, n = this.cards.length, K = Math.min(n, F.max), RX = Math.min(size / 2 + F.rx, (this.env.w / 2 - F.rxMargin) / F.rxDiv), RY = Math.min(size / 2 + F.ry, y - size * F.ryK - F.ryMargin);
    const fs = (F.scale * F.scaleW) / CARD_W;
    for (let k = 0; k < K; k++) {
      const c = this.cards[k], o = k - (K - 1) / 2, a = (F.arcStart + o * F.spread) * D2R;
      c.visible = true;
      c.position.set(x, y - F.startY);
      c.scale.set(F.startScale);
      c.rotation = (o * F.rotSpread + F.rotBase) * D2R;
      c.zIndex = k;
      const t = at + k * F.gap;
      tl.to(c, { x: x + Math.cos(a) * RX, y: y - F.startY + Math.sin(a) * RY, rotation: o * F.rotEnd * D2R, duration: F.duration, ease: ease.pop }, t);
      tl.to(c.scale, { x: fs, y: fs, duration: F.duration, ease: ease.pop }, t);
      tl.to(c, { y: `-=${F.bob}`, duration: F.bobBase + k * F.bobGap, ease: ease.wave, yoyo: true, repeat: 1 }, t + F.bobStart);
    }
  }

  /** all cards gather in the stack (the last one first, so the top card lands on top), then the buttons come */
  deal(): void {
    for (const [idx, kind] of this.early) this.park(idx, kind);
    const n = this.order.length, g = this.geo;
    this.fan.zIndex = 1;
    this.order.forEach((idx, k) => {
      const c = this.cards[idx], s = this.slot(k);
      if (!c.visible) {
        c.visible = true;
        c.position.set(g.cx, this.env.h / 2 - M.fan.startY);
        c.scale.set(M.fan.startScale);
        c.rotation = M.deal.rot * D2R;
      }
      c.alpha = 1;
      c.zIndex = M.deal.zBase + n - k;
      const d = (n - 1 - k) * M.deal.gap;
      gsap.to(c, { x: s.x, y: s.y, rotation: s.r, alpha: s.a, duration: M.deal.duration, delay: d, ease: ease.inOut });
      gsap.to(c.scale, { x: s.s, y: s.s, duration: M.deal.duration, delay: d, ease: ease.inOut });
      const f = { p: 0 };
      gsap.to(f, { p: 1, duration: M.deal.duration, delay: d, ease: ease.inOut, onUpdate: () => (c.body.scale.x = Math.max(M.deal.minScale, Math.abs(Math.cos(f.p * Math.PI)))) });
    });
    gsap.delayedCall(M.deal.readyBase + n * M.deal.gap, () => this.env.run(() => this.ready()));
  }

  private ready(): void {
    this.buildHints();
    this.setCount(true);
    this.busy = false;
    for (const i of this.order) this.cards[i].eventMode = "static";
    if (!this.early.length) this.showHand();
    if (!this.order.length) this.finishIfDone();
    for (const k of ["s", "g"] as const) gsap.fromTo(this.piles[k].root, { y: this.piles[k].y - M.ready.dy, alpha: 0 }, { y: this.piles[k].y, alpha: 1, duration: time.long1, ease: ease.pop, delay: k === "g" ? M.ready.gap : 0 });
    this.rest();
  }

  /** the two side labels: chevron + word, and what the choice gives under it; a tap decides that way */
  private buildHints(): void {
    const { cx } = this.geo, H = L.hint;
    const side = (kind: Kind): Container => {
      const c = new Container({ label: "hint" + kind }), left = kind === "s";
      const word = new Sticker({ text: tk(left ? "deck.sell" : "deck.keep"), style: left ? "btnViolet" : "btnGreen", tone: { ...H.word }, fit: H.word.fit, letters: false });
      const ch = new Graphics();
      const CH = H.chevron, ex = (word.textWidth / 2 + CH.gap) * (left ? -1 : 1), tip = left ? -CH.w : CH.w;
      ch.moveTo(ex, -CH.h / 2).lineTo(ex + tip, 0).lineTo(ex, CH.h / 2).stroke({ color: left ? palette.violet2 : palette.green3, width: CH.line, cap: "round", join: "round", alpha: CH.alpha });
      const sub = new Container();
      const icon = left ? (this.found ? pic("nt_key", H.sub.keyIcon) : pic("fx_star", H.sub.starIcon)) : pic("ui_check", H.sub.checkIcon);
      const st = new Sticker({ text: tk(left ? (this.found ? "deck.plusKey" : "deck.surprise") : "deck.toChat"), style: "gold", tone: { size: H.sub.size, sw: H.sub.sw, depth: H.sub.depth }, fit: H.sub.fit, letters: false });
      icon.x = -(st.textWidth + H.sub.gap) / 2;
      st.x = (icon.width + H.sub.gap) / 2;
      sub.addChild(icon, st);
      sub.y = H.sub.dy;
      if (left) this.capL = sub;
      c.addChild(ch, word, sub);
      c.alpha = H.idleAlpha;
      c.hitArea = new Rectangle(-H.hitW / 2, -H.hitH / 2, H.hitW, H.hitH);
      c.eventMode = "static";
      c.cursor = "pointer";
      c.on("pointertap", () => this.env.run(() => this.tapSide(kind)));
      return c;
    };
    this.hints = { s: side("s"), g: side("g") };
    if (this.sells) this.keysCaption();
    (["s", "g"] as const).forEach((k, i) => {
      const h = this.hints[k];
      h.position.set(cx + (k === "s" ? -H.dx : H.dx), this.env.h - H.y);
      this.buttons.addChild(h);
      gsap.fromTo(h, { y: h.y + M.hints.dy, alpha: 0 }, { y: h.y, alpha: H.idleAlpha, duration: time.long1, ease: ease.pop, delay: i * M.hints.gap });
    });
  }

  /** a hand shows the swipe (right, then left) until the player touches the deck */
  private showHand(): void {
    const c = this.cards[this.order[0]];
    if (!c) return;
    const S = M.handShow, h = pic("hd_hand", L.hand.size);
    h.position.set(c.x, c.y + L.hand.dy);
    h.alpha = 0;
    this.pui.addChild(h);
    this.hand = h;
    const tl = gsap.timeline({ repeat: -1, repeatDelay: S.rest, delay: S.delay });
    tl.to(h, { alpha: 1, duration: time.medium1 })
      .to(h, { x: c.x + L.hand.dx, duration: S.swing, ease: ease.inOut })
      .to(c, { rotation: S.lean * M.drag.rotK * D2R, duration: S.swing, ease: ease.inOut }, M.handShow.with)
      .to(h, { x: c.x - L.hand.dx, duration: S.swing * 2, ease: ease.inOut }, `+=${S.hold}`)
      .to(c, { rotation: -S.lean * M.drag.rotK * D2R, duration: S.swing * 2, ease: ease.inOut }, M.handShow.with)
      .to(h, { x: c.x, alpha: 0, duration: S.swing, ease: ease.inOut }, `+=${S.hold}`)
      .to(c, { rotation: 0, duration: S.swing, ease: ease.inOut }, M.handShow.with);
    this.handTl = tl;
  }
  private hideHand(): void {
    if (!this.hand) return;
    this.handTl?.kill();
    this.handTl = null;
    const h = this.hand;
    this.hand = null;
    gsap.to(h, { alpha: 0, duration: time.short4, onComplete: () => void h.destroy() });
  }

  private setCount(bump = false): void {
    // a decided card counts at once (it leaves the stack before it lands in its pile)
    const n = this.cards.length, done = n - this.order.length;
    if (done >= n) {
      this.count.alpha = 0;
      return;
    }
    // the display face has very tight word spaces: widen them so «1 ИЗ 3» does not read as one word
    const text = tk("deck.cardOf", { i: done + 1, n }).toUpperCase().replace(/ /g, "\u2002");
    if (text === this.lastCount) return;
    this.lastCount = text;
    this.count.text = text;
    this.count.alpha = 1;
    if (bump) gsap.fromTo(this.count.scale, { x: M.countBump, y: M.countBump }, { ...U, duration: time.long1, ease: ease.spring });
  }

  /** the facing card breathes while it waits */
  private rest(): void {
    const c = this.cards[this.order[0]];
    if (!c || this.ended) return;
    gsap.killTweensOf(c.body);
    gsap.fromTo(c.body, { y: 0, rotation: 0 }, { y: M.rest.y, rotation: M.rest.rot * D2R, duration: M.rest.duration, ease: ease.wave, yoyo: true, repeat: -1 });
  }
  private calm(c: VideoCard): void {
    gsap.killTweensOf(c.body);
    gsap.to(c.body, { y: 0, rotation: 0, duration: M.calm });
  }

  // ---- swipe ----
  private down(i: number, e: FederatedPointerEvent): void {
    if (this.busy || this.order[0] !== i) return;
    const c = this.cards[i], p = this.fan.toLocal(e.global);
    this.hideHand();
    this.calm(c);
    gsap.killTweensOf(c);
    gsap.killTweensOf([c.stamp, c.tick]);
    const home = this.slot(0);
    this.drag = { card: c, x0: p.x - (c.x - home.x), y0: p.y - (c.y - home.y), home: { x: home.x, y: home.y }, dx: c.x - home.x, hist: [{ t: stamp(e), x: p.x }] };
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
    this.lean(d.card, d.dx);
  }
  /** everything that grows with the distance: tilt, stamp or tick, the target pile's glow, the side label */
  private lean(c: VideoCard, dx: number): void {
    const k = Math.min(1, Math.abs(dx) / M.drag.stampRange), left = dx < 0, G2 = M.drag.pileGlow;
    c.rotation = dx * M.drag.rotK * D2R;
    c.stamp.alpha = left ? k : 0;
    c.tick.alpha = left ? 0 : k;
    for (const kind of ["s", "g"] as const) {
      const on = (kind === "s") === left ? k : 0, p = this.piles[kind];
      p.halo.alpha = Math.max(p.halo.alpha * (1 - on), on * G2.alpha);
      p.halo.scale.set((L.halo / p.halo.texture.width) * (1 + on * G2.scale));
      const h = this.hints?.[kind];
      if (h) {
        h.alpha = L.hint.idleAlpha + (1 - L.hint.idleAlpha) * on;
        h.scale.set(U.x + on * M.drag.hintGrow);
      }
    }
  }
  private up(i: number, e: FederatedPointerEvent): void {
    const d = this.drag;
    if (!d || this.cards[i] !== d.card) return;
    this.move(i, e);
    this.drag = null;
    const D = M.drag, kind = release(d.dx, d.hist);
    if (kind) return this.decide(kind);
    const c = d.card, f = { dx: d.dx };
    gsap.to(c, { x: d.home.x, y: d.home.y, duration: D.back.duration, ease: D.back.ease });
    gsap.to(f, { dx: 0, duration: D.back.duration, ease: D.back.ease, onUpdate: () => this.lean(c, f.dx) });
    this.rest();
  }

  /** a tap on a side label: the card leans that way, then the same choice as a swipe */
  private tapSide(kind: Kind): void {
    if (this.busy || this.ended || !this.order.length || this.drag) return;
    this.hideHand();
    const c = this.cards[this.order[0]], f = { dx: 0 }, to = (kind === "s" ? -1 : 1) * M.nudge.dx, home = this.slot(0);
    this.calm(c);
    gsap.killTweensOf(c);
    this.busy = true;
    gsap.to(f, {
      dx: to, duration: M.nudge.duration, ease: ease.out,
      onUpdate: () => { c.x = home.x + f.dx; this.lean(c, f.dx); },
      onComplete: () => this.env.run(() => { this.busy = false; this.decide(kind); }),
    });
  }

  // ---- the decision ----
  /** the choice is made: it is reported first (stored by the scene), then the card stamps and flies to its pile while the
   *  next card steps forward and can be dragged at once */
  decide(kind: Kind): void {
    if (this.busy || this.ended || !this.order.length) return;
    this.drag = null;
    this.hideHand();
    const idx = this.order.shift()!, c = this.cards[idx], env = this.env;
    this.onChoice?.(c.id, kind);
    this.chosen[kind]++;
    this.moving.add(idx);
    c.eventMode = "none";
    c.zIndex = M.topZ;
    this.calm(c);
    gsap.killTweensOf(c);
    const tl = gsap.timeline(), at = { x: c.x, y: c.y };
    tl.to(c, { rotation: c.rotation / 2, duration: time.short4, ease: ease.out }, 0);
    haptic("press");
    const D = M.decide;
    if (kind === "s") {
      tl.set(c.stamp.scale, { x: D.stampFrom, y: D.stampFrom }, 0).to(c.stamp.scale, { ...U, duration: time.medium3, ease: ease.inStrong }, 0);
      tl.to(c.stamp, { alpha: 1, duration: time.medium1 }, 0);
      tl.to(c.tick, { alpha: 0, duration: D.cancelTick }, 0);
      tl.call(() => env.run(() => {
        c.setState("s");
        spray(env, D.soldBurst.n, "fx_star", at.x, at.y, D.soldBurst.k);
        haptic("land");
        if (++this.sells) this.keysCaption();
        gsap.fromTo(c.body.scale, { x: D.soldPop.from, y: D.soldPop.from }, { ...U, duration: D.soldPop.duration, ease: ease.pop });
      }), [], D.soldAt);
      tl.call(() => env.run(() => this.fly(idx, "s")), [], D.soldFly);
    } else {
      tl.to(c.stamp, { alpha: 0, duration: D.cancelStamp }, 0);
      tl.to(c.body.scale, { x: D.keepGrow, y: D.keepGrow, duration: time.medium1, ease: ease.out }, 0);
      tl.to(c.body.scale, { x: D.keepFlipScale, duration: time.short4, ease: ease.in }, D.keepFlip);
      tl.call(() => env.run(() => {
        c.setState("g");
        spray(env, D.keepBurst.n, "fx_star", at.x, at.y, D.keepBurst.k);
        haptic("win");
        gsap.fromTo(c.flash, { alpha: D.keepFlash }, { alpha: 0, duration: time.xlong1, ease: ease.out });
        gsap.fromTo(c.body.scale, { x: D.keepFlipScale, y: D.keepGrow }, { ...U, duration: D.keepPop.duration, ease: ease.pop });
      }), [], D.keepAt);
      tl.fromTo(c.tick.scale, { x: D.tick.from * c.tickK, y: D.tick.from * c.tickK }, { x: c.tickK, y: c.tickK, duration: time.long1, ease: ease.popStrong, immediateRender: false }, D.tick.at);
      tl.fromTo(c.tick, { rotation: D.tick.rot * D2R }, { rotation: 0, alpha: 1, duration: time.long1, ease: ease.popStrong, immediateRender: false }, D.tick.at);
      tl.call(() => env.run(() => this.fly(idx, "g")), [], D.keepFly);
    }
    for (const k of ["s", "g"] as const) {
      const h = this.hints[k];
      gsap.to(h, { alpha: L.hint.idleAlpha, duration: time.medium1 });
      gsap.to(h.scale, { ...U, duration: time.medium1 });
    }
    this.advance();
  }

  /** under «ПРОДАТЬ»: how many keys the sales gave so far; before the room is found the keys stay a surprise (old deck.js earned()) */
  private keysCaption(): void {
    const c = this.capL;
    if (!c) return;
    c.removeChildren().forEach((k) => k.destroy());
    const S = L.hint.sub, s = new Sticker({ text: this.found ? tk("deck.keysGot", { n: this.sells }) : tk("deck.surpriseYours"), style: "btnGreen", tone: { size: S.size, sw: S.sw, depth: S.depth }, fit: S.fit, letters: false });
    c.addChild(s);
    gsap.fromTo(c.scale, { x: M.keysBump, y: M.keysBump }, { ...U, duration: time.long3, ease: ease.spring });
  }

  /** the card is thrown to its pile; the stack closes up */
  private fly(idx: number, kind: Kind): void {
    const c = this.cards[idx], pile = this.piles[kind], j = pile.cards.length;
    pile.cards.push(idx);
    const x = pile.x + j * L.pileStep.x, y = pile.y - j * L.pileStep.y, r = ((j % 2 ? L.pileTilt[0] : -L.pileTilt[0]) + (kind === "s" ? -L.pileTilt[1] : L.pileTilt[1])) * D2R;
    gsap.to(c, { x, duration: M.fly.duration, ease: ease.out });
    gsap.to(c, { y, duration: M.fly.duration, ease: ease.in });
    gsap.to(c, { rotation: r, duration: M.fly.duration, ease: ease.inOut });
    gsap.to(c.scale, {
      x: this.geo.pile, y: this.geo.pile, duration: M.fly.duration, ease: ease.inOut,
      onComplete: () => this.env.run(() => this.landed(idx, pile)),
    });
  }

  /** a card decided before a reload: straight into its pile, no show */
  private park(idx: number, kind: Kind): void {
    const c = this.cards[idx], pile = this.piles[kind], j = pile.cards.length;
    this.chosen[kind]++;
    pile.cards.push(idx);
    c.setState(kind);
    if (kind === "s") {
      c.stamp.alpha = 1;
      this.sells++;
    } else c.tick.alpha = 1;
    c.visible = true;
    c.eventMode = "none";
    c.position.set(pile.x + j * L.pileStep.x, pile.y - j * L.pileStep.y);
    c.rotation = ((j % 2 ? L.pileTilt[0] : -L.pileTilt[0]) + (kind === "s" ? -L.pileTilt[1] : L.pileTilt[1])) * D2R;
    c.scale.set(this.geo.pile);
    this.landed(idx, pile, true);
  }

  private finishIfDone(): void {
    if (!this.ended && !this.order.length && !this.moving.size && this.piles.s.cards.length + this.piles.g.cards.length >= this.cards.length) {
      this.ended = true;
      this.end();
    }
  }

  private landed(idx: number, pile: Pile, quiet = false): void {
    const c = this.cards[idx];
    this.moving.delete(idx);
    this.parked.add(idx);
    c.zIndex = Math.min(pile.cards.length, M.landed.maxZ);
    if (!quiet) haptic("press");
    pile.badgeNum.text = String(pile.cards.length);
    pile.badge.alpha = 1;
    pile.slot.alpha = 0;
    pile.halo.alpha = 0;
    if (quiet) return;
    gsap.fromTo(pile.badge.scale, { x: M.landed.badgeFrom, y: M.landed.badgeFrom }, { ...U, duration: M.landed.duration, ease: ease.spring });
    spray(this.env, M.landed.burst.n, "fx_glint", pile.x, pile.y, M.landed.burst.k);
    this.finishIfDone();
  }

  private advance(): void {
    const n = this.order.length;
    this.order.forEach((idx, k) => {
      const c = this.cards[idx], s = this.slot(k);
      c.zIndex = M.deal.zBase + n - k;
      gsap.to(c, { x: s.x, y: s.y, rotation: s.r, alpha: s.a, duration: M.advance.duration, delay: k * M.advance.gap, ease: ease.pop, overwrite: "auto" });
      gsap.to(c.scale, { x: s.s, y: s.s, duration: M.advance.duration, delay: k * M.advance.gap, ease: ease.pop, overwrite: "auto" });
    });
    this.setCount(true);
    gsap.delayedCall(M.advance.release, () => {
      if (this.ended) return;
      for (const i of this.order) this.cards[i].eventMode = "static";
      this.rest();
    });
  }

  /** per frame: clock t (seconds) */
  update(t: number): void {
    this.cards.forEach((c, i) => {
      if (!c.visible || this.parked.has(i)) return;
      const depth = this.order.indexOf(i);
      if (depth > 3) return;
      c.draw(t);
    });
    for (const p of [this.piles.s, this.piles.g]) {
      if (p.slot.alpha > 0 && !this.drag) p.halo.alpha = L.haloPulse * (0.5 - 0.5 * Math.cos(((t + (p.kind === "g" ? L.haloPhase : 0)) / time.loop7) * Math.PI * 2));
    }
  }

  get sold(): number[] {
    return this.piles.s.cards;
  }
  get kept(): number[] {
    return this.piles.g.cards;
  }
}

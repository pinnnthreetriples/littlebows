// The deck (old deck.js): the won cards stack on the table; the player swipes (or taps a button) to SELL (a key) or KEEP
// (the video goes to the chat). Sold cards fly to the left pile, kept ones to the right pile. Nothing is sent per card.
// Laid out on the game stage: geometry = the old fit() formulas with the stage height in place of the screen.
import gsap from "gsap";
import { Container, Graphics, Rectangle, Sprite, type FederatedPointerEvent } from "pixi.js";
import { ease, palette, time } from "../../design/tokens";
import { deckLook } from "../../design/parts/deck";
import { D2R } from "../../fx/curves";
import { glow } from "../../fx/textures";
import { haptic } from "../../core/telegram";
import { pic } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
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

type Kind = "s" | "g";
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
  readonly buttons = new Container({ label: "deckButtons" });
  order: number[] = [];
  readonly finished: Promise<void>;
  private end!: () => void;
  private busy = true;
  private ended = false;
  private moving = new Set<number>();
  private parked = new Set<number>();
  private count: Sticker;
  private sell!: LampButton;
  private keep!: LampButton;
  private capL!: Container;
  private drag: { card: VideoCard; x0: number; y0: number; home: { x: number; y: number }; dx: number } | null = null;
  private sells = 0;
  private lastCount = "";

  constructor(private env: Env, items: { id: number; name: string }[], private onDecide?: () => void) {
    this.geo = fit(items.length, env.w, env.h);
    this.fan.sortableChildren = true;
    this.cards = items.map((it) => new VideoCard(it.id, it.name));
    this.order = items.map((_, i) => i);
    this.finished = new Promise((r) => (this.end = r));
    this.cards.forEach((c, i) => {
      c.visible = false;
      c.eventMode = "none";
      c.cursor = "grab";
      c.hitArea = new Rectangle(c.hit.x, c.hit.y, c.hit.w, c.hit.h);
      c.on("pointerdown", (e) => this.down(i, e));
      c.on("globalpointermove", (e) => this.move(i, e));
      c.on("pointerup", () => env.run(() => this.up(i)));
      c.on("pointerupoutside", () => env.run(() => this.up(i)));
      this.fan.addChild(c);
    });
    this.piles = { s: this.mkPile("s", tk("deck.sold")), g: this.mkPile("g", tk("chest.kept")) };
    this.count = new Sticker({ text: " ", style: "gold", tone: { size: L.count.size, sw: L.count.sw, depth: L.count.depth }, letters: false });
    this.count.position.set(this.geo.cx, this.geo.piles.s.y + L.count.dy);
    this.count.alpha = 0;
    this.pui.addChild(this.piles.s.root, this.piles.g.root, this.count);
  }

  private mkPile(kind: Kind, text: string): Pile {
    const p = this.geo.piles[kind], root = new Container({ label: "pile" + kind });
    root.position.set(p.x, p.y);
    const slot = new Graphics()
      .roundRect(-L.slot.w / 2, -L.slot.h / 2, L.slot.w, L.slot.h, L.slot.r).fill({ color: palette.violet16, alpha: L.slot.fill }).stroke({ color: palette.gold4, width: L.slot.line, alpha: L.slot.lineAlpha });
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
    const n = this.cards.length, g = this.geo;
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
    this.buildButtons();
    this.setCount(true);
    this.busy = false;
    for (const i of this.order) this.cards[i].eventMode = "static";
    for (const k of ["s", "g"] as const) gsap.fromTo(this.piles[k].root, { y: this.piles[k].y - M.ready.dy, alpha: 0 }, { y: this.piles[k].y, alpha: 1, duration: time.long1, ease: ease.pop, delay: k === "g" ? M.ready.gap : 0 });
    this.rest();
  }

  private buildButtons(): void {
    const { cx } = this.geo, w = L.buttonW;
    this.sell = new LampButton(tk("deck.sell"), w, { violet: true, onTap: () => this.env.run(() => this.decide("s")) });
    this.keep = new LampButton(tk("deck.keep"), w, { onTap: () => this.env.run(() => this.decide("g")) });
    const row = (icon: Sprite, text: string): Container => {
      const c = new Container(), s = new Sticker({ text, style: "gold", tone: { size: L.caption.size, sw: L.caption.sw, depth: L.caption.depth }, fit: L.caption.fit, letters: false });
      icon.x = -(s.textWidth + L.caption.gap) / 2 - icon.width / 2 + 0;
      s.x = (icon.width + L.caption.gap) / 2;
      c.addChild(icon, s);
      return c;
    };
    this.capL = row(pic("nt_key", L.caption.keyIcon), tk("deck.plusKey"));
    const capR = row(pic("ui_check", L.caption.checkIcon), tk("deck.toChat"));
    const cols: [LampButton, Container, number][] = [[this.sell, this.capL, cx - L.buttonsDx], [this.keep, capR, cx + L.buttonsDx]];
    cols.forEach(([b, cap, x], i) => {
      b.position.set(x, this.env.h - L.buttonsY);
      cap.position.set(x, this.env.h - L.captionY);
      this.buttons.addChild(b, cap);
      for (const o of [b, cap]) gsap.fromTo(o, { y: o.y + M.buttons.dy, alpha: 0 }, { y: o.y, alpha: 1, duration: time.long1, ease: ease.pop, delay: i * M.buttons.gap });
    });
  }

  private setBusy(b: boolean): void {
    this.busy = b;
    this.buttons.alpha = b ? M.busyAlpha : 1;
    this.buttons.eventMode = b ? "none" : "auto";
  }

  private setCount(bump = false): void {
    const done = this.piles.s.cards.length + this.piles.g.cards.length, n = this.cards.length;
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
    this.calm(c);
    gsap.killTweensOf(c);
    this.drag = { card: c, x0: p.x, y0: p.y, home: { x: c.x, y: c.y }, dx: 0 };
  }
  private move(i: number, e: FederatedPointerEvent): void {
    const d = this.drag;
    if (!d || this.cards[i] !== d.card) return;
    const p = this.fan.toLocal(e.global);
    d.dx = p.x - d.x0;
    d.card.x = d.home.x + d.dx;
    d.card.y = d.home.y + (p.y - d.y0) * M.drag.dyK;
    d.card.rotation = d.dx * M.drag.rotK * D2R;
    d.card.stamp.alpha = d.dx < 0 ? Math.min(1, -d.dx / M.drag.stampRange) : 0;
    d.card.tick.alpha = d.dx > 0 ? Math.min(1, d.dx / M.drag.stampRange) : 0;
  }
  private up(i: number): void {
    const d = this.drag;
    if (!d || this.cards[i] !== d.card) return;
    this.drag = null;
    if (Math.abs(d.dx) > M.drag.threshold) return this.decide(d.dx < 0 ? "s" : "g");
    const c = d.card;
    gsap.to(c, { x: d.home.x, y: d.home.y, rotation: 0, duration: time.long3, ease: ease.spring });
    gsap.to([c.stamp, c.tick], { alpha: 0, duration: time.medium1 });
    this.rest();
  }

  // ---- the decision ----
  decide(kind: Kind): void {
    if (this.busy || this.ended || !this.order.length) return;
    this.setBusy(true);
    this.drag = null;
    const idx = this.order[0], c = this.cards[idx], f = this.geo.foc, env = this.env;
    this.calm(c);
    gsap.killTweensOf(c);
    const tl = gsap.timeline();
    tl.to(c, { x: f.x, y: f.y, rotation: 0, duration: time.short4, ease: ease.out }, 0);
    haptic("press");
    const D = M.decide;
    if (kind === "s") {
      tl.set(c.stamp.scale, { x: D.stampFrom, y: D.stampFrom }, 0).to(c.stamp.scale, { ...U, duration: time.medium3, ease: ease.inStrong }, 0);
      tl.to(c.stamp, { alpha: 1, duration: time.medium1 }, 0);
      tl.to(c.tick, { alpha: 0, duration: D.cancelTick }, 0);
      tl.call(() => env.run(() => {
        c.setState("s");
        spray(env, D.soldBurst.n, "fx_star", f.x, f.y, D.soldBurst.k);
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
        spray(env, D.keepBurst.n, "fx_star", f.x, f.y, D.keepBurst.k);
        haptic("win");
        gsap.fromTo(c.flash, { alpha: D.keepFlash }, { alpha: 0, duration: time.xlong1, ease: ease.out });
        gsap.fromTo(c.body.scale, { x: D.keepFlipScale, y: D.keepGrow }, { ...U, duration: D.keepPop.duration, ease: ease.pop });
      }), [], D.keepAt);
      tl.fromTo(c.tick.scale, { x: D.tick.from, y: D.tick.from }, { ...U, duration: time.long1, ease: ease.popStrong, immediateRender: false }, D.tick.at);
      tl.fromTo(c.tick, { rotation: D.tick.rot * D2R }, { rotation: 0, alpha: 1, duration: time.long1, ease: ease.popStrong, immediateRender: false }, D.tick.at);
      tl.call(() => env.run(() => this.fly(idx, "g")), [], D.keepFly);
    }
    this.onDecide?.();
  }

  private keysCaption(): void {
    const c = this.capL;
    c.removeChildren().forEach((k) => k.destroy());
    const s = new Sticker({ text: tk("deck.keysGot", { n: this.sells }), style: "btnGreen", tone: { size: L.caption.size, sw: L.caption.sw, depth: L.caption.depth }, fit: L.caption.fitKeys, letters: false });
    c.addChild(s);
    gsap.fromTo(c.scale, { x: M.keysBump, y: M.keysBump }, { ...U, duration: time.long3, ease: ease.spring });
  }

  /** the card is thrown to its pile; the stack closes up */
  private fly(idx: number, kind: Kind): void {
    const c = this.cards[idx], pile = this.piles[kind], j = pile.cards.length;
    c.eventMode = "none";
    c.zIndex = M.fly.z;
    this.order.shift();
    pile.cards.push(idx);
    this.moving.add(idx);
    const x = pile.x + j * L.pileStep.x, y = pile.y - j * L.pileStep.y, r = ((j % 2 ? L.pileTilt[0] : -L.pileTilt[0]) + (kind === "s" ? -L.pileTilt[1] : L.pileTilt[1])) * D2R;
    gsap.to(c, { x, duration: M.fly.duration, ease: ease.out });
    gsap.to(c, { y, duration: M.fly.duration, ease: ease.in });
    gsap.to(c, { rotation: r, duration: M.fly.duration, ease: ease.inOut });
    gsap.to(c.scale, {
      x: this.geo.pile, y: this.geo.pile, duration: M.fly.duration, ease: ease.inOut,
      onComplete: () => this.env.run(() => this.landed(idx, pile)),
    });
    this.advance();
  }

  private landed(idx: number, pile: Pile): void {
    const c = this.cards[idx];
    this.moving.delete(idx);
    this.parked.add(idx);
    c.zIndex = Math.min(pile.cards.length, M.landed.maxZ);
    haptic("press");
    pile.badgeNum.text = String(pile.cards.length);
    pile.badge.alpha = 1;
    pile.slot.alpha = 0;
    pile.halo.alpha = 0;
    gsap.fromTo(pile.badge.scale, { x: M.landed.badgeFrom, y: M.landed.badgeFrom }, { ...U, duration: M.landed.duration, ease: ease.spring });
    spray(this.env, M.landed.burst.n, "fx_glint", pile.x, pile.y, M.landed.burst.k);
    if (!this.order.length && this.piles.s.cards.length + this.piles.g.cards.length >= this.cards.length && !this.moving.size) {
      this.ended = true;
      this.end();
    }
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
      if (this.order.length) this.setBusy(false);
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
    this.sell?.update(t);
    this.keep?.update(t);
    for (const p of [this.piles.s, this.piles.g]) {
      if (p.slot.alpha > 0) p.halo.alpha = L.haloPulse * (0.5 - 0.5 * Math.cos(((t + (p.kind === "g" ? L.haloPhase : 0)) / time.loop7) * Math.PI * 2));
    }
  }

  get sold(): number[] {
    return this.piles.s.cards;
  }
  get kept(): number[] {
    return this.piles.g.cards;
  }
}

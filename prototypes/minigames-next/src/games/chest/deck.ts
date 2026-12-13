// The deck (old deck.js): the won cards stack on the table; the player swipes (or taps a button) to SELL (a key) or KEEP
// (the video goes to the chat). Sold cards fly to the left pile, kept ones to the right pile. Nothing is sent per card.
// Laid out on the 390 × 700 stage: geometry = the old fit() formulas with the stage height in place of the 844 screen.
import gsap from "gsap";
import { Container, Graphics, Rectangle, Sprite, type FederatedPointerEvent } from "pixi.js";
import { ease, palette, time } from "../../design/tokens";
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
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function fit(n: number, w: number, h: number): Geo {
  const cx = w / 2, a0 = Math.round(clamp(h * 0.085, 28, 60)), top = a0 + 96;
  const H = Math.max(120, h - 142 - top), q = Math.min(n - 1, 3), STEP = clamp(H * 0.08, 14, 30);
  const S = Math.max(90, Math.min(w - 120, 280, (H - q * STEP) / (1.04 - 0.036 * q)));
  const over = q * (STEP - 0.036 * S), dx = Math.min(118, w * 0.3);
  return {
    cx, a0, top, H, STEP, face: S / CARD_W, pile: (0.56 * 92) / CARD_W,
    foc: { x: cx, y: top + over + (H - over) / 2 },
    piles: { s: { x: cx - dx, y: a0 + 36 }, g: { x: cx + dx, y: a0 + 36 } },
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
    this.count = new Sticker({ text: " ", style: "gold", tone: { size: 15, sw: 3, depth: 2 }, letters: false });
    this.count.position.set(this.geo.cx, this.geo.piles.s.y - 12);
    this.count.alpha = 0;
    this.pui.addChild(this.piles.s.root, this.piles.g.root, this.count);
  }

  private mkPile(kind: Kind, text: string): Pile {
    const p = this.geo.piles[kind], root = new Container({ label: "pile" + kind });
    root.position.set(p.x, p.y);
    const slot = new Graphics()
      .roundRect(-26, -27, 52, 54, 8).fill({ color: palette.violet16, alpha: 0.35 }).stroke({ color: palette.gold4, width: 2, alpha: 0.55 });
    const halo = new Sprite(glow());
    halo.anchor.set(0.5);
    halo.blendMode = "add";
    halo.tint = palette.gold3;
    halo.width = halo.height = 40;
    const name = new Sticker({ text, style: "name", tone: { size: 12, sw: 3, depth: 2 }, fit: 110, letters: false });
    name.y = 34;
    const badge = new Container();
    badge.position.set(25, -27);
    const badgeNum = new Sticker({ text: "0", style: "gold", tone: { size: 14, sw: 3, depth: 2 }, letters: false });
    badge.addChild(new Graphics().roundRect(-14, -13, 28, 26, 13).fill({ color: palette.violet16, alpha: 0.94 }).stroke({ color: palette.gold6, width: 1.5 }), badgeNum);
    badge.alpha = 0;
    root.addChild(slot, halo, name, badge);
    root.alpha = 0;
    return { kind, root, x: p.x, y: p.y, cards: [], slot, halo, name, badge, badgeNum };
  }

  /** stack slot of the card at depth k (0 = facing) */
  slot(k: number): { x: number; y: number; s: number; r: number; a: number } {
    const g = this.geo, q = Math.min(k, 3);
    return { x: g.foc.x + (q % 2 ? 14 : -14) * q * 0.6, y: g.foc.y - q * g.STEP, s: g.face * (1 - q * 0.07), r: q ? (q % 2 ? 5 : -5) * D2R : 0, a: k > 3 ? 0 : 1 };
  }

  /** the first cards leave the open chest as a fan (old: from (x, y-12), angle -90 + o*27 degrees) */
  fanOut(tl: gsap.core.Timeline, at: number, x: number, y: number, size: number): void {
    const n = this.cards.length, K = Math.min(n, 5), RX = Math.min(size / 2 + 100, (this.env.w / 2 - 54) / 0.81), RY = Math.min(size / 2 + 96, y - size * 0.08 - 64);
    const fs = (0.92 * 92) / CARD_W;
    for (let k = 0; k < K; k++) {
      const c = this.cards[k], o = k - (K - 1) / 2, a = (-90 + o * 27) * D2R;
      c.visible = true;
      c.position.set(x, y - 12);
      c.scale.set(0.03);
      c.rotation = (o * 40 - 180) * D2R;
      c.zIndex = k;
      const t = at + k * 0.08;
      tl.to(c, { x: x + Math.cos(a) * RX, y: y - 12 + Math.sin(a) * RY, rotation: o * 13 * D2R, duration: 0.55, ease: ease.pop }, t);
      tl.to(c.scale, { x: fs, y: fs, duration: 0.55, ease: ease.pop }, t);
      tl.to(c, { y: `-=7`, duration: 0.5 + k * 0.05, ease: ease.wave, yoyo: true, repeat: 1 }, t + 0.56);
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
        c.position.set(g.cx, this.env.h / 2 - 12);
        c.scale.set(0.03);
        c.rotation = -90 * D2R;
      }
      c.alpha = 1;
      c.zIndex = 6 + n - k;
      const d = (n - 1 - k) * 0.08;
      gsap.to(c, { x: s.x, y: s.y, rotation: s.r, alpha: s.a, duration: 0.7, delay: d, ease: ease.inOut });
      gsap.to(c.scale, { x: s.s, y: s.s, duration: 0.7, delay: d, ease: ease.inOut });
      const f = { p: 0 };
      gsap.to(f, { p: 1, duration: 0.7, delay: d, ease: ease.inOut, onUpdate: () => (c.body.scale.x = Math.max(0.02, Math.abs(Math.cos(f.p * Math.PI)))) });
    });
    gsap.delayedCall(0.8 + n * 0.08, () => this.env.run(() => this.ready()));
  }

  private ready(): void {
    this.buildButtons();
    this.setCount(true);
    this.busy = false;
    for (const i of this.order) this.cards[i].eventMode = "static";
    for (const k of ["s", "g"] as const) gsap.fromTo(this.piles[k].root, { y: this.piles[k].y - 16, alpha: 0 }, { y: this.piles[k].y, alpha: 1, duration: time.long1, ease: ease.pop, delay: k === "g" ? 0.08 : 0 });
    this.rest();
  }

  private buildButtons(): void {
    const { cx } = this.geo, w = 180;
    this.sell = new LampButton(tk("deck.sell"), w, { violet: true, onTap: () => this.env.run(() => this.decide("s")) });
    this.keep = new LampButton(tk("deck.keep"), w, { onTap: () => this.env.run(() => this.decide("g")) });
    const row = (icon: Sprite, text: string): Container => {
      const c = new Container(), s = new Sticker({ text, style: "gold", tone: { size: 12, sw: 3, depth: 2 }, fit: 130, letters: false });
      icon.x = -(s.textWidth + 6) / 2 - icon.width / 2 + 0;
      s.x = (icon.width + 6) / 2;
      c.addChild(icon, s);
      return c;
    };
    this.capL = row(pic("nt_key", 46), tk("deck.plusKey"));
    const capR = row(pic("ui_check", 19), tk("deck.toChat"));
    const cols: [LampButton, Container, number][] = [[this.sell, this.capL, cx - 93], [this.keep, capR, cx + 93]];
    cols.forEach(([b, cap, x], i) => {
      b.position.set(x, this.env.h - 82);
      cap.position.set(x, this.env.h - 32);
      this.buttons.addChild(b, cap);
      for (const o of [b, cap]) gsap.fromTo(o, { y: o.y + 26, alpha: 0 }, { y: o.y, alpha: 1, duration: time.long1, ease: ease.pop, delay: i * 0.07 });
    });
  }

  private setBusy(b: boolean): void {
    this.busy = b;
    this.buttons.alpha = b ? 0.45 : 1;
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
    if (bump) gsap.fromTo(this.count.scale, { x: 1.3, y: 1.3 }, { x: 1, y: 1, duration: time.long1, ease: ease.spring });
  }

  /** the facing card breathes while it waits */
  private rest(): void {
    const c = this.cards[this.order[0]];
    if (!c || this.ended) return;
    gsap.killTweensOf(c.body);
    gsap.fromTo(c.body, { y: 0, rotation: 0 }, { y: -7, rotation: 1.4 * D2R, duration: 1.8, ease: ease.wave, yoyo: true, repeat: -1 });
  }
  private calm(c: VideoCard): void {
    gsap.killTweensOf(c.body);
    gsap.to(c.body, { y: 0, rotation: 0, duration: 0.15 });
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
    d.card.y = d.home.y + (p.y - d.y0) * 0.25;
    d.card.rotation = d.dx * 0.05 * D2R;
    d.card.stamp.alpha = d.dx < 0 ? Math.min(1, -d.dx / 110) : 0;
    d.card.tick.alpha = d.dx > 0 ? Math.min(1, d.dx / 110) : 0;
  }
  private up(i: number): void {
    const d = this.drag;
    if (!d || this.cards[i] !== d.card) return;
    this.drag = null;
    if (Math.abs(d.dx) > 84) return this.decide(d.dx < 0 ? "s" : "g");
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
    if (kind === "s") {
      tl.set(c.stamp.scale, { x: 3.4, y: 3.4 }, 0).to(c.stamp.scale, { x: 1, y: 1, duration: time.medium3, ease: ease.inStrong }, 0);
      tl.to(c.stamp, { alpha: 1, duration: time.medium1 }, 0);
      tl.to(c.tick, { alpha: 0, duration: 0.1 }, 0);
      tl.call(() => env.run(() => {
        c.setState("s");
        spray(env, 12, "fx_star", f.x, f.y, 0.9);
        haptic("land");
        if (++this.sells) this.keysCaption();
        gsap.fromTo(c.body.scale, { x: 0.93, y: 0.93 }, { x: 1, y: 1, duration: 0.35, ease: ease.pop });
      }), [], 0.3);
      tl.call(() => env.run(() => this.fly(idx, "s")), [], 0.68);
    } else {
      tl.to(c.stamp, { alpha: 0, duration: 0.1 }, 0);
      tl.to(c.body.scale, { x: 1.08, y: 1.08, duration: time.medium1, ease: ease.out }, 0);
      tl.to(c.body.scale, { x: 0.02, duration: time.short4, ease: ease.in }, 0.2);
      tl.call(() => env.run(() => {
        c.setState("g");
        spray(env, 16, "fx_star", f.x, f.y, 1.1);
        haptic("win");
        gsap.fromTo(c.flash, { alpha: 0.9 }, { alpha: 0, duration: time.xlong1, ease: ease.out });
        gsap.fromTo(c.body.scale, { x: 0.02, y: 1.08 }, { x: 1, y: 1, duration: 0.35, ease: ease.pop });
      }), [], 0.36);
      tl.fromTo(c.tick.scale, { x: 3.2, y: 3.2 }, { x: 1, y: 1, duration: time.long1, ease: ease.popStrong, immediateRender: false }, 0.46);
      tl.fromTo(c.tick, { rotation: -40 * D2R }, { rotation: 0, alpha: 1, duration: time.long1, ease: ease.popStrong, immediateRender: false }, 0.46);
      tl.call(() => env.run(() => this.fly(idx, "g")), [], 0.92);
    }
    this.onDecide?.();
  }

  private keysCaption(): void {
    const c = this.capL;
    c.removeChildren().forEach((k) => k.destroy());
    const s = new Sticker({ text: tk("deck.keysGot", { n: this.sells }), style: "btnGreen", tone: { size: 12, sw: 3, depth: 2 }, fit: 160, letters: false });
    c.addChild(s);
    gsap.fromTo(c.scale, { x: 1.35, y: 1.35 }, { x: 1, y: 1, duration: time.long3, ease: ease.spring });
  }

  /** the card is thrown to its pile; the stack closes up */
  private fly(idx: number, kind: Kind): void {
    const c = this.cards[idx], pile = this.piles[kind], j = pile.cards.length;
    c.eventMode = "none";
    c.zIndex = 5;
    this.order.shift();
    pile.cards.push(idx);
    this.moving.add(idx);
    const x = pile.x + j * 2.5, y = pile.y - j * 2, r = ((j % 2 ? 6 : -6) + (kind === "s" ? -3 : 3)) * D2R;
    gsap.to(c, { x, duration: 0.5, ease: ease.out });
    gsap.to(c, { y, duration: 0.5, ease: ease.in });
    gsap.to(c, { rotation: r, duration: 0.5, ease: ease.inOut });
    gsap.to(c.scale, {
      x: this.geo.pile, y: this.geo.pile, duration: 0.5, ease: ease.inOut,
      onComplete: () => this.env.run(() => this.landed(idx, pile)),
    });
    this.advance();
  }

  private landed(idx: number, pile: Pile): void {
    const c = this.cards[idx];
    this.moving.delete(idx);
    this.parked.add(idx);
    c.zIndex = Math.min(pile.cards.length, 4);
    haptic("press");
    pile.badgeNum.text = String(pile.cards.length);
    pile.badge.alpha = 1;
    pile.slot.alpha = 0;
    pile.halo.alpha = 0;
    gsap.fromTo(pile.badge.scale, { x: 1.7, y: 1.7 }, { x: 1, y: 1, duration: 0.5, ease: ease.spring });
    spray(this.env, 6, "fx_glint", pile.x, pile.y, 0.4);
    if (!this.order.length && this.piles.s.cards.length + this.piles.g.cards.length >= this.cards.length && !this.moving.size) {
      this.ended = true;
      this.end();
    }
  }

  private advance(): void {
    const n = this.order.length;
    this.order.forEach((idx, k) => {
      const c = this.cards[idx], s = this.slot(k);
      c.zIndex = 6 + n - k;
      gsap.to(c, { x: s.x, y: s.y, rotation: s.r, alpha: s.a, duration: 0.45, delay: k * 0.04, ease: ease.pop, overwrite: "auto" });
      gsap.to(c.scale, { x: s.s, y: s.s, duration: 0.45, delay: k * 0.04, ease: ease.pop, overwrite: "auto" });
    });
    this.setCount(true);
    gsap.delayedCall(0.34, () => {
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
      if (p.slot.alpha > 0) p.halo.alpha = 0.55 * (0.5 - 0.5 * Math.cos(((t + (p.kind === "g" ? 1.4 : 0)) / time.loop7) * Math.PI * 2));
    }
  }

  get sold(): number[] {
    return this.piles.s.cards;
  }
  get kept(): number[] {
    return this.piles.g.cards;
  }
}

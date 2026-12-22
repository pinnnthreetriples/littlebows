// A won video: its cell turns into a little screen, comes a little nearer and plays while the seconds are counted and the player chooses. Led left (or a tap on the
// green medal) it is taken, led right (the ruby one) sold for a key; nobody chose, it vanishes like a conjurer's card. Built once, ahead; shown again and again.
import { Container, type FederatedPointerEvent, Rectangle, type Sprite, type Texture } from "pixi.js";
import { onCancel } from "../../core/pointer";
import { haptic } from "../../core/telegram";
import { ONE, reelsLook } from "../../design/parts/reels";
import { ease } from "../../design/tokens";
import { clamp01, lerp, outQuad } from "../../fx/curves";
import type { Emitter } from "../../fx/particles";
import type { Acts } from "./acts";
import { Card, cardAhead } from "./card";
import { Digits } from "./digits";
import { bake, burst, down, middle, round, spr, tapRing } from "./parts";
import type { Cell } from "./reel";

const F = reelsLook.film, M = F.medal, S = F.swipe, STAGE = reelsLook.stage.w, W = F.w + 2 * F.rim, H = F.h + 2 * F.rim;
export type Fate = "keep" | "sell" | "gone";
type Side = -1 | 1;
interface Medal { box: Container; glow: Sprite; arrow: Sprite; home: number }

const medalTex = (side: Side): Texture => {
  const s = 2 * (M.r + M.pad), m = s / 2, r = M.r;
  return bake(`rl:medal:${side}`, s, s, (c) => {
    round(c, m, m + M.dy, r + 4, M.shadow);
    round(c, m, m, r, down(c, m - r, m + r, M.gold));
    round(c, m, m, r - M.grooveIn, M.groove);
    round(c, m, m, r - M.glassIn, down(c, m - r, m + r, side < 0 ? M.keep : M.sell));
  });
};
const tickTex = (): Texture => {
  const T = M.tick, r = T.r;
  return bake("rl:tick", 2 * r, 2 * r, (c) => {
    round(c, r, r, r, T.gold);
    round(c, r, r, T.in, T.green);
    c.beginPath();
    c.moveTo(r * 0.6, r); // not-look: as below
    c.lineTo(r * 0.9, r * 1.35); // not-look: the tick's own corners in shares of its size
    c.lineTo(r * 1.45, r * 0.68); // not-look: as above
    c.lineWidth = T.line;
    c.lineCap = c.lineJoin = "round";
    c.strokeStyle = "white";
    c.stroke();
  });
};
const arrowTex = (): Texture => {
  const A = M.arrow, w = A.w + 2 * A.pad, h = 2 * (A.h + A.pad);
  return bake("rl:medalArrow", w, h, (c) => {
    c.lineCap = c.lineJoin = "round";
    for (const [line, color] of [[A.edge, A.dark], [A.line, A.color]] as const) {
      c.beginPath();
      c.moveTo(A.pad, A.pad);
      c.lineTo(A.pad + A.w, h / 2);
      c.lineTo(A.pad, h - A.pad);
      c.lineWidth = line;
      c.strokeStyle = color;
      c.stroke();
    }
  });
};
const clockTex = (): Texture => {
  const C = F.clock, m = C.r + C.pad;
  return bake("rl:clock", 2 * m, 2 * m, (c) => {
    round(c, m, m + C.dy, C.r + 2, C.shadow);
    round(c, m, m, C.r, down(c, m - C.r, m + C.r, C.gold));
    round(c, m, m, C.hole, C.face);
  });
};

export class Film extends Container {
  private readonly card = new Card();
  private readonly screen = new Container({ label: "screen" });
  private readonly halo: Sprite;
  private readonly clock = new Container({ label: "clock" });
  private readonly digit = new Digits("rl_dl", 1);
  private readonly sides: Record<Side, Medal>;
  private readonly hand: Sprite;
  private readonly key: Sprite;
  private mid = { x: 0, y: 0 };
  private left = 0;
  private shown = 0;
  /** the time of the trick; under 0: none */
  private trick = -1;
  private readonly blast: Sprite;
  private readonly hoop: Sprite;
  /** the choice is open: the seconds run, the finger counts */
  private open = false;
  private from: { x: number; id: number } | null = null;
  private moved = 0;
  private last = 0;
  private when = 0;
  private speed = 0;
  /** where the hand of the hint has led the screen */
  shift = 0;
  private lesson: gsap.core.Timeline | null = null;
  private way: gsap.core.Timeline | null = null;
  private done: ((f: Fate) => void) | null = null;
  constructor(private readonly h: { acts: Acts; sparks: Emitter; flakes: Emitter; key: () => void }) {
    super({ label: "film" });
    this.halo = spr("rl_glow");
    this.halo.tint = F.halo.tint;
    this.sides = { [-1]: this.medal(-1), 1: this.medal(1) } as Record<Side, Medal>;
    this.clock.addChild(middle(clockTex()), this.digit);
    this.clock.y = -H / 2 + 4;
    this.screen.addChild(this.card, this.clock);
    this.hand = spr("hd_hand", 0, 0, F.hand.k);
    this.hand.anchor.set(F.hand.ax, F.hand.ay);
    this.key = spr("nt_key");
    this.blast = spr("rl_glow");
    this.blast.tint = F.trick.flash.tint;
    this.hoop = middle(tapRing());
    this.blast.blendMode = this.hoop.blendMode = "add";
    this.blast.visible = this.hoop.visible = false;
    this.addChild(this.halo, this.screen, this.sides[-1].box, this.sides[1].box, this.key, this.hand, this.blast, this.hoop);
    this.eventMode = "static";
    this.on("pointerdown", this.press);
    this.on("globalpointermove", this.move);
    this.on("pointerup", this.lift);
    this.on("pointerupoutside", this.lift);
    this.visible = false;
  }
  static ahead(): (() => void)[] {
    return [...cardAhead(), () => void tapRing(), () => void medalTex(-1), () => void medalTex(1), () => void tickTex(), () => void arrowTex(), () => void clockTex()];
  }
  private medal(side: Side): Medal {
    const box = new Container({ label: side < 0 ? "keep" : "sell" }), glow = spr("rl_glow", 0, 0, M.glow), icon = side < 0 ? spr("ic_video", 0, 0, M.video) : spr("nt_key", 0, 0, M.key);
    glow.tint = side < 0 ? M.keepTint : M.sellTint;
    const arrow = middle(arrowTex()), shade = spr("rl_shade", 0, 0, M.shadeK);
    shade.alpha = M.shadeA;
    arrow.scale.x = side;
    box.addChild(shade, glow, middle(medalTex(side)), icon);
    if (side < 0) box.addChild(middle(tickTex(), M.tick.x, M.tick.y));
    else icon.rotation = M.keyTurn;
    box.addChild(arrow);
    box.eventMode = "static";
    box.cursor = "pointer";
    box.hitArea = new Rectangle(-M.hit / 2, -M.hit / 2, M.hit, M.hit);
    box.on("pointertap", () => this.open && Math.abs(this.moved) < S.tap && this.choose(side < 0 ? "keep" : "sell"));
    return { box, glow, arrow, home: 0 };
  }
  private number(n: number): void {
    const k = F.clock.digit, D = reelsLook.digit.h;
    this.digit.begin();
    this.digit.put(n, 0, 0, k, k, -D, D);
    this.digit.end();
    this.shown = n;
  }

  /** Opens over the cell; `floor`: where the console begins. Resolves with what became of the video. */
  show(cell: Cell, floor: number): Promise<Fate> {
    const { acts, sparks } = this.h, reach = F.w / 2 + F.rim + F.reach, edge = reach + F.side;
    const x = Math.max(edge, Math.min(STAGE - edge, cell.x)), y = Math.max(reelsLook.top + F.topGap + H / 2, Math.min(floor - H / 2 - F.floorGap, cell.y));
    this.mid = { x, y };
    this.hitArea = new Rectangle(0, reelsLook.top, STAGE, floor - reelsLook.top);
    this.left = F.think;
    this.trick = -1;
    this.moved = this.shift = 0;
    this.from = null;
    this.number(F.think);
    this.digit.tint = 0xffffff; // not-look: no tint
    this.key.visible = this.hand.visible = false;
    this.screen.visible = this.clock.visible = this.visible = true;
    this.screen.position.set(cell.x, cell.y);
    this.screen.rotation = 0;
    const small = F.from / W;
    this.screen.scale.set(small, F.flat);
    this.clock.scale.set(0);
    this.halo.position.set(cell.x, cell.y);
    this.halo.scale.set(F.halo.from);
    this.halo.alpha = 0;
    this.card.turn(0);
    this.card.peek.play();
    for (const k of [-1, 1] as const) {
      const m = this.sides[k];
      m.home = x + k * reach;
      m.box.position.set(x + (k * F.w) / 2, y);
      m.box.scale.set(0);
      m.box.alpha = 1;
      m.box.rotation = 0;
      m.glow.alpha = 0;
      m.arrow.visible = true;
      m.arrow.x = k * (M.r + M.arrow.x);
    }
    cell.hide();
    burst(sparks, cell.x, cell.y, F.bangs.open);
    const T = F.comeS, tl = (this.way = acts.line());
    tl.to(this.screen.scale, { y: small, duration: F.openS, ease: ease.popStrong }, 0)
      .to(this.halo, { alpha: F.halo.a, duration: F.haloS }, 0)
      .to(this.screen, { x, y, duration: T, ease: ease.outStrong }, F.comeAt)
      .to(this.screen.scale, { ...ONE, duration: T, ease: ease.pop }, F.comeAt)
      .to(this.halo, { x, y, duration: T }, F.comeAt)
      .to(this.halo.scale, { x: F.halo.w, y: F.halo.h, duration: T }, F.comeAt)
      .to(this.clock.scale, { ...ONE, duration: F.sideS, ease: ease.popStrong }, F.sideAt);
    for (const k of [-1, 1] as const) {
      tl.to(this.sides[k].box, { x: this.sides[k].home, duration: F.sideS, ease: ease.pop }, F.sideAt);
      tl.to(this.sides[k].box.scale, { ...ONE, duration: F.sideS, ease: ease.pop }, F.sideAt);
    }
    tl.add(() => {
      this.open = true;
      this.teach();
    }, F.ready);
    return new Promise((done) => (this.done = done));
  }

  // ---- the finger ----
  private press = (e: FederatedPointerEvent): void => {
    const p = e.getLocalPosition(this);
    if (!this.open || this.from || p.x < S.edge) return;
    this.unlearn();
    this.moved = this.speed = 0;
    this.last = p.x;
    this.when = performance.now();
    this.from = { x: p.x, id: e.pointerId };
    onCancel(e.pointerId, () => {
      this.from = null;
      this.home();
    });
    this.lean(0);
  };
  private move = (e: FederatedPointerEvent): void => {
    if (!this.from || !this.open || e.pointerId !== this.from.id) return;
    const x = e.getLocalPosition(this).x, now = performance.now();
    this.speed = (x - this.last) / Math.max(4, now - this.when);
    this.when = now;
    this.last = x;
    this.moved = x - this.from.x;
    this.lean(this.moved);
  };
  private lift = (e: FederatedPointerEvent): void => {
    if (!this.from || e.pointerId !== this.from.id) return;
    this.from = null;
    if (!this.open) return;
    const far = Math.abs(this.moved), flick = performance.now() - this.when < S.flickMs && Math.abs(this.speed) > S.flick && far > S.flickMin && this.speed * this.moved > 0;
    if (far > S.far || flick) this.choose(this.moved < 0 ? "keep" : "sell");
    else this.home();
  };
  private home(): void {
    this.shift = this.moved;
    this.h.acts.to(this, { shift: 0, duration: S.backS, ease: ease.popStrong, onUpdate: () => {
      if (this.open && !this.from) this.lean(this.shift);
    } });
  }
  /** the screen follows the finger, the medal it goes to grows and lights up, the other steps back */
  private lean(dx: number): void {
    this.screen.x = this.mid.x + dx;
    this.screen.rotation = dx * S.turn;
    for (let k = -1; k <= 1; k += 2) {
      const m = this.sides[k as Side], near = clamp01((dx * k) / S.far), away = clamp01((-dx * k) / S.far);
      m.box.scale.set(ONE.x + S.near * near - S.away * away);
      m.box.alpha = 1 - S.fade * away;
      m.glow.alpha = near;
      m.arrow.x = k * (M.r + M.arrow.x + S.arrow * near);
    }
  }
  /** the hand leads the screen left, then right, until the first touch */
  private teach(): void {
    const N = F.hand, hand = this.hand;
    const put = (): void => {
      this.lean(this.shift);
      hand.x = this.mid.x + this.shift * N.lead;
    };
    hand.visible = true;
    hand.alpha = this.shift = 0;
    hand.position.set(this.mid.x, this.mid.y + N.y);
    const tl = (this.lesson = this.h.acts.line({ repeat: -1, repeatDelay: N.rest, delay: N.wait }).to(hand, { alpha: 1, duration: N.fadeS }));
    for (const k of [-1, 1]) {
      tl.to(this, { shift: N.reach * k, duration: N.go, ease: ease.inOut, onUpdate: put });
      tl.to(this, { shift: 0, duration: N.home, ease: ease.inOut, onUpdate: put, delay: N.stay });
    }
    tl.to(hand, { alpha: 0, duration: N.fadeS });
  }
  private unlearn(): void {
    this.lesson?.kill();
    this.lesson = null;
    this.hand.visible = false;
  }

  // ---- the time ----
  step(dt: number): void {
    if (!this.visible) return;
    this.card.peek.step(dt);
    if (this.trick >= 0) this.conjure(dt);
    if (!this.open) return;
    this.left -= dt;
    const n = Math.max(1, Math.ceil(this.left));
    if (n !== this.shown) this.second(n);
    if (this.left > 0) return;
    const far = this.from && Math.abs(this.moved) > S.far;
    this.choose(far ? (this.moved < 0 ? "keep" : "sell") : "gone");
  }
  private second(n: number): void {
    const C = F.clock, hot = n <= C.hotAt, k = hot ? C.hot : C.tick;
    this.number(n);
    if (hot) this.digit.tint = C.hotTint;
    haptic(hot ? "tap" : "tick");
    this.h.acts.fromTo(this.clock.scale, { x: k, y: k }, { ...ONE, duration: C.tickS, ease: ease.popStrong, overwrite: true });
  }

  // ---- the end ----
  private choose(f: Fate): void {
    if (!this.open) return;
    this.open = false;
    this.from = null;
    this.unlearn();
    this.way?.kill();
    this.clock.visible = false;
    const side = f === "gone" ? 0 : f === "keep" ? -1 : 1;
    this.h.acts.to(this.halo, { alpha: 0, duration: F.haloS, overwrite: true });
    for (const k of [-1, 1] as const) if (k !== side) this.h.acts.to(this.sides[k].box, { alpha: 0, duration: F.leaveS, overwrite: "auto" });
    haptic(side ? "win" : "press");
    if (side) void this.into(side, f);
    else this.vanish();
  }
  /** the medal of that side swallows the screen */
  private async into(side: Side, f: Fate): Promise<void> {
    const { acts, sparks } = this.h, m = this.sides[side], I = F.into;
    this.shift = this.moved;
    acts.to(this, { shift: side * S.far, duration: I.leanS, ease: ease.out, overwrite: true, onUpdate: () => this.lean(this.shift) });
    acts.to(this.screen, { x: m.home, rotation: side * I.turn, duration: I.s, delay: I.at, ease: ease.in });
    await acts.end(acts.to(this.screen.scale, { x: I.k, y: I.k, duration: I.s, delay: I.at, ease: ease.in, overwrite: true }));
    this.screen.visible = false;
    this.card.peek.stop();
    burst(sparks, m.home, this.mid.y, F.bangs.into);
    acts.fromTo(m.box.scale, { x: I.pop, y: I.pop }, { x: I.stay, y: I.stay, duration: I.s, ease: ease.popStrong, overwrite: true });
    m.arrow.visible = false;
    if (side < 0) {
      const K = F.keep;
      await acts.end(acts.to(m.box, { x: K.x, rotation: K.turn, duration: K.s, delay: K.at, ease: ease.windup }));
      return this.finish(f, K.stay);
    }
    const E = F.sell, key = this.key;
    key.visible = true;
    key.position.set(m.home, this.mid.y);
    key.scale.set(E.key * E.from);
    key.rotation = E.turn;
    acts.to(m.box, { alpha: 0, duration: F.leaveS, delay: F.leaveS, overwrite: "auto" });
    await acts.end(acts.line()
      .to(key.scale, { x: E.key, y: E.key, duration: E.inS, ease: ease.popStrong }, 0)
      .to(key, { rotation: 0, duration: E.inS, ease: ease.popStrong }, 0)
      .to(key, { x: E.x, y: E.y, duration: E.s, ease: ease.in }, E.at)
      .to(key.scale, { x: E.key * E.k, y: E.key * E.k, duration: E.s, ease: ease.in }, E.at));
    key.visible = false;
    this.h.key();
    return this.finish(f, E.stay);
  }
  /** nobody chose: the card turns over and over, shrinks and is gone */
  private vanish(): void {
    this.trick = 0;
  }
  private conjure(dt: number): void {
    const T = F.trick, was = this.trick;
    this.trick += dt;
    const t = this.trick, u = clamp01((t - T.breath) / T.s), k = u ** T.power, breath = Math.sin(clamp01(t / T.breath) * (Math.PI / 2));
    this.card.turn(k * T.turns * Math.PI * 2);
    this.screen.scale.set(lerp(1 + T.swell * breath, T.k, k));
    this.screen.position.set(this.mid.x, this.mid.y - T.up * u);
    this.screen.rotation = T.tilt * k;
    const gone = t - T.breath - T.s, L = T.flash, R = T.ring;
    if (gone < 0) return;
    if (was - T.breath - T.s < 0) this.poof();
    const f = clamp01(gone / L.s), r = clamp01(gone / R.s);
    this.blast.scale.set(lerp(L.from, L.k, outQuad(f)));
    this.blast.alpha = 1 - f;
    this.hoop.scale.set(lerp(R.from, R.to, outQuad(r)));
    this.hoop.alpha = R.a * (1 - r);
    if (gone < T.stay) return;
    this.trick = -1;
    this.blast.visible = this.hoop.visible = false;
    void this.finish("gone", 0);
  }
  /** the moment it is gone: smoke, stars, sparks */
  private poof(): void {
    const { smoke: M, stars: S, sparks } = F.trick, { x } = this.mid, y = this.mid.y - F.trick.up, e = this.h.flakes;
    this.screen.visible = false;
    this.card.peek.stop();
    haptic("big");
    for (const s of [this.blast, this.hoop]) {
      s.visible = true;
      s.position.set(x, y);
    }
    for (let i = 0; i < M.n; i++) {
      const a = (i / M.n) * Math.PI * 2, v = M.v * (0.4 + Math.random()); // not-look: a share of the look's speed
      e.add({
        art: M.art, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - M.up, g: M.g, drag: M.drag, vr: (Math.random() - 0.5) * M.turn, size: lerp(M.size, M.sizeMax, Math.random()), life: M.life * (0.5 + Math.random() / 2),
        grow: M.grow, alpha: M.alpha, fade: M.fade, tint: M.colors[i % M.colors.length],
      });
    }
    for (let i = 0; i < S.n; i++) {
      const a = Math.random() * Math.PI * 2, v = S.v * (0.5 + Math.random() / 2);
      e.add({ art: S.art, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - S.lift, g: S.g, size: lerp(S.size, S.sizeMax, Math.random()), life: S.life * (0.5 + Math.random() / 2) });
    }
    burst(this.h.sparks, x, y, sparks);
  }
  private async finish(f: Fate, stay: number): Promise<void> {
    await this.h.acts.wait(stay);
    this.visible = false;
    this.card.peek.stop();
    this.done?.(f);
  }
}

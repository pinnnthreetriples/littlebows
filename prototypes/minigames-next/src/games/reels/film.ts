// A won video: its cell turns into a little screen, comes a little nearer and plays while the seconds are counted and the player chooses. Led left (or a tap on the
// green medal) it is taken, led right (the ruby one) sold for a key; nobody chose, it vanishes like a conjurer's card. Built once, ahead; shown again and again.
import { Container, type FederatedPointerEvent, Rectangle, type Sprite, type Texture } from "pixi.js";
import { onCancel } from "../../core/pointer";
import { haptic } from "../../core/telegram";
import { ONE, reelsLook } from "../../design/parts/reels";
import { ease } from "../../design/tokens";
import { clamp01 } from "../../fx/curves";
import type { Emitter } from "../../fx/particles";
import type { Acts } from "./acts";
import { Card, cardAhead } from "./card";
import { Digits } from "./digits";
import { bake, burst, down, middle, round, spr, tapRing } from "./parts";
import { Premiere } from "./premiere";
import type { Cell } from "./reel";

const F = reelsLook.film, M = F.medal, S = F.swipe, STAGE = reelsLook.stage.w, H = F.h + 2 * F.rim;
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
  private mid = { x: 0, y: 0 };
  private left = 0;
  private shown = 0;
  /** how it comes and how it goes */
  private readonly play: Premiere;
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
  constructor(private readonly h: { acts: Acts; sparks: Emitter; flakes: Emitter; key: () => void; shake: (y: number, s: number) => void }) {
    super({ label: "film" });
    this.halo = spr("rl_glow");
    this.halo.tint = F.halo.tint;
    this.sides = { [-1]: this.medal(-1), 1: this.medal(1) } as Record<Side, Medal>;
    this.clock.addChild(middle(clockTex()), this.digit);
    this.clock.y = -H / 2 + 4;
    this.screen.addChild(this.card, this.clock);
    this.hand = spr("hd_hand", 0, 0, F.hand.k);
    this.hand.anchor.set(F.hand.ax, F.hand.ay);
    this.play = new Premiere({
      sparks: h.sparks, flakes: h.flakes, shake: h.shake, key: h.key, screen: this.screen, card: this.card, settled: () => this.offer(), over: (f) => {
        this.visible = false;
        this.card.peek.stop();
        this.done?.(f);
      },
    });
    this.addChild(this.play.back, this.halo, this.screen, this.sides[-1].box, this.sides[1].box, this.hand, this.play.lens, this.play.front);
    this.eventMode = "static";
    this.on("pointerdown", this.press);
    this.on("globalpointermove", this.move);
    this.on("pointerup", this.lift);
    this.on("pointerupoutside", this.lift);
    this.visible = false;
  }
  steps(): (() => void)[] {
    return this.play.steps();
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

  /** The show, then the choice at the place of the middle one of the winning `cells`; `floor`: where the console begins. Resolves with what became of the video. */
  show(cells: readonly Cell[], floor: number): Promise<Fate> {
    const cell = cells[1], top = reelsLook.top, edge = F.w / 2 + F.rim + F.reach + F.side;
    const x = Math.max(edge, Math.min(STAGE - edge, cell.x)), y = Math.max(top + F.topGap + H / 2, Math.min(floor - H / 2 - F.floorGap, cell.y));
    this.mid = { x, y };
    this.hitArea = new Rectangle(0, top, STAGE, floor - top);
    this.left = F.think;
    this.moved = this.shift = 0;
    this.from = null;
    this.number(F.think);
    this.digit.tint = 0xffffff; // not-look: no tint
    this.hand.visible = this.clock.visible = this.halo.visible = false;
    this.visible = true;
    this.card.turn(0);
    for (const k of [-1, 1] as const) this.sides[k].box.visible = false;
    this.play.begin(cells, this.mid, top, floor);
    for (const c of cells) c.hide();
    return new Promise((done) => (this.done = done));
  }
  /** it has come to its place: the clock and the two medals come up */
  private offer(): void {
    const { x, y } = this.mid, tl = (this.way = this.h.acts.line()), reach = F.w / 2 + F.rim + F.reach;
    this.clock.visible = this.halo.visible = true;
    this.clock.scale.set(0);
    this.halo.position.set(x, y);
    this.halo.scale.set(F.halo.w, F.halo.h);
    this.halo.alpha = 0;
    tl.to(this.halo, { alpha: F.halo.a, duration: F.haloS }, 0).to(this.clock.scale, { ...ONE, duration: F.sideS, ease: ease.popStrong }, 0);
    burst(this.h.sparks, x, y, F.bang);
    haptic("land");
    for (const k of [-1, 1] as const) {
      const m = this.sides[k];
      m.home = x + k * reach;
      m.box.visible = m.arrow.visible = true;
      m.box.position.set(x + (k * F.w) / 2, y);
      m.box.scale.set(0);
      m.box.alpha = 1;
      m.glow.alpha = 0;
      m.arrow.x = k * (M.r + M.arrow.x);
      tl.to(m.box, { x: m.home, duration: F.sideS, ease: ease.pop }, 0);
      tl.to(m.box.scale, { ...ONE, duration: F.sideS, ease: ease.pop }, 0);
    }
    tl.add(() => {
      this.open = true;
      this.teach();
    }, F.ready);
  }

  // ---- the finger ----
  private press = (e: FederatedPointerEvent): void => {
    const p = e.getLocalPosition(this);
    this.play.hurry();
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
    this.card.step(dt);
    this.play.step(dt);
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
    const { acts, sparks } = this.h, m = side && this.sides[side as Side], Q = F.chosen;
    acts.to(this.halo, { alpha: 0, duration: F.haloS, overwrite: true });
    for (const k of [-1, 1] as const) acts.to(this.sides[k].box, { alpha: 0, duration: F.leaveS, delay: k === side ? Q.s : 0, overwrite: "auto" });
    haptic(side ? "win" : "press");
    if (m) {
      m.glow.alpha = 1;
      m.arrow.visible = false;
      acts.to(m.box.scale, { x: Q.pop, y: Q.pop, duration: Q.s, ease: ease.popStrong, overwrite: true });
      burst(sparks, m.box.x, m.box.y, F.bang);
    }
    this.play.leave(f);
  }
}

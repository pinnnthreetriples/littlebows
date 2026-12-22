// A won video: its show (show.ts), then the choice. The film window stands on a film that lies across the field, with a plaque at each end; led left
// (or a tap on the blue plaque) it is taken, led right (the ruby one) sold for a key; the film and its holes go with the finger. A dial over the
// window puts out its lamps; nobody chose, it is gone. Built once, ahead; shown again and again.
import { Container, type FederatedPointerEvent, Rectangle, type Sprite, type Texture } from "pixi.js";
import { onCancel } from "../../core/pointer";
import { haptic } from "../../core/telegram";
import { ONE, reelsLook } from "../../design/parts/reels";
import { ease } from "../../design/tokens";
import { clamp01, outBack, outCubic, TAU } from "../../fx/curves";
import type { Emitter } from "../../fx/particles";
import type { Acts } from "./acts";
import { Card, cardAhead } from "./card";
import { Digits } from "./digits";
import { bake, middle, round, spr, tapRing, whiteLight } from "./parts";
import type { Cell } from "./reel";
import { Show } from "./show";
import { drumShade, Track } from "./tape";

const F = reelsLook.film, D = F.dial, P = F.plaque, S = F.swipe, N = F.colors, STAGE = reelsLook.stage.w, WHITE = F.colors.white;
export type Fate = "keep" | "sell" | "gone";
type Side = -1 | 1;
/** `disc`: what turns over like a coin; `home`: where its middle rests */
export interface Plaque { box: Container; disc: Container; glow: Sprite; tick: Sprite; home: number }

const tickTex = (): Texture => {
  const T = P.tick, r = T.r;
  return bake("rl:plaqueTick", 2 * r, 2 * r, (c) => {
    round(c, r, r, r, T.gold);
    round(c, r, r, T.in, T.blue);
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

export class Film extends Container {
  private readonly card = new Card();
  private readonly screen = new Container({ label: "screen" });
  private readonly track = new Track();
  private readonly dial = new Container({ label: "dial" });
  private readonly lamps: Sprite[];
  private readonly digit = new Digits("rl_dl", 1);
  private readonly plaques: Record<Side, Plaque>;
  private readonly hand: Sprite;
  private readonly play: Show;
  private left = 0;
  private shown = 0;
  /** s since the window came to the middle; a negative one: the choice is not there */
  private since = -1;
  /** the choice is open: the seconds run, the finger counts */
  private open = false;
  private from: { x: number; id: number } | null = null;
  private moved = 0;
  /** the side the finger has led it to far enough, s since then */
  private caught: Side | 0 = 0;
  private catchT = 0;
  private last = 0;
  private when = 0;
  private speed = 0;
  /** where the hand of the hint has led the window */
  shift = 0;
  private lesson: gsap.core.Timeline | null = null;
  private done: ((f: Fate) => void) | null = null;
  constructor(private readonly h: { acts: Acts; sparks: Emitter; flakes: Emitter; key: () => void; shake: (y: number, s: number) => void }) {
    super({ label: "film" });
    this.plaques = { [-1]: this.plaque(-1), 1: this.plaque(1) } as Record<Side, Plaque>;
    this.lamps = Array.from({ length: D.lamps }, (_, i) => {
      const a = (i / D.lamps) * TAU - TAU / 4; // not-look: the first lamp is on the top
      return middle(whiteLight(), Math.cos(a) * D.r, Math.sin(a) * D.r, D.lamp);
    });
    this.dial.addChild(spr("rl_vs_dial"), ...this.lamps, this.digit);
    this.dial.y = D.y;
    this.screen.addChild(this.card, this.dial);
    this.hand = spr("hd_hand", 0, 0, F.hand.k);
    this.hand.anchor.set(F.hand.ax, F.hand.ay);
    this.play = new Show({
      sparks: h.sparks, flakes: h.flakes, shake: h.shake, key: h.key, screen: this.screen, card: this.card, track: this.track, plaques: this.plaques, settled: () => this.offer(), over: (f) => {
        this.visible = false;
        this.card.peek.stop();
        this.done?.(f);
      },
    });
    this.addChild(this.play.back, this.track, this.plaques[-1].box, this.plaques[1].box, this.screen, this.hand, this.play.front);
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
    return [...cardAhead(), () => void tapRing(), () => void drumShade(), () => void whiteLight(), () => void tickTex()];
  }
  private plaque(side: Side): Plaque {
    const keep = side < 0, box = new Container({ label: keep ? "keep" : "sell" }), disc = new Container({ label: "disc" }), glow = middle(whiteLight(), 0, 0, P.glow), shade = spr("rl_shade");
    const icon = keep ? spr("ic_video", 0, 0, P.icon) : spr("nt_key", 0, 0, P.key), tick = middle(tickTex(), P.tick.x, P.tick.y);
    if (!keep) icon.rotation = P.keyTurn;
    shade.scale.set(P.shade[0], P.shade[1]);
    shade.alpha = P.shadeA;
    disc.addChild(spr(keep ? "rl_vs_keep" : "rl_vs_sell"), icon, tick);
    box.addChild(shade, glow, disc);
    box.eventMode = "static";
    box.cursor = "pointer";
    box.hitArea = new Rectangle(-P.hit, -P.hit, 2 * P.hit, 2 * P.hit);
    box.on("pointertap", () => this.open && Math.abs(this.moved) < S.tap && this.choose(keep ? "keep" : "sell"));
    return { box, disc, glow, tick, home: 0 };
  }
  private number(n: number): void {
    const k = D.digit / D.k, h = reelsLook.digit.h * k;
    this.digit.begin();
    this.digit.put(n, 0, 0, k, k, -h, h);
    this.digit.end();
    this.shown = n;
  }

  /** The show, then the choice; `cells`: the winning ones; `floor`: where the console begins. Resolves with what became of the video. */
  show(cells: readonly Cell[], floor: number): Promise<Fate> {
    const { top } = reelsLook;
    this.hitArea = new Rectangle(0, top, STAGE, floor - top);
    this.left = F.think;
    this.moved = this.shift = this.caught = 0;
    this.since = -1;
    this.from = null;
    this.number(F.think);
    this.digit.tint = WHITE;
    this.hand.visible = this.dial.visible = false;
    for (const k of [-1, 1] as const) this.plaques[k].box.visible = false;
    this.visible = true;
    this.card.turn(0);
    this.play.begin(cells, top, floor);
    for (const c of cells) c.hide();
    return new Promise((done) => (this.done = done));
  }
  /** it stands in the middle: the film slides in under it, the plaques and the dial come up */
  private offer(): void {
    const { mid, fit } = this.play, L = F.track;
    this.since = 0;
    this.dial.visible = this.track.visible = true;
    this.track.position.set(mid.x, mid.y);
    this.track.scale.set(L.k, L.k * fit);
    for (const k of [-1, 1] as const) {
      const p = this.plaques[k];
      p.home = mid.x + k * P.x;
      p.box.visible = true;
      p.box.alpha = 1;
      p.box.position.set(p.home, mid.y);
      p.disc.scale.set(ONE.x);
      p.tick.visible = false;
      p.glow.alpha = 0;
      p.glow.tint = k < 0 ? N.keep : N.sell;
    }
    this.arrange();
    this.h.acts.call(F.choice.ready, () => {
      this.open = true;
      this.teach();
    });
  }

  // ---- the finger ----
  private press = (e: FederatedPointerEvent): void => {
    const p = e.getLocalPosition(this);
    this.play.hurry();
    if (!this.open || this.from || p.x < S.edge) return;
    this.unlearn();
    this.moved = this.speed = this.shift = 0;
    this.last = p.x;
    this.when = performance.now();
    this.from = { x: p.x, id: e.pointerId };
    onCancel(e.pointerId, () => {
      this.from = null;
      this.home();
    });
  };
  private move = (e: FederatedPointerEvent): void => {
    if (!this.from || !this.open || e.pointerId !== this.from.id) return;
    const x = e.getLocalPosition(this).x, now = performance.now();
    this.speed = (x - this.last) / Math.max(4, now - this.when);
    this.when = now;
    this.last = x;
    this.moved = this.shift = x - this.from.x;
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
    this.h.acts.to(this, { shift: 0, duration: S.backS, ease: ease.popStrong, overwrite: true });
  }
  /** everything where the finger (or the hint's hand) and the time have it: the window leans, the film runs under it, the plaque it goes to grows and lights up */
  private arrange(): void {
    const { mid, fit } = this.play, dx = this.shift, side = dx < 0 ? -1 : 1, near = clamp01(Math.abs(dx) / S.far), came = this.since, L = F.track;
    const lying = outCubic(came / L.inS);
    this.play.ran = dx * L.more - L.from * (1 - lying);
    this.track.run(this.play.ran);
    this.track.alpha = lying;
    this.screen.x = mid.x + dx;
    this.screen.rotation = dx * S.turn;
    this.screen.scale.set(fit * F.choice.k * (1 - Math.abs(dx) * S.lean), fit * F.choice.k);
    this.card.wash(side < 0 ? N.keep : N.sell, near);
    const ding = this.caught ? S.caught * (1 - outCubic(this.catchT / S.caughtS)) : 0;
    for (let k = -1; k <= 1; k += 2) {
      const p = this.plaques[k as Side], mine = k === side, up = outBack(clamp01((came - P.lag) / P.inS));
      const call = P.beckon * Math.max(0, k * Math.sin(came * P.hz)) * (1 - near);
      p.box.scale.set(P.k * fit * up * (mine ? 1 + S.near * near + ding + call : 1 - S.away * near + call));
      p.box.alpha = mine ? 1 : 1 - S.fade * near;
      p.glow.alpha = mine ? near * near : 0;
    }
    this.dial.scale.set(D.k * outBack(clamp01(came / D.inS)) * this.beat());
  }
  /** the dial jumps with every second */
  private beat(): number {
    const u = 1 - (this.left - Math.floor(this.left)), hot = this.left <= D.hotAt;
    return this.open ? 1 + ((hot ? D.hot : D.tick) - 1) * (1 - outCubic(u / D.tickS)) : 1;
  }
  /** the hand leads the window left, then right, until the first touch */
  private teach(): void {
    const M = F.hand, hand = this.hand, { mid } = this.play;
    const put = (): void => void (hand.x = mid.x + this.shift * M.lead);
    hand.visible = true;
    hand.alpha = this.shift = 0;
    hand.position.set(mid.x, mid.y + M.y);
    const tl = (this.lesson = this.h.acts.line({ repeat: -1, repeatDelay: M.rest, delay: M.wait }).to(hand, { alpha: 1, duration: M.fadeS }));
    for (const k of [-1, 1]) {
      tl.to(this, { shift: M.reach * k, duration: M.go, ease: ease.inOut, onUpdate: put });
      tl.to(this, { shift: 0, duration: M.home, ease: ease.inOut, onUpdate: put, delay: M.stay });
    }
    tl.to(hand, { alpha: 0, duration: M.fadeS });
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
    if (this.since < 0) return;
    this.since += dt;
    this.catchT += dt;
    this.feel();
    if (this.open) {
      this.left -= dt;
      const n = Math.max(1, Math.ceil(this.left));
      if (n !== this.shown) this.second(n);
      if (this.left <= 0) return this.choose(this.caught ? (this.caught < 0 ? "keep" : "sell") : "gone");
    }
    this.light();
    this.arrange();
  }
  /** the finger has led it far enough: a click, and the plaque leaps */
  private feel(): void {
    const c = this.from && Math.abs(this.moved) > S.far ? (this.moved < 0 ? -1 : 1) : 0;
    if (c === this.caught) return;
    this.caught = c;
    this.catchT = 0;
    haptic(c ? "press" : "tick");
  }
  private light(): void {
    const on = (this.left / F.think) * D.lamps, hot = this.left <= D.hotAt;
    for (let i = 0; i < D.lamps; i++) {
      const l = this.lamps[D.lamps - 1 - i];
      l.alpha = clamp01(on - i);
      l.tint = hot ? D.hotTint : N.blue;
    }
  }
  private second(n: number): void {
    const hot = n <= D.hotAt;
    this.number(n);
    if (hot) this.digit.tint = D.hotTint;
    haptic(hot ? "tap" : "tick");
  }

  // ---- the end ----
  private choose(f: Fate): void {
    if (!this.open) return;
    this.open = false;
    this.from = null;
    this.since = -1;
    this.unlearn();
    this.h.acts.to(this, { shift: this.shift, duration: 0, overwrite: true });
    this.dial.visible = false;
    haptic(f === "gone" ? "press" : "win");
    this.play.leave(f);
  }
}

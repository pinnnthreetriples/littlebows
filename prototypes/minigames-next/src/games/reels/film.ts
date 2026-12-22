// A won video: one of its shows (video/), then the choice. Led left (or a tap on the clapper) it is taken, led right (the key) sold for a
// key; six seconds without a choice and it is gone. The shows draw everything; here are the finger, the time and the hint's hand.
import { Container, type FederatedPointerEvent, Rectangle, type Sprite } from "pixi.js";
import { onCancel } from "../../core/pointer";
import { haptic } from "../../core/telegram";
import { reelsLook } from "../../design/parts/reels";
import { videoLook } from "../../design/parts/reelsVideo";
import { ease } from "../../design/tokens";
import { clamp01, outCubic } from "../../fx/curves";
import type { Emitter } from "../../fx/particles";
import type { Acts } from "./acts";
import { spr, tapRing, whiteLight } from "./parts";
import type { Cell, Reel } from "./reel";
import { Cards } from "./video/cards";
import { Carousel } from "./video/carousel";
import { Egg } from "./video/egg";
import { type Fate, Kit } from "./video/kit";
import { Mosaic } from "./video/mosaic";
import type { Choice, Show } from "./video/show";

const F = reelsLook.film, S = F.swipe, D = videoLook.dial;
export type { Fate } from "./video/kit";

export class Film extends Container {
  private readonly kit: Kit;
  private readonly shows: Show[];
  private show_: Show;
  /** which one comes next */
  private turn = 0;
  private readonly hand: Sprite;
  private readonly choice: Choice = { dx: 0, near: 0, since: 0, left: 0, beat: 1, ding: 0 };
  private shown = 0;
  private held = false;
  /** the choice is open: the seconds run, the finger counts */
  private open = false;
  private from: { x: number; id: number } | null = null;
  private moved = 0;
  /** the side the finger has led it to far enough, s since then */
  private caught: -1 | 0 | 1 = 0;
  private catchT = 0;
  private last = 0;
  private when = 0;
  private speed = 0;
  /** where the finger or the hint's hand has led it */
  shift = 0;
  private lesson: gsap.core.Timeline | null = null;
  private done: ((f: Fate) => void) | null = null;
  /** `only`: always this one of the shows (1..4); none: one after another */
  constructor(private readonly h: { acts: Acts; sparks: Emitter; flakes: Emitter; key: () => void; shake: (y: number, s: number) => void; only: () => number }) {
    super({ label: "film" });
    this.kit = new Kit({ sparks: h.sparks, flakes: h.flakes, shake: h.shake, key: h.key, choose: (f) => Math.abs(this.moved) < S.tap && this.choose(f) });
    this.shows = [new Mosaic(this.kit), new Carousel(this.kit), new Cards(this.kit), new Egg(this.kit)];
    this.show_ = this.shows[0];
    this.hand = spr("hd_hand", 0, 0, F.hand.k);
    this.hand.anchor.set(F.hand.ax, F.hand.ay);
    this.hand.eventMode = "none";
    this.addChild(this.kit.back, ...this.shows, this.kit.front, this.hand);
    this.eventMode = "static";
    this.on("pointerdown", this.press);
    this.on("globalpointermove", this.move);
    this.on("pointerup", this.lift);
    this.on("pointerupoutside", this.lift);
    this.visible = false;
  }
  steps(): (() => void)[] {
    return [...this.kit.steps(), ...this.shows.flatMap((s) => s.steps())];
  }
  static ahead(): (() => void)[] {
    return [() => void tapRing(), () => void whiteLight()];
  }

  /** The show, then the choice; `cells`: the winning ones; `floor`: where the console begins. Resolves with what became of the video. */
  show(cells: readonly Cell[], reels: readonly Reel[], floor: number): Promise<Fate> {
    const { top } = reelsLook, c = this.choice;
    this.hitArea = new Rectangle(0, top, reelsLook.stage.w, floor - top);
    const only = this.h.only();
    this.show_ = this.shows[(only ? only - 1 : this.turn++) % this.shows.length];
    c.left = F.think;
    c.dx = c.near = c.since = c.ding = this.moved = this.shift = this.caught = 0;
    c.beat = 1;
    this.held = this.open = false;
    this.from = null;
    this.shown = 0;
    this.hand.visible = false;
    this.visible = true;
    this.kit.begin(top, floor);
    this.second(F.think);
    this.show_.begin(cells, reels);
    haptic("press");
    return new Promise((done) => (this.done = done));
  }
  private offer(): void {
    this.kit.hush();
    this.held = true;
    this.choice.since = 0;
    this.h.acts.call(videoLook.ready, () => {
      this.open = true;
      this.teach();
    });
  }

  // ---- the finger ----
  private press = (e: FederatedPointerEvent): void => {
    const p = e.getLocalPosition(this);
    this.show_.hurry();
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
  /** the hand leads it left, then right, until the first touch */
  private teach(): void {
    const M = F.hand, hand = this.hand, { mid } = this.kit, y = mid.y + M.y * this.kit.fit;
    const put = (): void => void (hand.x = mid.x + this.shift * M.lead);
    hand.visible = true;
    hand.alpha = this.shift = 0;
    hand.position.set(mid.x, y);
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
    this.kit.step(dt);
    const over = this.show_.tick(dt);
    if (over === "show") this.offer();
    else if (over !== "none" && over !== "hold") return this.finish(over);
    if (!this.held) return;
    const c = this.choice;
    c.since += dt;
    this.catchT += dt;
    this.feel();
    if (this.open) {
      c.left -= dt;
      const n = Math.max(1, Math.ceil(c.left));
      if (n !== this.shown) this.second(n);
    }
    const hot = c.left <= D.hotAt, u = 1 - (c.left - Math.floor(c.left));
    c.beat = this.open ? 1 + ((hot ? D.hot : D.tick) - 1) * (1 - outCubic(u / D.tickS)) : 1;
    c.dx = this.shift;
    c.near = Math.sign(this.shift) * clamp01(Math.abs(this.shift) / S.far);
    c.ding = this.caught ? 1 - outCubic(this.catchT / S.caughtS) : 0;
    this.show_.hold(c);
    if (this.open && c.left <= 0) this.choose(this.caught ? (this.caught < 0 ? "keep" : "sell") : "gone");
  }
  /** the finger has led it far enough: a click */
  private feel(): void {
    const c = this.from && Math.abs(this.moved) > S.far ? (this.moved < 0 ? -1 : 1) : 0;
    if (c === this.caught) return;
    this.caught = c;
    this.catchT = 0;
    haptic(c ? "press" : "tick");
  }
  private second(n: number): void {
    this.shown = n;
    this.kit.number(n);
    if (this.open) haptic(n <= D.hotAt ? "tap" : "tick");
  }

  // ---- the end ----
  private choose(f: Fate): void {
    if (!this.open) return;
    this.open = this.held = false;
    this.from = null;
    this.unlearn();
    this.h.acts.to(this, { shift: this.shift, duration: 0, overwrite: true });
    haptic(f === "gone" ? "press" : "win");
    this.show_.leave(f, this.choice);
  }
  private finish(f: Fate): void {
    this.visible = false;
    this.kit.hide();
    this.done?.(f);
  }
}

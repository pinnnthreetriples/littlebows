// A won video: its show (video/), then the choice. Led left (or a tap on the clapper under it) it is taken, led right (the key) sold for a key; six
// seconds without a choice and it is gone. The show draws everything; here are the finger, the time and the hint's hand.
import { Container, type FederatedPointerEvent, Rectangle, Sprite } from "pixi.js";
import { onCancel } from "../../core/pointer";
import { haptic } from "../../core/telegram";
import { reelsLook } from "../../design/parts/reels";
import { videoLook } from "../../design/parts/reelsVideo";
import { ease } from "../../design/tokens";
import { clamp01, hump, lerp } from "../../fx/curves";
import type { Emitter } from "../../fx/particles";
import type { Piece } from "../chest/peek";
import type { Acts } from "./acts";
import { spr, tapRing, whiteLight } from "./parts";
import type { Cell } from "./reel";
import { type Fate, Kit } from "./video/kit";
import { type Choice, MID, Show } from "./video/show";

const F = reelsLook.film, S = F.swipe, V = videoLook;
export type { Fate } from "./video/kit";

export class Film extends Container {
  private readonly kit: Kit;
  private readonly scene: Show;
  /** the blurred moments of videos to run in the window; none: the reels' own pictures */
  private pieces: readonly Piece[] = [];
  private readonly stand = new Container({ label: "pieces" });
  /** whose turn it is */
  private turn = 0;
  private readonly hand: Sprite;
  private readonly choice: Choice = { dx: 0, near: 0, side: 0, left: 0, u: 0, ding: 0 };
  private shown = 0;
  private held = false;
  /** the choice is open: the seconds run, the finger counts */
  private open = false;
  /** a medal was pressed as soon as it stood, before the choice was open: it is carried out then */
  private early: "keep" | "sell" | null = null;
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
  /** where the window is on its way there: it comes after the finger softly, however rarely the phone tells of it */
  private led = 0;
  private lesson: gsap.core.Timeline | null = null;
  private done: ((f: Fate) => void) | null = null;
  constructor(private readonly h: { acts: Acts; sparks: Emitter; flakes: Emitter; landed: (f: "keep" | "sell") => void; gone: () => void; shake: (y: number, s: number) => void; quake: (a: number) => void; camera: (k: number, x: number, y: number) => void }) {
    super({ label: "film" });
    this.kit = new Kit({ sparks: h.sparks, flakes: h.flakes, shake: h.shake, quake: h.quake, camera: h.camera, landed: h.landed, gone: h.gone, choose: (f) => {
      if (Math.abs(this.moved) >= S.tap) return;
      if (this.open) return this.choose(f);
      // the show still ends: the medal stays pressed until it has
      if (!this.visible || this.early || f === "gone" || !this.kit.stand) return;
      this.early = f;
      this.kit.sink(f === "keep" ? -1 : 1);
    } });
    this.scene = new Show(this.kit);
    this.hand = spr("rl_ct_glove", 0, 0, F.hand.k);
    this.hand.rotation = F.hand.turn;
    this.hand.anchor.set(F.hand.ax, F.hand.ay);
    this.hand.eventMode = "none";
    this.stand.visible = false;
    this.addChild(this.stand, this.kit.back, this.scene, this.kit.front, this.hand);
    this.eventMode = "static";
    this.on("pointerdown", this.press);
    this.on("globalpointermove", this.move);
    this.on("pointerup", this.lift);
    this.on("pointerupoutside", this.lift);
    this.visible = false;
  }
  /** The videos' moments, before the first show: they are drawn once with everything else (the scene's `warm`). */
  load(pieces: readonly Piece[]): void {
    this.pieces = pieces;
    for (const p of pieces) this.stand.addChild(new Sprite(p.frames[0]));
  }
  static ahead(): (() => void)[] {
    return [() => void tapRing(), () => void whiteLight()];
  }

  /** The show, then the choice; `cells`: the winning ones; `around`: all that stand on the reels; `floor`: where the console begins. Resolves with what became of the video. */
  show(cells: readonly Cell[], around: readonly Cell[], floor: number): Promise<Fate> {
    const { top } = reelsLook, c = this.choice;
    this.hitArea = new Rectangle(0, top, reelsLook.stage.w, floor - top);
    c.left = V.think;
    c.dx = c.near = c.side = c.u = c.ding = this.moved = this.shift = this.caught = 0;
    this.held = this.open = false;
    this.from = this.early = null;
    this.shown = this.led = 0;
    this.hand.visible = false;
    this.visible = true;
    this.kit.begin(top, floor, cells[MID].x, cells[MID].y, around);
    this.second(V.think);
    this.scene.begin(cells, this.pieces[this.turn++ % this.pieces.length] ?? null);
    haptic("press");
    return new Promise((done) => (this.done = done));
  }
  private offer(): void {
    this.open = this.held = true;
    if (this.early) return this.choose(this.early);
    this.teach();
  }

  // ---- the finger ----
  private press = (e: FederatedPointerEvent): void => {
    const p = e.getLocalPosition(this);
    this.scene.hurry();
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
    const M = F.hand, hand = this.hand, { mid } = this.kit, y = mid.y + M.y;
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
    this.h.acts.to(this.hand, { alpha: 0, duration: F.hand.fadeS / 2, overwrite: true });
  }

  // ---- the time ----
  step(dt: number): void {
    if (!this.visible) return;
    this.kit.step(dt);
    const over = this.scene.tick(dt);
    if (over === "show") this.offer();
    else if (over !== "none" && over !== "hold") return this.finish(over);
    if (!this.held) return;
    const c = this.choice, most = V.hold.most, led = (this.led = lerp(this.led, this.shift, 1 - Math.exp(-dt * S.follow)));
    this.catchT += dt;
    this.feel();
    c.left -= dt;
    const n = Math.max(1, Math.ceil(c.left));
    if (n !== this.shown) this.second(n);
    c.u = clamp01(n - c.left);
    // it follows the finger less and less
    c.dx = most * Math.tanh(led / most);
    c.near = clamp01(Math.abs(led) / S.far);
    c.side = led < 0 ? -1 : led > 0 ? 1 : 0;
    c.ding = this.caught ? hump(this.catchT / S.caughtS) : 0;
    this.scene.hold(c);
    if (c.left <= 0) this.choose(this.caught ? (this.caught < 0 ? "keep" : "sell") : "gone");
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
    this.scene.dial.number(n);
    if (this.open) haptic(n < V.hot ? "tap" : "tick");
  }

  // ---- the end ----
  private choose(f: Fate): void {
    if (!this.open) return;
    this.open = this.held = false;
    this.from = null;
    this.unlearn();
    this.h.acts.to(this, { shift: this.shift, duration: 0, overwrite: true });
    haptic(f === "gone" ? "press" : "win");
    this.scene.leave(f);
  }
  private finish(f: Fate): void {
    this.visible = false;
    this.kit.hide();
    this.done?.(f);
  }
}

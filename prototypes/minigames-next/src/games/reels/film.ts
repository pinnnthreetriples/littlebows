// A won video: its show (video/), then the choice. Led left (or a tap on the clapper under it) it is taken, led right (the key) sold for a key; six
// seconds without a choice and it is gone, or kept if he may not have been looking (`show`). The show draws everything; here are the finger, the time and the hint's hand.
import { Container, type FederatedPointerEvent, Rectangle, Sprite } from "pixi.js";
import { onCancel } from "../../core/pointer";
import { accent } from "./sound";
import { haptic } from "../../core/telegram";
import { reelsLook } from "../../design/parts/reels";
import { videoLook } from "../../design/parts/reelsVideo";
import { ease } from "../../design/tokens";
import { clamp01, hump, lerp, smooth } from "../../fx/curves";
import type { Emitter } from "../../fx/particles";
import type { Piece } from "../../ui/pixi/peekFilm";
import type { Acts } from "./acts";
import { spr, tapRing, whiteLight } from "./parts";
import type { Cell } from "./reel";
import { weigh } from "./video/frames";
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
  /** what becomes of it without a choice */
  private late: Fate = "gone";
  /** what a finger asked for before that: it is done as soon as the choice is open */
  private wish: Fate | null = null;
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
  /** s of the hint's hand; Infinity: it has gone */
  private lesson = Infinity;
  private done: ((f: Fate) => void) | null = null;
  /** where a finger counts: the field; the winning cells */
  private readonly area = new Rectangle(0, reelsLook.top, reelsLook.stage.w, 0);
  private cells: readonly Cell[] = [];
  /** it is born out of the crystal ball, here (gala/orb.ts): the clappers are in it already; null: they clap together on the reels */
  private born: { readonly x: number; readonly y: number } | null = null;
  constructor(private readonly h: { acts: Acts; sparks: Emitter; flakes: Emitter; landed: (f: "keep" | "sell") => void; gone: () => void; shake: (y: number, s: number) => void; quake: (a: number) => void; lamps: (k: number) => void; run: () => void; /** the console's half-dark, 0..1 */ desk: (k: number) => void; camera: (k: number, x: number, y: number) => void }) {
    super({ label: "film" });
    this.hitArea = this.area;
    this.kit = new Kit({ sparks: h.sparks, flakes: h.flakes, shake: h.shake, quake: h.quake, lamps: h.lamps, run: h.run, camera: h.camera, landed: h.landed, gone: h.gone, choose: (f) => Math.abs(this.moved) < S.tap && this.ask(f) });
    this.scene = new Show(this.kit);
    this.hand = spr("rl_ct_glove", 0, 0, F.hand.k);
    this.hand.rotation = F.hand.turn;
    this.hand.anchor.set(F.hand.ax, F.hand.ay);
    this.hand.eventMode = "none";
    this.stand.visible = false;
    this.addChild(this.stand, this.kit.cloth, this.kit.back, this.scene, this.kit.front, this.hand);
    this.eventMode = "static";
    this.on("pointerdown", this.press);
    this.on("globalpointermove", this.move);
    this.on("pointerup", this.lift);
    this.on("pointerupoutside", this.lift);
    this.visible = false;
  }
  /** The videos' moments, before the show: none, the reels' own pictures. */
  load(pieces: readonly Piece[]): void {
    this.pieces = pieces;
    this.turn = 0;
    for (const c of this.stand.removeChildren()) c.destroy();
    for (const p of pieces) {
      weigh(p);
      this.stand.addChild(new Sprite(p.frames[0]));
    }
  }
  /** the velvet is shut: nothing of the reels is seen */
  get covers(): boolean {
    return this.visible && this.kit.shut;
  }
  /** a press on the emerald: true once the velvet opens on the reels again, what is left of it is cut short */
  hastens(): boolean {
    if (!this.kit.open) return false;
    this.scene.hurry();
    return true;
  }
  /** how far the arch's lamps are out, 0..1 */
  get gloom(): number {
    return this.visible ? this.scene.gloom : 0;
  }
  static ahead(): (() => void)[] {
    return [() => void tapRing(), () => void whiteLight()];
  }

  /** The show, then the choice; `cells`: the winning ones; `around`: all that stand on the reels; `floor`: where the console begins; `mild`: without a choice it is kept. Resolves with what became of the video. */
  show(cells: readonly Cell[], around: readonly Cell[], floor: number, mild: boolean, born: { readonly x: number; readonly y: number } | null = null): Promise<Fate> {
    const { top } = reelsLook, c = this.choice;
    this.late = mild ? "keep" : "gone";
    this.cells = cells;
    this.born = born;
    this.area.height = floor - top;
    c.left = V.think;
    c.dx = c.near = c.side = c.u = c.ding = this.moved = this.shift = this.caught = 0;
    this.held = this.open = false;
    this.from = this.wish = null;
    this.shown = this.led = 0;
    this.lesson = Infinity;
    this.hand.visible = false;
    this.visible = true;
    const { x, y } = born ?? cells[MID];
    this.kit.begin(top, floor, x, y, around);
    this.second(V.think);
    this.scene.begin(cells, this.pieces[this.turn++ % this.pieces.length] ?? null, !!born);
    this.h.desk(V.desk);
    accent("film");
    haptic("press");
    return new Promise((done) => (this.done = done));
  }
  /** The field has another height now (`floor`: where the console begins; the cells stand in their new places): all of it stands anew, the time runs on. */
  place(floor: number): void {
    if (!this.visible) return;
    const { top } = reelsLook, { x, y } = this.born ?? this.cells[MID];
    this.area.height = floor - top;
    this.kit.seat(top, floor, x, y);
    this.scene.place();
  }
  private offer(): void {
    this.open = this.held = true;
    if (this.wish) this.choose(this.wish);
    else if (!this.from) this.lesson = -F.hand.wait;
  }
  /** a medal was tapped, or the window led far enough: at once, or as soon as the choice is open */
  private ask(f: Fate): void {
    if (this.open) return this.choose(f);
    if (!this.scene.takes || f === "gone") return;
    if (!this.wish) haptic("press");
    this.wish = f;
    this.kit.pressed = f === "keep" ? -1 : 1;
    this.scene.wished = true;
  }

  // ---- the finger ----
  private press = (e: FederatedPointerEvent): void => {
    const p = e.getLocalPosition(this);
    this.scene.hurry();
    if (!this.scene.takes || this.wish || this.from || p.x < S.edge) return;
    this.unlearn();
    this.moved = this.speed = this.shift = 0;
    this.last = p.x;
    this.when = performance.now();
    this.from = { x: p.x, id: e.pointerId };
    onCancel(e.pointerId, () => {
      this.from = null;
      this.kit.pressed = 0;
      this.home();
    });
  };
  private move = (e: FederatedPointerEvent): void => {
    if (!this.from || e.pointerId !== this.from.id) return;
    const x = e.getLocalPosition(this).x, now = performance.now();
    this.speed = (x - this.last) / Math.max(4, now - this.when);
    this.when = now;
    this.last = x;
    this.moved = this.shift = x - this.from.x;
  };
  private lift = (e: FederatedPointerEvent): void => {
    if (!this.from || e.pointerId !== this.from.id) return;
    this.from = null;
    if (!this.wish) this.kit.pressed = 0;
    const far = Math.abs(this.moved), flick = performance.now() - this.when < S.flickMs && Math.abs(this.speed) > S.flick && far > S.flickMin && this.speed * this.moved > 0;
    if (far > S.far || flick) this.ask(this.moved < 0 ? "keep" : "sell");
    else this.home();
  };
  private home(): void {
    this.h.acts.to(this, { shift: 0, duration: S.backS, ease: ease.popStrong, overwrite: true });
  }
  /** The hand leads it left, then right, once, its finger on the frame's lower bar; then it goes: the clock is louder than a hint. A touch takes it away. */
  private teach(dt: number): void {
    const M = F.hand, { hand } = this, { mid, k } = this.kit, one = M.go + M.stay + M.home, t = (this.lesson += dt), end = 2 * one; // not-look: left and right
    if (this.lesson === Infinity) return;
    hand.visible = t > 0 && t < end + M.fadeS;
    if (!hand.visible) return void (t > 0 && this.unlearn());
    const u = t % one, side = t < one ? -1 : 1, on = t < end ? smooth(0, M.go, u) * (1 - smooth(M.go + M.stay, one, u)) : 0;
    this.shift = side * M.reach * on;
    hand.alpha = clamp01(t / M.fadeS) * (1 - clamp01((t - end) / M.fadeS));
    hand.position.set(mid.x + this.shift * M.lead, mid.y + M.y * k);
    hand.rotation = M.turn + M.swing[side < 0 ? 0 : 1] * on;
  }
  private unlearn(): void {
    this.lesson = Infinity;
    this.hand.visible = false;
  }

  // ---- the time ----
  step(dt: number): void {
    if (!this.visible) return;
    this.kit.step(dt);
    const over = this.scene.tick(dt);
    if (over === "show") this.offer();
    else if (over !== "none" && over !== "hold") return this.finish(over);
    if (!this.held) return;
    this.teach(dt);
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
    if (c.left <= 0) this.choose(this.caught ? (this.caught < 0 ? "keep" : "sell") : this.late);
  }
  /** the finger has led it far enough: a click */
  private feel(): void {
    const c = this.from && Math.abs(this.moved) > S.far ? (this.moved < 0 ? -1 : 1) : 0;
    if (c === this.caught) return;
    this.caught = c;
    this.catchT = 0;
    accent(c ? "lock" : "tick");
    haptic(c ? "press" : "tick");
  }
  private second(n: number): void {
    this.shown = n;
    this.scene.dial.number(n);
    if (this.open && n > V.count.from) haptic("tick");
  }

  // ---- the end ----
  private choose(f: Fate): void {
    if (!this.open) return;
    this.open = this.held = false;
    this.from = null;
    this.kit.pressed = 0;
    this.unlearn();
    this.h.acts.to(this, { shift: this.shift, duration: 0, overwrite: true });
    accent(f === "gone" ? "vanish" : "seal");
    haptic(f === "gone" ? "press" : "win");
    this.scene.leave(f);
  }
  private finish(f: Fate): void {
    this.visible = false;
    this.kit.hide();
    this.done?.(f);
  }
}

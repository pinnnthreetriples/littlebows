// The blow the whole theatre feels: the arch, the reels and the console jump together and ring out, a hair larger while they do, so that no edge
// shows. A great blow holds the picture still for a moment first (the hit-stop): its clocks stand, and then everything goes on. A pure function of
// the time since the blow; nothing is made in a frame.
import type { Container } from "pixi.js";
import { quakeLook as Q } from "../../design/parts/reelsQuake";

export class Quake {
  private a = 0;
  private t = 0;
  private still = 0;
  private x = 0;
  private y = 0;
  private s = 1;
  /** the living eye over it (eye.ts): how much nearer it is, how far the picture is thrown aside and down, units */
  private near = 0;
  private dx = 0;
  private dy = 0;
  /** the stage's height, units; how far a blow and the eye have pushed its lower edge under its place, in its own units */
  private high = 0;
  dip = 0;
  /** `moved`: the picture has just been moved: the console, which stands on the screen's edge, is held in sight (stage.ts) */
  constructor(private readonly root: Container, private readonly midX: number, private readonly moved: () => void) {}
  /** Another screen: the lower edge is somewhere else at once, also while the eye stands still over a win. */
  set tall(v: number) {
    this.high = v;
    this.put();
  }
  /** where the theatre stands: its corner on the screen, its scale */
  seat(x: number, y: number, s: number): void {
    this.x = x;
    this.y = y;
    this.s = s;
    this.put();
  }
  /** A blow so strong (units, `quakeLook.at`): a weaker one does not cut into a stronger one that still rings. `still`: how long it holds the picture, s. */
  hit(a: number, still: number = a >= Q.stop.from ? Q.stop.s : 0): void {
    if (a <= this.left) return;
    this.a = a;
    this.t = 0;
    if (still) this.still = still;
  }
  /** where the eye is now; it keeps the picture's edges out of sight by itself */
  look(near: number, dx: number, dy: number): void {
    if (near === this.near && dx === this.dx && dy === this.dy) return;
    this.near = near;
    this.dx = dx;
    this.dy = dy;
    this.put();
  }
  /** what is left of the last blow, units */
  private get left(): number {
    return this.a * Math.exp(-this.t * Q.damp);
  }
  /** `dt` s have gone by; gives how many of them the clocks of the show may count */
  step(dt: number): number {
    if (this.still > 0) {
      this.still -= dt;
      return 0;
    }
    if (!this.a) return dt;
    this.t += dt;
    if (this.left < Q.rest) this.a = 0;
    this.put();
    return dt;
  }
  /** the clocks stand */
  get holds(): boolean {
    return this.still > 0;
  }
  private put(): void {
    const e = this.a ? this.left : 0, q = e / Q.grow, k = 1 + q + this.near;
    const y = this.dy + e * Math.cos(this.t * Q.w[0]) - this.midX * q - Q.eyeY * this.near;
    this.root.scale.set(this.s * k);
    this.root.position.set(this.x + (this.dx + Q.side * e * Math.sin(this.t * Q.w[1]) - this.midX * (k - 1)) * this.s, this.y + y * this.s);
    this.dip = (y + this.high * (k - 1)) / k;
    this.moved();
  }
}

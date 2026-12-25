// The living eye of a spin of «Барабаны»: it leaps to the reels with the press, is drawn back as they are drawn back, rushes in as they are thrown and nearer the
// harder they are driven, steps back with every reel that has struck, and leaps in again at a win, the nearer the more it brings. Every blow of a reel
// throws it aside and down on a spring, the later the reel the heavier. It is never so far aside that the picture's edge comes in: it is drawn nearer then.
import { reelsLook } from "../../design/parts/reels";
import { spinLook } from "../../design/parts/reelsSpin";
import { lerp, outQuad, smooth } from "../../fx/curves";
import type { Quake } from "./quake";

const E = spinLook.eye, ALL = reelsLook.cols.length, MID = reelsLook.stage.w / 2, STEP = 1 / 120; // not-look: s, a long frame is walked in short steps
/** s since the press while there is none */
const OFF = Infinity;

export class Eye {
  private t = OFF;
  private quick = false;
  private near = 0;
  private speed = 0;
  private x = 0;
  private vx = 0;
  private y = 0;
  private vy = 0;
  private hits: number = ALL;
  constructor(private readonly quake: Quake) {}
  launch(quick: boolean): void {
    this.t = 0;
    this.hits = 0;
    this.quick = quick;
  }
  /** the reel `i` has struck, `k` times as hard as it does by itself */
  blow(i: number, k: number): void {
    const a = E.kick.y[i] * k * (this.quick ? E.quick : 1);
    this.hits = i + 1;
    this.vy = a * E.kick.w;
    this.vx = ((reelsLook.cols[i] - MID) / MID) * E.kick.x * k * E.kick.w;
    this.speed -= E.recoil * k;
  }
  /** a win's blow, 0..1 how strong */
  leap(k: number): void {
    this.speed += lerp(E.win.leap[0], E.win.leap[1], k);
  }
  /** `drive`: how fast the reels run, cells a s; `heat`: how hard they are wound; `win`: how much of a win's light stands, 0..1, `share`: how big it is; `aside`: something else has the stage */
  step(dt: number, drive: number, heat: number, win: number, share: number, aside: boolean): void {
    this.t += dt;
    const back = E.press.s + E.press.backS, runs = this.t !== OFF && this.hits < ALL;
    // the press and the draw back are one move with the reels: a function of the time
    if (runs && this.t < back) {
      const u = this.t / E.press.s;
      this.near = E.press.k * (u < 1 ? outQuad(u) : 1 - smooth(0, 1, (this.t - E.press.s) / E.press.backS));
      this.speed = 0;
    } else {
      const left = 1 - this.hits / ALL, run = runs ? (lerp(E.run.k[0], E.run.k[1], smooth(E.run.from, E.run.to, drive)) + E.run.heat * heat + E.run.creep[0] * Math.min(this.t, E.run.creep[1])) * left : 0, to = aside ? 0 : Math.max(run, win > 0 ? win * lerp(E.win.k[0], E.win.k[1], share) : 0);
      for (let s = Math.min(dt, STEP * 8); s > 0; s -= STEP) { // not-look: never more than eight
        const h = Math.min(s, STEP);
        this.speed += ((to - this.near) * E.w * E.w - 2 * E.damp * E.w * this.speed) * h;
        this.near += this.speed * h;
      }
    }
    this.swing(dt);
    if (this.near < E.rest && Math.abs(this.speed) < E.rest && this.near > -E.rest && !runs && !win) this.near = this.speed = 0;
    // as near as it must be for the edges to stay out of sight
    const room = Math.max(Math.abs(this.x) / MID, Math.abs(this.y) / E.tall);
    this.quake.look(Math.max(0, this.near, room), this.x, this.y);
  }
  private swing(dt: number): void {
    const { w, damp, rest } = E.kick;
    if (!this.x && !this.y && !this.vx && !this.vy) return;
    for (let s = Math.min(dt, STEP * 8); s > 0; s -= STEP) { // not-look: as above
      const h = Math.min(s, STEP);
      this.vx -= (this.x * w * w + 2 * damp * w * this.vx) * h;
      this.vy -= (this.y * w * w + 2 * damp * w * this.vy) * h;
      this.x += this.vx * h;
      this.y += this.vy * h;
    }
    if (Math.abs(this.x) + Math.abs(this.y) < rest && Math.abs(this.vx) + Math.abs(this.vy) < rest * w) this.x = this.y = this.vx = this.vy = 0;
  }
}

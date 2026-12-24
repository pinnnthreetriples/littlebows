// The antique watch of «Тапай, заводи»: it comes up out of the console's stone and stands in the middle of the running reels. A tap never moves it aside: it is pressed straight in and its hands
// run faster. Wound to the top its hands meet at the twelve and it holds its breath; the rest is the finale's (windFinale.ts).
import { Container, type Sprite } from "pixi.js";
import { watchLook as L } from "../../design/parts/reelsWatch";
import { approach, clamp01, inCubic, lerp, TAU } from "../../fx/curves";
import { spr } from "./parts";

export type Mood = "wind" | "breath" | "storm";
const H = L.hands;

export class Watch {
  readonly body = new Container({ label: "windWatch" });
  /** what shines on it, for the layer of the lights */
  readonly lights = new Container({ label: "windWatchLights" });
  /** how fast its hands run, a share of the fastest: all that speeds up with it follows this one number */
  pace = 0;
  private readonly minute: Sprite;
  private readonly hour: Sprite;
  private x = 0;
  private y = 0;
  private fit = 1;
  private toX = 0;
  private toY = 0;
  private t = -1;
  private out = -1;
  private k = 0;
  private kv = 0;
  private wide = 0;
  private struck = false;
  private early = 0;
  /** rounds a second; what the last taps have thrown on it; where the minute hand is */
  private speed = 0;
  private kick = 0;
  private turn = 0;

  constructor() {
    this.minute = spr("rl_fm_streak");
    this.hour = spr("rl_fm_streak");
    this.body.addChild(spr("rl_wd_plate"), this.hour, this.minute);
    this.show(false);
  }
  private show(on: boolean): void {
    this.body.visible = this.lights.visible = on;
  }
  place(x: number, y: number, fit: number, toX: number, toY: number): void {
    this.x = x;
    this.y = y;
    this.fit = fit;
    this.toX = toX;
    this.toY = toY;
  }
  get on(): boolean {
    return this.t >= 0;
  }
  /** it stands there and takes taps */
  get stands(): boolean {
    return this.t >= L.inS && this.out < 0;
  }
  get size(): number {
    return this.fit;
  }
  /** where its lower edge is now */
  get foot(): number {
    return this.body.y + (L.ring / 2) * this.wide;
  }
  /** the numeral `i` (0: the one a tap lights first), from the middle of the watch, in its own units */
  readonly at = { x: 0, y: 0 };
  numeral(i: number): { x: number; y: number } {
    const a = ((i + 1) / L.numerals) * TAU - TAU / 4;
    this.at.x = Math.cos(a) * L.numeralR;
    this.at.y = Math.sin(a) * L.numeralR;
    return this.at;
  }
  open(): void {
    if (this.on && this.out < 0) return;
    this.t = 0;
    this.out = -1;
    this.k = this.kv = this.speed = this.kick = this.early = this.pace = 0;
    this.struck = false;
    this.show(true);
  }
  /** it goes back into the stone */
  close(): void {
    if (this.on && this.out < 0) this.out = 0;
  }
  /** the finale has taken it apart: it is not there any more */
  gone(): void {
    this.t = this.out = -1;
    this.pace = 0;
    this.show(false);
  }
  /** a tap; `h`: how far it is wound */
  hit(h: number): void {
    this.k = Math.min(this.k, -lerp(L.press[0], L.press[1], h));
    this.kv = 0;
    this.kick += H.kick;
  }
  /** a tap while it is thrown in */
  wait(): void {
    if (this.on && this.out < 0) this.early++;
  }
  /** True in the frame it strikes its place */
  step(dt: number, mood: Mood, heat: number): boolean {
    if (!this.on) return false;
    this.t += dt;
    if (this.out >= 0) this.out += dt;
    this.kv += (-this.k * L.spring.stiff - this.kv * L.spring.damp) * Math.min(dt, 0.02); // not-look: a long frame does not throw the spring
    this.k += this.kv * Math.min(dt, 0.02); // not-look: the same
    const now = !this.struck && this.t >= L.inS;
    if (now) {
      this.struck = true;
      this.kv += L.slam;
      for (; this.early > 0; this.early--) this.hit(heat);
    }
    this.kick = approach(this.kick, 0, H.damp, dt);
    this.speed = mood === "breath" ? approach(this.speed, 0, 1 / H.breathS, dt) : approach(this.speed, lerp(H.rest, H.top, heat * heat), H.rate, dt);
    const v = mood === "breath" ? this.speed : this.speed + this.kick;
    this.turn += v * TAU * dt;
    this.pace = clamp01(v / H.top);
    this.minute.rotation = this.turn - TAU / 4;
    this.hour.rotation = this.turn / H.hour - TAU / 4;
    this.draw();
    if (this.out >= L.outS) this.gone();
    return now;
  }
  private draw(): void {
    const u = clamp01(this.t / L.inS), low = 1 - Math.pow(u, L.rise), go = inCubic(clamp01(this.out / L.outS)), down = low + (1 - low) * go;
    this.wide = this.fit * lerp(1, L.from, low) * lerp(1, L.away, go) * (1 + this.k);
    this.body.position.set(lerp(this.x, this.toX, down), lerp(this.y, this.toY, down));
    this.body.scale.set(this.wide);
    this.lights.position.copyFrom(this.body.position);
    this.lights.scale.set(this.wide);
  }
}

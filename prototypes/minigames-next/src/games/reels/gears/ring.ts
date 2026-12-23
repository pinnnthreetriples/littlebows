// The clock of «Лови шестерёнки»: a great painted ring rises behind the gears with a chain of lights on it; a fuse burns round it and puts them
// out one by one, the seconds stand in its middle. It burns out hotter and quicker; at the end the last light goes with a flash.
import { Container, type Sprite, Texture } from "pixi.js";
import { reelsLook } from "../../../design/parts/reels";
import { gearsLook } from "../../../design/parts/reelsGears";
import { approach, clamp01, lerp, mixTint, outBack, outCubic, TAU } from "../../../fx/curves";
import { type Emitter, fly } from "../../../fx/particles";
import { middle, part, spr } from "../parts";

const R = gearsLook.ring, L = R.lights, H = R.head, N = R.count, K = gearsLook.colors, UP = -Math.PI / 2;

export class ClockRing {
  /** the ring and the number (under the gears); their lights */
  readonly body = new Container({ label: "clockRing" });
  readonly lights = new Container({ label: "clockLights" });
  private readonly rim = spr(R.art);
  private readonly pics = [part("rl_bw_d1"), part("rl_bw_d2"), part("rl_bw_d3")];
  private readonly num = middle(Texture.EMPTY);
  private readonly dots: Sprite[] = [];
  private readonly head = spr("rl_vd_burst");
  private readonly glow = spr("rl_glow");
  private t = 0;
  private second = 0;
  private since = 1;
  private owed = 0;
  private gone = -1;
  /** s since a heartbeat */
  private struck = 1;
  private k = 1;
  constructor(private readonly sparks: Emitter) {
    this.k = R.d / this.rim.texture.width;
    this.body.addChild(this.rim, this.num);
    for (let i = 0; i < L.n; i++) {
      const s = spr("rl_glow"), a = UP + (i / L.n) * TAU;
      s.position.set(Math.cos(a) * L.r * R.d, Math.sin(a) * L.r * R.d);
      s.tint = K.warm;
      this.dots.push(s);
      this.lights.addChild(s);
    }
    this.glow.tint = K.ember;
    this.lights.addChild(this.glow, this.head);
    for (const s of this.lights.children) s.blendMode = "add";
    this.hide();
  }
  hide(): void {
    this.body.visible = this.lights.visible = false;
  }
  place(y: number): void {
    this.body.position.set(reelsLook.stage.w / 2, y);
    this.lights.position.copyFrom(this.body.position);
  }
  open(): void {
    this.t = this.second = 0;
    this.gone = -1;
    this.since = this.struck = 1;
    this.num.visible = false;
    this.body.visible = this.lights.visible = true;
    this.step(0, 0, 1, 0);
  }
  /** something is read over the number: it steps back */
  shaded = false;
  private shade = 0;
  /** a heartbeat of the last second */
  beat(): void {
    this.struck = 0;
  }
  /** all of it blazes and goes: caught them all, or the time is over */
  close(): void {
    this.gone = 0;
  }
  /** `sec`: the number that stands now; `left`: 1 to 0, what is left of the time; `hot`: how near the end */
  step(dt: number, sec: number, left: number, hot: number): void {
    if (!this.body.visible) return;
    this.t += dt;
    this.since += dt;
    this.struck += dt;
    if (this.gone >= 0) this.gone += dt;
    const come = outBack(this.t / R.inS, R.over), out = this.gone < 0 ? 0 : clamp01(this.gone / R.end.s), k = lerp(R.from, 1, come) * (1 + out / 4) * (1 + R.beat.k * (1 - clamp01(this.struck / R.beat.s)) ** 2), a = clamp01((this.t / R.inS) * 2) * (1 - out);
    this.body.scale.set(k);
    this.lights.scale.set(k);
    this.rim.scale.set(this.k);
    // it turns in to its place as a dial does and stands there
    this.rim.rotation = R.turnIn * (1 - outCubic(this.t / R.inS));
    this.rim.tint = mixTint(R.tint, R.bright, Math.max(hot, this.gone >= 0 ? 1 : 0));
    this.body.alpha = R.a * a;
    this.lights.alpha = a;
    this.lit(left, hot);
    this.fuse(dt, left, hot, k);
    if (sec !== this.second && sec > 0 && this.gone < 0) {
      this.since = 0;
      this.num.texture = this.pics[sec - 1];
      this.num.visible = true;
    }
    this.second = sec;
    const u = clamp01(this.since / N.inS), v = clamp01((this.since - N.inS) / N.fadeS);
    this.num.scale.set(N.k * lerp(N.from, 1, outCubic(u)));
    this.shade = approach(this.shade, this.shaded ? 1 : 0, N.underRate, dt);
    this.num.alpha = u * lerp(N.a, N.rest, v) * lerp(1, N.under, this.shade);
    this.num.tint = mixTint(N.tint, N.hot, Math.max(hot, 1 - v));
    this.num.visible &&= this.gone < 0;
  }
  private lit(left: number, hot: number): void {
    const tint = mixTint(K.warm, K.ember, hot);
    for (let i = 0; i < this.dots.length; i++) {
      const s = this.dots[i], on = this.gone >= 0 ? 1 : clamp01((left * L.n - (L.n - 1 - i)) + 0), wave = 0.7 + 0.3 * Math.sin(this.t * L.waveHz + i * L.step); // not-look: a wave along the chain
      s.alpha = Math.max(L.off, on * L.a * wave, this.struck < R.beat.s ? 1 - this.struck / R.beat.s : 0);
      s.scale.set(L.k * (1 + on * hot * L.hotK));
      s.tint = tint;
    }
  }
  /** the light that runs along the ring; the lights behind it are out */
  private fuse(dt: number, left: number, hot: number, k: number): void {
    const { head, glow } = this, on = left < 1 && left > 0 && this.gone < 0, a = UP + (1 - left) * TAU, x = Math.cos(a) * L.r * R.d, y = Math.sin(a) * L.r * R.d;
    head.visible = glow.visible = on;
    if (!on) return;
    const beat = 1 + H.beat * Math.sin(this.t * H.hz);
    head.position.set(x, y);
    glow.position.set(x, y);
    head.scale.set(H.k * beat * (1 + hot / 2));
    head.rotation += dt * 3;
    glow.scale.set(H.glow * beat * (1 + hot / 2));
    this.owed += dt * (1 + hot);
    if (this.owed < H.every) return;
    this.owed = 0;
    fly(this.sparks, gearsLook.fuse, this.body.x + x * k, this.body.y + y * k, 2);
  }
}

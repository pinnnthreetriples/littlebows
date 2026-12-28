// The name of a gift in the gold lettering of the scene (art/rl_abc.png): its letters fall from before the eye one after another, each strikes its place and gives under its own blow; when the last one is
// in, all of them slam. While they stand a leap and a light run through them again and again. Each letter is a piece of the one picture: nothing is made in a frame.
import { Container, Rectangle, type Sprite, Texture } from "pixi.js";
import { abcLook } from "../../../design/parts/reelsAbc";
import { galaLook } from "../../../design/parts/reelsGala";
import { bell, clamp01, inCubic, lerp } from "../../../fx/curves";
import { blink, part, spr } from "../parts";

const A = abcLook, G = A.glyphs, T = galaLook.title, V = T.wave, NEVER = Infinity;

interface Letter {
  s: Sprite; hot: Sprite; /** its place from the middle of the line */ x: number; /** it has struck */ in: boolean;
}

export class Title {
  /** the soft night under them and the letters; their light, for the layer of the lights */
  readonly body = new Container({ label: "galaTitle" });
  readonly shine = new Container({ label: "galaTitleShine" });
  private readonly night = spr("rl_glow");
  private readonly all: Letter[];
  private readonly cuts = new Map<string, Texture>();
  private n = 0;
  /** how wide the line is, units of its own */
  private wide = 0;
  /** s since it was said; since it goes */
  private t = NEVER;
  private out = NEVER;
  private x = 0;
  private y = 0;
  private k = 1;
  /** `struck`: a letter is in its place there, the last one */
  constructor(private readonly struck: (x: number, y: number, last: boolean) => void) {
    const t = this.cut(" ");
    this.all = Array.from({ length: T.most }, () => {
      const s = blink(t), hot = blink(t);
      for (const o of [s, hot]) o.anchor.set(0.5, A.mid / A.h);
      hot.blendMode = "add";
      hot.tint = T.hot.tint;
      return { s, hot, x: 0, in: false };
    });
    this.night.tint = T.night.tint;
    this.body.addChild(this.night, ...this.all.map((o) => o.s));
    this.shine.addChild(...this.all.map((o) => o.hot));
    this.body.eventMode = this.shine.eventMode = "none";
    this.body.once("destroyed", () => {
      for (const c of this.cuts.values()) c.destroy(false);
    });
    this.stop();
  }
  /** the letter's piece of the picture (a space: the first letter's, never seen) */
  private cut(c: string): Texture {
    let t = this.cuts.get(c);
    if (t) return t;
    const from = part("rl_abc"), [x, y, w] = G[c] ?? G["А"], kx = from.frame.width / from.orig.width, ky = from.frame.height / from.orig.height;
    t = new Texture({ source: from.source, frame: new Rectangle(from.frame.x + x * kx, from.frame.y + y * ky, w * kx, A.h * ky), orig: new Rectangle(0, 0, w, A.h) });
    this.cuts.set(c, t);
    return t;
  }
  /** Its letters are cut ahead, before anybody waits for them. */
  learn(text: string): void {
    for (const c of text) if (c !== " ") this.cut(c);
  }
  get on(): boolean {
    return this.t < NEVER;
  }
  /** s until the last letter has struck */
  get whole(): number {
    return T.lag * (this.n - 1) + T.s;
  }
  /** half of how wide it stands */
  get half(): number {
    return (this.wide * this.k) / 2;
  }
  /** Falls in, its middle at (x, y), `k` big at most: never wider than the stage. */
  say(text: string, x: number, y: number, k: number): void {
    let at = 0;
    this.n = 0;
    for (const c of text) {
      if (c === " ") {
        at += A.space;
        continue;
      }
      const [, , , room] = G[c], o = this.all[this.n++];
      o.s.texture = o.hot.texture = this.cut(c);
      o.x = at + room / 2;
      o.in = false;
      at += room;
    }
    this.wide = at;
    for (let i = 0; i < this.n; i++) this.all[i].x -= at / 2;
    this.k = Math.min(k * T.k, T.room / at);
    this.x = x;
    this.y = y;
    this.t = 0;
    this.out = NEVER;
    this.body.visible = this.shine.visible = true;
    this.step(0);
  }
  /** another place, the field has changed under it */
  move(y: number, k: number): void {
    this.y = y;
    this.k = Math.min(k * T.k, T.room / Math.max(1, this.wide));
  }
  /** they go up one after another */
  leave(): void {
    if (this.on && this.out === NEVER) this.out = 0;
  }
  stop(): void {
    this.t = this.out = NEVER;
    this.body.visible = this.shine.visible = false;
    for (const o of this.all) o.s.visible = o.hot.visible = false;
  }
  step(dt: number): void {
    if (this.t === NEVER) return;
    this.t += dt;
    this.out += dt;
    if (this.out < NEVER && this.out >= T.out.s + T.out.lag * this.n) return this.stop();
    const since = this.t - this.whole, slam = since < 0 ? 0 : T.ring.k * Math.exp(-since * T.ring.damp) * Math.cos(since * T.ring.w), breath = 1 + T.breath * Math.sin(this.t * T.hz), N = T.night, on = clamp01(this.t / this.whole) * (1 - this.gone(0));
    this.night.position.set(this.x, this.y);
    this.night.alpha = N.a * on;
    this.night.setSize(this.wide * this.k * N.wide, A.h * this.k * N.tall);
    // the wave of the leaps: where its head is now
    const beat = since < V.first ? -1 : (since - V.first) % V.every;
    for (let i = 0; i < this.all.length; i++) {
      const o = this.all[i];
      if (i >= this.n) o.s.visible = o.hot.visible = false;
      else this.lay(o, i, slam, breath, beat);
    }
  }
  /** how far the letter `i` has gone up, 0..1 */
  private gone(i: number): number {
    return this.out < NEVER ? clamp01((this.out - i * T.out.lag) / T.out.s) : 0;
  }
  private lay(o: Letter, i: number, slam: number, breath: number, beat: number): void {
    const { s, hot } = o, t = this.t - i * T.lag, u = clamp01(t / T.s), rung = t - T.s, gone = this.gone(i);
    s.visible = t > 0 && gone < 1;
    if (!s.visible) return void (hot.visible = false);
    const fall = 1 - u ** T.pow, own = rung < 0 ? 0 : T.ring.k * Math.exp(-rung * T.ring.damp) * Math.cos(rung * T.ring.w), hop = beat < 0 ? 0 : bell((beat - i * V.lag) / V.s), press = (own + slam) / 2, up = inCubic(gone);
    const near = lerp(1, T.from, fall) * breath * (1 + V.k * hop), k = this.k * near;
    // it is thrown from the middle outwards, and falls to its place
    s.position.set(this.x + o.x * this.k * lerp(1, 1.6, fall) * breath, this.y - V.y * hop * this.k - T.out.y * up); // not-look: wider apart as they are nearer
    s.scale.set(k * (1 + press), k * (1 - press));
    s.rotation = T.lean * fall * (i % 2 ? 1 : -1);
    s.alpha = clamp01(u * 3) * (1 - up); // not-look: it is seen at once
    if (!o.in && t >= T.s) {
      o.in = true;
      this.struck(s.x, s.y, i === this.n - 1);
    }
    const lit = rung < 0 ? 0 : T.hot.a * (1 - clamp01(rung / T.hot.s)) ** 2, a = Math.max(lit, V.a * hop) * (1 - up);
    hot.visible = a > galaLook.few;
    if (!hot.visible) return;
    hot.position.copyFrom(s.position);
    hot.scale.copyFrom(s.scale);
    hot.rotation = s.rotation;
    hot.alpha = a;
  }
}

// Several videos won at once: the ball throws them out one after another, each turns over on its way to its place in the rows; with the last one the ball bursts, all of them slam and stand while their name is struck
// over them and the crown falls on it. A leap runs through them again and again. Then they fly into the counter one after another.
import { Container, type Sprite } from "pixi.js";
import { reelsLook } from "../../../design/parts/reels";
import { galaLook } from "../../../design/parts/reelsGala";
import { winLook } from "../../../design/parts/reelsWin";
import { bell, clamp01, hump, lerp, mixTint, outBack, outCubic, smooth, TAU } from "../../../fx/curves";
import { fly } from "../../../fx/particles";
import { haptic } from "../../../core/telegram";
import { blink } from "../parts";
import { accent } from "../sound";
import type { HallHost } from "./hall";

const C = galaLook.cards, Y = C.home, V = C.wave, A = reelsLook.arch.counter, MID = reelsLook.stage.w / 2, NEVER = Infinity;

interface Card { s: Sprite; light: Sprite; tail: Sprite; /** its place */ x: number; y: number; lean: number; in: boolean; home: boolean; lx: number; ly: number }

export class Cards {
  readonly body = new Container({ label: "galaCards" });
  readonly shine = new Container({ label: "galaCardsShine" });
  private readonly all: Card[];
  private n = 0;
  private k = 1;
  /** out of here they come */
  private x: number = MID;
  private y = 0;
  /** s since: the first one was thrown; all of them slammed; they go home */
  private t = NEVER;
  private slamT = NEVER;
  private out = NEVER;
  /** `threw`: one leaves the ball; `landed`: one is in its place, how many are; `last`: all of them; `home`: one is in the counter; `over`: the last one */
  constructor(private readonly h: HallHost, private readonly on: { threw: () => void; landed: (n: number) => void; last: () => void; home: (n: number) => void; over: () => void }) {
    this.all = Array.from({ length: C.most }, () => {
      const s = blink("rl_fm_video"), light = blink("rl_glow"), tail = blink("rl_fm_streak");
      light.blendMode = tail.blendMode = "add";
      light.tint = tail.tint = galaLook.hues.videos.hoop;
      tail.anchor.x = 1; // not-look: its head is its end
      return { s, light, tail, x: 0, y: 0, lean: 0, in: false, home: false, lx: 0, ly: 0 };
    });
    this.body.addChild(...this.all.map((c) => c.s));
    this.shine.addChild(...this.all.map((c) => c.tail), ...this.all.map((c) => c.light));
    this.body.eventMode = this.shine.eventMode = "none";
    this.stop();
  }
  get up(): boolean {
    return this.t < NEVER;
  }
  /** all of them stand */
  get stands(): boolean {
    return this.slamT < NEVER && this.out === NEVER;
  }
  private lag(of: readonly [number, number]): number {
    return of[this.n > 5 ? 1 : 0]; // not-look: more than five of them are quicker
  }
  /** `n` videos out of (x, y); the middle of their rows is at `mid`, all of it `fit` big */
  begin(n: number, x: number, y: number, mid: number, fit: number): void {
    const rows = Object.keys(C.rows).map(Number), R = C.rows[rows.find((r) => r >= n) ?? rows[rows.length - 1]];
    this.n = Math.min(n, C.most);
    this.k = R.k * fit;
    this.x = x;
    this.y = y;
    let i = 0;
    R.of.forEach((many, row) => {
      for (let c = 0; c < many && i < this.n; c++, i++) {
        const o = this.all[i], d = c - (many - 1) / 2;
        o.x = MID + d * R.dx * fit;
        o.y = mid + (row - (R.of.length - 1) / 2) * R.dy * fit;
        o.lean = d * C.lean;
        o.in = o.home = false;
      }
    });
    this.t = 0;
    this.slamT = this.out = NEVER;
    this.body.visible = this.shine.visible = true;
    this.thrown = this.landed = this.gone = 0;
    this.step(0);
  }
  private thrown = 0;
  private landed = 0;
  private gone = 0;
  /** into the counter */
  leave(): void {
    if (this.out < NEVER) return;
    this.out = 0;
    accent("throw");
  }
  stop(): void {
    this.t = this.slamT = this.out = NEVER;
    this.body.visible = this.shine.visible = false;
    for (const c of this.all) c.s.visible = c.light.visible = c.tail.visible = false;
  }
  step(dt: number): void {
    if (this.t === NEVER) return;
    this.t += dt;
    this.slamT += dt;
    this.out += dt;
    const lag = this.lag(C.lag);
    while (this.thrown < this.n && this.t >= this.thrown * lag) {
      this.thrown++;
      accent("throw");
      haptic("tick");
      this.on.threw();
    }
    for (let i = 0; i < this.n; i++) {
      const c = this.all[i];
      if (this.out < NEVER) this.goes(c, i, dt);
      else this.lay(c, i, this.t - i * lag);
    }
    if (this.landed === this.n && this.slamT === NEVER) {
      this.slamT = -C.slam.at;
      this.landed++;
    } else if (this.slamT >= 0 && this.slamT < NEVER && this.landed === this.n + 1) {
      this.landed++;
      this.on.last();
    }
  }
  /** out of the ball in a bow, turning over, to its place; then it floats there */
  private lay(c: Card, i: number, t: number): void {
    const { s, light } = c, u = clamp01(t / C.s), go = outCubic(u), rest = t - C.s;
    s.visible = t > 0;
    if (!s.visible) return void (light.visible = false);
    const side = c.x < this.x ? -1 : 1, spun = Math.cos(TAU * C.turns * (1 - go)), hit = rest < 0 ? 0 : C.land.k * bell(rest / C.land.s), slam = this.slamT < NEVER ? C.slam.k * hump(this.slamT / C.slam.s) : 0, beat = this.slamT < V.first || this.slamT === NEVER ? -1 : (this.slamT - V.first) % V.every, hop = beat < 0 ? 0 : bell((beat - i * V.lag) / V.s);
    const sway = clamp01(rest * 2), k = this.k * lerp(C.from, 1, outBack(u, C.over)) * (1 + slam + V.k * hop);
    s.position.set(lerp(this.x, c.x, go) + side * C.arc * bell(u) * 0.4, lerp(this.y, c.y, go) - C.arc * bell(u) + sway * C.float * Math.sin(t * C.hz + i) - V.y * hop); // not-look: half as wide as it is high
    s.scale.set(k * Math.max(C.thin, Math.abs(spun)) * (1 + hit), k * (1 - hit));
    s.rotation = c.lean + sway * C.rock * Math.sin(t * C.hz * 0.8 + i * 2) + side * (1 - go); // not-look: it rocks slower than it floats
    s.tint = mixTint(C.dark, 0xffffff, Math.abs(spun)); // not-look: no tint in full light
    if (!c.in && rest >= 0) this.strike(c);
    const a = rest < 0 ? C.shine.a * bell(u) : Math.max(C.shine.a * (1 - clamp01(rest / C.shine.s)) ** 2, slam * 2); // not-look: the slam is seen in their light
    light.visible = a > galaLook.few;
    light.position.copyFrom(s.position);
    light.scale.set(C.shine.k * this.k * 4); // not-look: wider than the card
    light.alpha = Math.min(1, a);
  }
  private strike(c: Card): void {
    c.in = true;
    this.landed++;
    accent("lock");
    haptic("press");
    fly(this.h.sparks, winLook.streak, c.x, c.y, C.land.streaks);
    this.h.quake(C.land.quake);
    this.on.landed(this.landed);
  }
  /** it draws back, then flies up into the counter with its light behind it */
  private goes(c: Card, i: number, dt: number): void {
    const { s, light, tail } = c, t = this.out - i * this.lag(Y.lag), u = clamp01(t / Y.s), back = Y.back * bell(clamp01(u / Y.crouch)), v = clamp01((u - Y.crouch) / (1 - Y.crouch)) ** Y.pow, side = c.x < MID ? -1 : 1;
    light.visible = false;
    if (c.home) return;
    const px = s.x, py = s.y;
    s.position.set(lerp(c.x, A.x, v) + side * Y.arc * bell(v), lerp(c.y, A.y, v) + back);
    s.scale.set(this.k * lerp(1, Y.end, v));
    s.rotation = c.lean * (1 - v) - side * smooth(0, 1, v) * bell(v);
    s.tint = 0xffffff; // not-look: no tint
    tail.visible = v > 0 && dt > 0;
    if (tail.visible) {
      tail.position.copyFrom(s.position);
      tail.rotation = Math.atan2(s.y - py, s.x - px);
      tail.scale.set(Y.tail.long * v, Y.tail.wide * (1 - v / 2));
      tail.alpha = Y.tail.a * smooth(0, 0.5, v); // not-look: it comes softly
    }
    if (u < 1) return;
    c.home = true;
    s.visible = tail.visible = false;
    this.on.home(++this.gone);
    if (this.gone === this.n) {
      this.stop();
      this.on.over();
    }
  }
}

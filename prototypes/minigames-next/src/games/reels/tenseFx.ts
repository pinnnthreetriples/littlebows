// Three alike stand and the fourth reel still runs: the rest sinks into violet night, a gold frame with rubies slams on round the reel and burns,
// light runs up its sides, sparks rise, the lamps race, the eye is thrown nearer on a spring. Then the blow: the frame bursts outwards, or its fire sinks softly.
import { Container, type Sprite, Texture } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { spinLook } from "../../design/parts/reelsSpin";
import { bell, clamp01, lerp, outBack, outCubic, smooth, TAU } from "../../fx/curves";
import { type Emitter, fly } from "../../fx/particles";
import { Fire } from "./fire";
import { bake, middle, round, spr, whiteLight } from "./parts";
import type { Reel } from "./reel";

const T = spinLook.tense, F = T.frame, N = spinLook.colors, X = T.win, C = T.camera, E = T.fire;
const LAST = reelsLook.cols.length - 1, OFF = -1;

export interface TenseHost {
  reel: Reel;
  sparks: Emitter;
  coins: Emitter;
  bulbs: readonly Sprite[];
  camera: (k: number, x: number, y: number) => void;
  jolt: (y: number) => void;
}

/** a soft ring of light: nothing in its middle, white-hot on its line, gold round it */
const hoop = (): Texture => bake("rl:tenseHoop", 2 * X.hoop.r, 2 * X.hoop.r, (c) => {
  const r = X.hoop.r, g = c.createRadialGradient(r, r, 0, r, r, r);
  for (const [o, color] of X.hoop.stops) g.addColorStop(o, color);
  round(c, r, r, r, g);
});
export class TenseFx {
  /** the dark on the other papers and the rays of the blow (under the symbols); the frame (over them); what is added to the picture */
  readonly veil = new Container({ label: "tenseVeil" });
  private readonly dark = middle(Texture.WHITE);
  readonly frame = new Container({ label: "tenseFrame" });
  readonly glare = new Container({ label: "tenseGlare" });
  private readonly sides: Sprite[] = [];
  private readonly up = spr("rl_tn_top");
  private readonly low = spr("rl_tn_low");
  private readonly fire = new Fire();
  private readonly flash = middle(whiteLight());
  private readonly burst = spr("rl_vd_burst");
  private readonly rings = [middle(hoop()), middle(hoop())];
  private readonly mid = { x: (F.x[0] + F.x[1]) / 2, y: 0 };
  private tall = 1;
  /** s since it began; how long it will last; since it ended */
  private t: number = OFF;
  private span = 1;
  /** how much quicker its end goes by (the quick mode) */
  private pace = 1;
  private end: number = OFF;
  private won = false;
  /** how grand the blow is: 0 a small win, 1 a big one */
  private grand = 0;
  /** s until the frame slams on: first the three are seen */
  private late = 0;
  /** what is coming is in sight (0..1); the breath before the drop (0..1) */
  private near = 0;
  private hushed = 0;
  private ticked = 0;
  private tickT = 0;
  private spark = 0;
  private race = 0;
  /** how near the eye is, how quickly it goes (a s) */
  private lens = 0;
  private drift = 0;
  /** how narrow the frame is for it */
  private slim = 1;
  private phase = 0;
  private readonly at = { x: 0, y: 0 };
  /** how much what stands on the line swells now, 0..1 */
  beat = 0;

  constructor(private readonly h: TenseHost) {
    this.dark.anchor.set(0);
    this.dark.tint = N.night;
    this.dark.alpha = 0;
    this.burst.blendMode = "add";
    this.veil.addChild(this.dark, this.burst);
    for (let n = 0; n < 2 * F.rows; n++) this.sides.push(spr("rl_tn_side")); // not-look: the left side, the right one
    this.up.anchor.set(0.5, F.up / this.up.texture.height);
    this.low.anchor.set(0.5, F.low / this.low.texture.height);
    this.frame.addChild(...this.sides, this.up, this.low);
    this.glare.addChild(this.fire, this.flash, ...this.rings);
    for (const s of this.glare.children) s.blendMode = "add";
    this.flash.tint = N.gold;
    for (const c of [this.veil, this.frame, this.glare]) {
      c.eventMode = "none";
      c.visible = false;
    }
    this.hush();
  }
  /** nothing of the blow is seen */
  private hush(): void {
    this.flash.visible = this.burst.visible = this.rings[0].visible = this.rings[1].visible = false;
  }
  /** `deep`: where the field ends */
  place(top: number, foot: number, deep: number): void {
    const y0 = top + F.top, y1 = foot + F.foot, h = (this.tall = y1 - y0), w = F.x[1] - F.x[0], k = w / F.wide;
    this.mid.y = (y0 + y1) / 2;
    this.dark.y = top - reelsLook.paper.above;
    this.dark.setSize(reelsLook.edges[LAST], deep - this.dark.y);
    this.frame.position.set(this.mid.x, this.mid.y);
    this.glare.position.copyFrom(this.frame);
    // so many whole pieces as fill the height, each stretched a little
    const from = -h / 2 + (F.upTo - F.up) * k, len = h / 2 - F.lowTo * k - from, rows = Math.max(1, Math.min(F.rows, Math.round(len / (F.piece * k)))), step = len / rows;
    this.sides.forEach((s, i) => {
      const right = i >= F.rows, n = i % F.rows;
      s.visible = n < rows;
      s.position.set(right ? w / 2 : -w / 2, from + (n + 0.5) * step);
      s.scale.set(right ? -k : k, step / F.piece);
    });
    this.up.position.set(0, -h / 2);
    this.low.position.set(0, h / 2);
    this.up.scale.set(k);
    this.low.scale.set(k);
    const bar = F.bar * k;
    this.fire.fit(w + bar, h + bar, -2 * from, step / F.leaves, bar);
    this.cam();
  }
  get on(): boolean {
    return this.t !== OFF && this.end === OFF;
  }

  // ---- what happens ----
  /** the wait begins; it will last about `span` s; `quick`: its end does not hold up what comes after */
  begin(span: number, quick: boolean): void {
    this.pace = quick ? T.hurry : 1;
    this.t = this.ticked = this.spark = this.phase = this.near = this.hushed = this.beat = 0;
    this.end = OFF;
    this.late = quick ? T.after.quick : T.after.s;
    this.span = span - this.late;
    this.tickT = E.tickS;
    this.hush();
  }
  /** the frame slams on */
  private slam(): void {
    this.veil.visible = this.frame.visible = this.glare.visible = this.fire.visible = true;
    this.fire.flow.fill(0);
    this.h.jolt(X.jolt / 2);
    fly(this.h.sparks, spinLook.blow.streaks, F.x[0], this.mid.y + this.tall / 3, X.streaks / 2); // not-look: from its foot
  }
  /** The last reel has struck: `won` with all four alike (at the row's height `y`), or it is only the three; `grand`: how much was won, 0..1. */
  finish(won: boolean, y: number, grand = 0): void {
    this.end = this.late = 0;
    this.won = won;
    this.grand = grand;
    if (!won) return;
    const x = reelsLook.cols[LAST];
    this.at.x = x - this.mid.x;
    this.at.y = y - this.mid.y;
    for (const s of [this.flash, this.burst, ...this.rings]) {
      s.position.copyFrom(this.at);
      s.visible = true;
      s.alpha = 0;
    }
    this.burst.position.set(x, y);
    this.h.jolt(X.jolt);
    // from over the symbol and from under it: nothing crosses it
    fly(this.h.sparks, X.streak, x, y - X.over, X.streaks / 2);
    fly(this.h.sparks, X.streak, x, y + X.over, X.streaks / 2);
    fly(this.h.coins, X.coin, x, y - X.over, lerp(X.coins[0], X.coins[1], grand));
  }

  // ---- every frame ----
  step(dt: number): void {
    if (this.t === OFF) return;
    if (this.late > 0) {
      if ((this.late -= dt) > 0) return;
      this.slam();
    }
    this.t += dt;
    if (this.h.reel.left < T.near.at) this.near = Math.min(1, this.near + dt / T.near.s);
    this.hushed = clamp01(this.hushed + (this.h.reel.hung ? dt : -dt) / T.near.hushS);
    const e = this.end === OFF ? OFF : (this.end += dt * this.pace), u = clamp01(this.t / this.span);
    this.tick(dt, u, e);
    this.burn(dt, u, e);
    this.shape(e);
    this.look(dt, u, e);
    if (e !== OFF) this.blow(e);
    if (e < T.tail) return;
    this.t = OFF;
    this.veil.visible = this.frame.visible = this.glare.visible = false;
    if (!this.lens) return;
    this.lens = this.drift = 0;
    this.cam();
  }
  /** every symbol that goes by the middle is felt; the beat of what stands on the line grows quicker */
  private tick(dt: number, u: number, e: number): void {
    const n = this.h.reel.gone;
    this.tickT += dt;
    if (n !== this.ticked && e === OFF) {
      this.ticked = n;
      this.tickT = 0;
    }
    this.phase += dt * lerp(T.beat.from, T.beat.to, Math.max(u * u, this.near));
    this.beat = e === OFF ? (0.5 - 0.5 * Math.cos(this.phase * TAU)) * lerp(T.beat.low, 1, Math.max(u, this.near)) * (1 - this.hushed) * clamp01(this.t * 4) : this.beat * Math.max(0, 1 - 10 * dt); // not-look: it comes in a quarter of a second, goes sooner
    if (e !== OFF && this.beat < 0.02) this.beat = 0; // not-look: nobody sees it
  }
  private burn(dt: number, u: number, e: number): void {
    const f = this.fire.flow, tick = E.tick * Math.max(0, 1 - this.tickT / E.tickS), more = 1 + E.faster * u * u;
    let k = smooth(0, E.inS, this.t) * (E.low + E.flare * (1 - clamp01(this.t / E.flareS)) ** 2 + E.more * u * u + E.near * this.near + E.beat * this.beat * (1 + u) + tick) * lerp(1, T.near.low, this.hushed);
    if (e !== OFF) k = this.won ? (1 + E.winK * bell(Math.min(1, e / E.winS + 0.25))) * (1 - smooth(0, E.winS, e)) : k * (1 - smooth(0, E.missS, e)); // not-look: it is already bursting out
    f[0] += dt * E.climb * E.reach * 10 * more; // not-look: ten of its lengths
    f[1] += dt * E.run * more;
    f[2] += dt * E.bolt * more;
    f[3] = k;
    this.fire.bar[3] += dt * lerp(T.lamps.hz, T.lamps.faster + T.lamps.hz, u); // not-look: the wave's place in the shader
    this.fire.visible = k > 0;
    if (e !== OFF) return;
    // sparks rise from its foot and its sides
    this.spark += dt * (1 + T.sparks.more * u);
    const S = T.sparks;
    if (this.spark < S.every || this.hushed) return;
    this.spark = 0;
    this.rise(Math.random() < S.wide * u ? Math.random() * F.x[0] : Math.random() < 0.5 ? F.x[0] : F.x[1], this.mid.y + this.tall * (0.5 - Math.random() * 0.9), S.v + (S.vMax - S.v) * Math.random()); // not-look: all the way up
  }
  private rise(x: number, y: number, v: number): void {
    const S = T.sparks;
    this.h.sparks.add({ art: "rl_glow", x, y, vx: S.sway * (Math.random() - 0.5) * 2, vy: -v, g: -v / 2, drag: S.drag, vr: 0, sway: S.sway, size: reelsLook.spark.unit * lerp(S.size, S.sizeMax, Math.random()), life: S.life, fade: 2 });
  }
  /** the dark and the frame */
  private shape(e: number): void {
    const v = this.dark, a = clamp01(this.t / F.inS), k = lerp(F.from, 1, outBack(a, 2)); // not-look: it bites a little too far and lets go
    v.alpha = (T.veil.a + T.veil.more * clamp01(this.t / this.span) ** 2) * smooth(0, T.veil.inS, this.t) * (e === OFF ? 1 : 1 - smooth(0, T.veil.outS, e));
    v.visible = v.alpha > 0;
    if (e === OFF) {
      const beat = 1 + F.beat * this.beat * clamp01(this.t / this.span);
      this.frame.scale.set(k * beat * this.slim, lerp(k, 1, 0.75)); // not-look: it is tall: it closes from the sides
      this.fire.scale.x = beat * this.slim;
      this.frame.alpha = a;
    } else {
      const o = clamp01(e / F.outS);
      this.frame.scale.set(lerp(1, this.won ? F.out : 1, outCubic(o)) * this.slim, lerp(1, this.won ? F.outY : 1, outCubic(o)));
      this.frame.alpha = 1 - smooth(0, 1, o);
      this.frame.visible = this.frame.alpha > 0;
    }
  }
  /** the eye; the lamps that race */
  private look(dt: number, u: number, e: number): void {
    this.eye(dt, u, e);
    const L = T.lamps, b = this.h.bulbs, k = L.a * (e === OFF ? smooth(0, F.inS, this.t) * lerp(1, T.near.low, this.hushed) : 1 - smooth(0, F.outS, e));
    this.race += dt * (L.hz + L.faster * u);
    if (k <= 0) return;
    for (let i = 0; i < b.length; i++) b[i].alpha = Math.max(b[i].alpha, k * Math.max(0, Math.sin(this.race - (i * TAU) / L.waves / 2)) ** 2);
  }
  /** Where the eye is drawn to, and the spring that takes it there: worked out, not summed up, so a long frame only lands further along the same way. */
  private eye(dt: number, u: number, e: number): void {
    let to = 0, S: { w: number; damp: number } = C.back, s = dt;
    if (e === OFF) {
      S = C.push;
      if (this.t > C.lag) to = C.k + C.more * u * u + lerp(C.tick[0], C.tick[1], u) * Math.max(0, 1 - this.tickT / C.tickS);
    } else {
      s *= this.pace;
      to = this.won && e < C.winS ? C.win : C.rest * (1 - smooth(0, C.restS, e - (this.won ? C.winS : 0)));
      // it is home: from here on the eye is not ours
      if (to === 0 && this.lens < 1e-4) { // not-look: a tenth of a unit
        if (!this.lens) return;
        this.lens = this.drift = 0;
        return this.cam();
      }
    }
    const k = S.w * S.damp, w = S.w * Math.sqrt(1 - S.damp * S.damp), off = this.lens - to, b = (this.drift + k * off) / w;
    const fade = Math.exp(-k * s), c = Math.cos(w * s), n = Math.sin(w * s);
    this.lens = Math.max(0, to + fade * (off * c + b * n));
    this.drift = fade * (this.drift * c - (k * b + w * off) * n);
    this.cam();
  }
  private cam(): void {
    // the frame's right side stays where it is, not off the screen, its left one on the seam: it would come over what stands on the third reel. So it grows a hair narrower
    const off = ((F.x[1] - C.x) * this.lens) / (1 + this.lens);
    this.slim = 1 - off / (F.x[1] - F.x[0]);
    this.frame.x = this.mid.x - off / 2;
    this.fire.x = -off / 2;
    this.h.camera(this.lens, C.x, this.mid.y + (C.y - 0.5) * this.tall); // not-look: from its middle
  }
  private blow(e: number): void {
    if (!this.won) return;
    const b = clamp01(e / X.burstS), f = clamp01(e / X.flashS);
    this.burst.scale.set(lerp(X.burst[0], X.burst[1], outCubic(b)));
    this.burst.rotation = X.turn * outCubic(b);
    this.burst.alpha = lerp(X.burstA[0], X.burstA[1], this.grand) * (1 - b) ** 1.6; // not-look: it lets the symbol be seen soon
    this.flash.scale.set(X.flashK);
    this.flash.alpha = X.flash * clamp01(e / X.flashIn) * (1 - f) ** 2;
    this.burst.visible = b < 1;
    this.flash.visible = f < 1;
    for (let i = 0; i < this.rings.length; i++) {
      const r = clamp01((e - i * X.lag) / X.ringS), s = this.rings[i];
      s.scale.set(lerp(X.ring[0], X.ring[1], outCubic(r)));
      s.alpha = r > 0 ? (1 - r) ** 2 * (i ? this.grand : 1) : 0;
      s.visible = s.alpha > 0;
    }
    if (b >= 1 && f >= 1) this.hush();
  }
}

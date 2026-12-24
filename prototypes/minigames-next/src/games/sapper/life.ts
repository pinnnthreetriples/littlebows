// The field lives while nobody opens a hat (owner 2026-12-24: after «ИГРАТЬ» nothing moved until a hat was tapped). What both ways of
// living share is here: how one hat is moved (`Actor`: its hops and flights, a squash and flags on springs, its landing with the ring of
// light and dust), the running lamps, how the life comes up, goes still under a finger and goes on. What the hats do and when is
// lifeLights.ts (the spotlights look for a hat) and lifeShuffle.ts (the hats change places). Its numbers: design/parts/sapperLife.ts.
// Everything is a function of time or a spring, put on layers of its own (hat.ts `ride`), so it never meets the motions of the game;
// a frame makes nothing. What the hats hide is the server's: no motion here knows or hints at it.
import { Container } from "pixi.js";
import { Emitter, fly } from "../../fx/particles";
import { approach, clamp01, lerp, outQuad, TAU } from "../../fx/curves";
import { sapperLife } from "../../design/parts/sapperLife";
import { dust, type Field } from "./field";
import type { Hat } from "./hat";
import type { Frame } from "./lamps";

const L = sapperLife, B = L.body, D = L.land;

/** A damped spring taken over a frame of any length exactly: a slow frame lands further along the same swing. */
export class Swing {
  private xx = 1;
  private xv = 0;
  private vx = 0;
  private vv = 1;
  constructor(private speed: number, private damp: number) {}
  tune(dt: number): void {
    const a = this.damp * this.speed, w = this.speed * Math.sqrt(1 - this.damp * this.damp), e = Math.exp(-a * dt), c = Math.cos(w * dt), s = Math.sin(w * dt) / w;
    this.xx = e * (c + a * s);
    this.xv = e * s;
    this.vx = -e * this.speed * this.speed * s;
    this.vv = e * (c - a * s);
  }
  /** where it is a frame later, `x` from its rest at the speed `v`; and its speed then */
  place(x: number, v: number): number {
    return this.xx * x + this.xv * v;
  }
  pace(x: number, v: number): number {
    return this.vx * x + this.vv * v;
  }
}
const squashS = new Swing(...L.springs.squash), flagS = new Swing(...L.springs.flags), podiumS = new Swing(...L.springs.podium);

/** One thing a hat does, `t` seconds after it began: adds to the hat's pose, true when it is over. */
export interface Act { run(a: Actor, t: number): boolean }

/** One hat as the life moves it. A frame first asks for a pose (x, y, up, near, deg, squash, lit), then puts it on the hat. */
export class Actor {
  /** from its podium along the floor, its height over the floor, how near it is, its lean, how flat, how lit */
  x = 0;
  y = 0;
  up = 0;
  near = 1;
  deg = 0;
  squash = 0;
  lit = 1;
  /** how much of the dance is on it, and is to be */
  level = 0;
  want = 0;
  /** 1 while it does nothing else than dance, 0 in the middle of an act */
  idle = 1;
  act: Act | null = null;
  /** seconds since the act began (under 0: it waits), and what the act was told: to which side, how high, how long, where to */
  at = 0;
  dir = 1;
  high = 0;
  time = 0;
  dx = 0;
  dy = 0;
  /** in front of the others or behind them on its way; it has come */
  front = 1;
  there = false;
  private sq = 0;
  private sqV = 0;
  private tail = 0;
  private tailV = 0;
  private pod = 0;
  private podV = 0;
  private ring = -1;
  private px = 0;
  private py = 0;
  private still = true;
  /** how lit it was put last */
  private shone = 1;

  constructor(readonly hat: Hat, private landed: (a: Actor, power: number) => void) {}
  get closed(): boolean {
    return this.hat.state === "closed";
  }
  /** nothing of the life is on it */
  get asleep(): boolean {
    return this.still;
  }
  /** `act` begins in `delay` seconds */
  begin(act: Act, delay = 0, dir = 1, high = 0): void {
    this.act = act;
    this.at = -delay;
    this.dir = dir;
    this.high = high;
    this.there = false;
    this.still = false;
  }
  /** It came down on its podium: it gives, the podium gives, a ring of light, dust. */
  land(power = 1): void {
    this.sqV += D.squash * power;
    this.podV += D.podium * power;
    this.ring = 0;
    this.landed(this, power);
  }
  /** the squash is pushed (a hat that jolts) */
  push(v: number): void {
    this.sqV += v;
    this.still = false;
  }

  /** the pose is asked for anew */
  blank(dt: number): void {
    this.level = approach(this.level, this.want, this.want > this.level ? L.level.up : L.level.down, dt);
    if (!this.want && this.level < L.level.off) this.level = 0;
    this.idle = approach(this.idle, this.act ? 0 : 1, this.act ? L.level.down : L.level.up, dt);
    this.x = this.y = this.up = this.deg = this.squash = 0;
    this.near = this.lit = 1;
  }
  /** what it is doing goes on by `dt` */
  go(dt: number): void {
    if (!this.act) return;
    this.at += dt;
    if (this.at >= 0 && this.act.run(this, this.at)) this.act = null;
  }
  /** The pose goes on the hat; its springs follow it. */
  put(dt: number, t: number): void {
    const h = this.hat;
    if (this.level > 0 || this.act || this.lit !== this.shone) this.still = false;
    if (this.still) return;
    this.shone = this.lit;
    const d = this.sq - this.squash, v = this.sqV;
    this.sq = this.squash + squashS.place(d, v);
    this.sqV = squashS.pace(d, v);
    const y = this.y - this.up, vx = (this.x - this.px) / dt, vy = (y - this.py) / dt;
    this.px = this.x;
    this.py = y;
    const hang = Math.max(-B.most, Math.min(B.most, vx * B.drag)), w = this.tail - hang, wv = this.tailV;
    this.tail = hang + flagS.place(w, wv);
    this.tailV = flagS.pace(w, wv);
    const p = this.pod, pv = this.podV;
    this.pod = podiumS.place(p, pv);
    this.podV = podiumS.pace(p, pv);
    if (!this.want && !this.level && !this.act) this.rest();
    h.carry(this.x, this.y, this.up, this.near, this.deg, this.sq, this.lit);
    h.podium.sy = 1 - this.pod;
    this.flags(t, Math.min(B.most, Math.max(0, vy * B.skirt)));
    this.light(dt);
  }
  /** back on its podium, still: the game has it now */
  private rest(): void {
    this.sq = this.sqV = this.tail = this.tailV = this.pod = this.podV = this.px = this.py = 0;
    this.still = this.ring < 0;
  }
  /** the flags hang behind the hat's way, open like a skirt as it falls, and the wind moves them */
  private flags(t: number, skirt: number): void {
    const f = this.hat.flags, W = L.wind, i = this.hat.i;
    if (this.still) {
      for (let k = 0; k < f.length; k++) f[k].deg = 0;
      return;
    }
    const gust = W.low + (1 - W.low) * (0.5 + 0.5 * Math.sin(TAU * (t / W.gust - this.hat.col * W.lag - this.hat.row * W.lag))), blow = W.deg * gust * this.level;
    for (let k = 0; k < f.length; k++) {
      const side = k < f.length / 2 ? 1 : -1;
      f[k].deg = this.tail * (1 + B.uneven * ((k % 3) - 1)) + side * skirt + blow * Math.sin(TAU * (t / W.period - k * W.lag - i / 4));
    }
  }
  private light(dt: number): void {
    if (this.ring < 0) return;
    const R = D.ring, u = clamp01((this.ring += dt) / R.time), s = this.hat.ringS;
    s.alpha = R.alpha * (1 - outQuad(u));
    s.k = lerp(R.from, R.to, outQuad(u));
    if (u === 1) this.ring = -1;
  }

  /** It stands on another's podium: that podium's actor takes over its springs (all the hats look the same). */
  give(to: number[], at: number): void {
    to[at] = this.sq;
    to[at + 1] = this.sqV;
    to[at + 2] = this.tail;
    to[at + 3] = this.tailV;
  }
  take(from: readonly number[], at: number): void {
    this.sq = from[at];
    this.sqV = from[at + 1];
    this.tail = from[at + 2];
    this.tailV = from[at + 3];
    this.px = this.py = 0;
    this.act = null;
    this.there = false;
  }
}
/** how many numbers `give` leaves */
export const GIVEN = 4;

/** A hop on the spot. */
export const hop: Act = {
  run(a, t) {
    const H = L.hop;
    if (t < H.crouch) {
      a.squash += H.squat * outQuad(t / H.crouch);
      return false;
    }
    const u = (t - H.crouch) / (H.time * Math.sqrt(a.high / H.high));
    if (u >= 1) {
      a.land(Math.sqrt(a.high / H.high));
      return true;
    }
    a.up += a.high * 4 * u * (1 - u);
    a.squash -= H.stretch * (1 - 2 * u) * (1 - 2 * u);
    a.deg += a.dir * H.lean * Math.sin(Math.PI * u);
    return false;
  },
};

/** What the life needs of the field. */
export interface LifeStage { hats: readonly Hat[]; frame: Frame; field: Container; of: Field }

export abstract class Life {
  /** its lights behind the hats and over them */
  readonly back = new Container({ label: "lifeBack" });
  readonly front = new Container({ label: "lifeFront" });
  protected sparks = new Emitter(true);
  protected mist = new Emitter();
  protected actors: Actor[];
  protected t = 0;
  /** the field is free: the hats play; `begun`: the opening of this game has been shown */
  protected on = false;
  private begun = false;
  private lamps = 0;
  /** all the lamps flash (1) and go back to their run */
  protected flash = 0;
  private own: Field;

  constructor(protected stage: LifeStage) {
    this.own = { ...stage.of, lights: this.sparks, mist: this.mist };
    this.actors = stage.hats.map((h) => new Actor(h, (a, power) => this.landed(a, power)));
    this.back.addChild(this.mist);
    this.front.addChild(this.sparks);
    this.back.eventMode = this.front.eventMode = "none";
  }
  /** something of it is on the screen: the picture may not stand */
  get living(): boolean {
    if (this.on || this.lamps > 0 || this.sparks.count || this.mist.count || this.shining) return true;
    for (let i = 0; i < this.actors.length; i++) if (!this.actors[i].asleep) return true;
    return false;
  }
  /** a hat jumps or flies, a light runs: drawn at the full pace */
  get acting(): boolean {
    for (let i = 0; i < this.actors.length; i++) if (this.actors[i].act) return true;
    return this.busy;
  }

  /** The field is free: the first time of a game with an opening, else it goes on. */
  go(): void {
    if (this.on) return;
    this.on = true;
    for (const a of this.actors) a.want = a.closed ? 1 : 0;
    if (this.begun) this.again();
    else {
      this.begun = true;
      this.open();
    }
  }
  /** A finger has picked `h` (or a window opens: none): what is in the air lands at once, everything goes still. The picked one has the
   *  light until the life goes on or is hushed again. */
  hush(h: Hat | null = null): void {
    this.on = false;
    for (const a of this.actors) a.want = 0;
    this.stop(h && this.actors[h.i]);
  }
  /** a new game: its opening is to come */
  reset(): void {
    this.begun = false;
  }

  step(dt: number): void {
    if (dt <= 0 || !this.living) return;
    this.t += dt;
    squashS.tune(dt);
    flagS.tune(dt);
    podiumS.tune(dt);
    for (let i = 0; i < this.actors.length; i++) this.actors[i].blank(dt);
    this.direct(dt);
    const fast = this.on ? dt : dt * L.level.hurry;
    for (let i = 0; i < this.actors.length; i++) this.actors[i].go(fast);
    this.after();
    for (let i = 0; i < this.actors.length; i++) this.actors[i].put(dt, this.t);
    const lamps = approach(this.lamps, this.on ? 1 : 0, this.on ? L.level.up : L.level.down, dt);
    this.lamps = !this.on && lamps < L.level.off ? 0 : lamps;
    this.flash = approach(this.flash, 0, L.level.up, dt);
    this.stage.frame.chase(this.t, this.lamps, this.flash);
    this.sparks.step(dt * 1000);
    this.mist.step(dt * 1000);
  }

  /** the opening after «ИГРАТЬ»; the life goes on after a hat has opened; it is cut short */
  protected abstract open(): void;
  protected abstract again(): void;
  protected abstract stop(picked: Actor | null): void;
  /** who does what now: poses, lights */
  protected abstract direct(dt: number): void;
  /** after the acts of the frame */
  protected after(): void {}
  protected get busy(): boolean {
    return false;
  }
  /** lights of its own are on, or still going out */
  protected get shining(): boolean {
    return false;
  }

  /** a landed hat: dust to both sides, a few sparks */
  protected landed(a: Actor, power: number): void {
    const x = a.hat.x + a.x, y = a.hat.y + a.y;
    dust(this.own, x, y, D.dust * power, D.dustK * power);
    if (power >= 1) fly(this.sparks, L.fx.land, x, y, D.dust);
  }
  /** a wave of hops over the closed hats, from the hat `from` on */
  protected wave(from: Hat, step: number, high: number): void {
    for (const a of this.actors) if (a.closed && !a.act) a.begin(hop, step * Math.hypot(a.hat.col - from.col, a.hat.row - from.row) * 2, a.hat.col < 1 ? -1 : 1, high);
  }
  dispose(): void {
    this.on = false;
    for (const c of [this.back, this.front]) if (!c.destroyed) c.destroy({ children: true, context: true });
  }
}

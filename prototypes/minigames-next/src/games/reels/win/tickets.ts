// Won attempts. Out of each winning watch a ticket leaps as its lid flies open; they hang, gather into a wheel that turns like the hands of a clock, faster and faster, and clap together in its middle into
// what is the player's: one great ticket, or a fan. The sum (tally.ts) rams them aside; then one after another they are thrown up and fall into the console's capsule.
// All of it is made ahead; every move is a function of the time since something happened.
import { Container, type Sprite } from "pixi.js";
import { reelsLook } from "../../../design/parts/reels";
import { ticketsLook } from "../../../design/parts/reelsTickets";
import { bell, clamp01, inCubic, lerp, mod, mixTint, outBack, outCubic, smooth, TAU } from "../../../fx/curves";
import type { Emitter } from "../../../fx/particles";
import { burst, middle, spr } from "../parts";
import { light } from "./lights";
import { untilWall } from "../walled";
import type { Tally } from "./tally";

const T = ticketsLook, L = T.leap, H = T.hang, W = T.wheel, C = T.clap, F = T.fan, M = T.ram, G = T.home, WHITE = 0xffffff; // not-look: no tint
/** what has not happened */
const NEVER = Infinity;
/** a value for one ticket and one for more of them */
type Pair = readonly [number, number];

/** one ticket: its picture, its dark side, the light behind it */
class Ticket {
  readonly side = spr("rl_bw_ticket");
  readonly face = spr("rl_bw_ticket");
  readonly tail = spr("rl_fm_streak");
  /** s since it leapt (below 0: it waits); where from, where it hangs; which one it is */
  t = NEVER;
  x0 = 0;
  y0 = 0;
  x1 = 0;
  y1 = 0;
  n = 0;
  /** as the wheel begins: how far from its middle it is, where round it (rad), how far from there its spoke is */
  r = 0;
  a = 0;
  to = 0;
  x = 0;
  y = 0;
  constructor() {
    this.side.tint = T.side.tint;
    this.tail.anchor.set(0.9, 0.5); // not-look: the light's own middle in its picture
    this.tail.blendMode = "add";
    this.hide();
  }
  hide(): void {
    this.side.visible = this.face.visible = this.tail.visible = false;
  }
  /** `turn`: how far it has turned over, rad: 0 its face */
  put(x: number, y: number, k: number, turn: number, lean: number): void {
    const { face, side } = this, c = Math.cos(turn), wide = c < 0 ? Math.min(c, -T.edge) : Math.max(c, T.edge);
    face.visible = side.visible = true;
    face.position.set(x, y);
    face.scale.set(k * wide, k);
    face.rotation = lean;
    face.tint = c < 0 ? T.back : WHITE;
    side.position.set(x, y + T.side.y * k);
    side.scale.copyFrom(face.scale);
    side.rotation = lean;
    this.x = x;
    this.y = y;
  }
  /** the light behind it: from where it was a frame ago */
  trail(x: number, y: number, dt: number, k: number, tint: number): void {
    const { tail } = this, dx = this.x - x, dy = this.y - y, v = Math.min(1, Math.hypot(dx, dy) / Math.max(dt, 1e-3) / T.tail.v); // not-look: never through nothing
    tail.visible = v * k > 0.02; // not-look: nobody sees less
    if (!tail.visible) return;
    tail.position.set(this.x, this.y);
    tail.rotation = Math.atan2(dy, dx);
    tail.scale.set(Math.min(T.tail.long * v, untilWall(this.x, -Math.cos(tail.rotation)) / tail.texture.width), T.tail.w * k);
    tail.alpha = T.tail.a * Math.min(1, v * 2) * k;
    tail.tint = tint;
  }
}

export class Tickets {
  /** the tickets, over the sum; their light, with all the other lights */
  readonly body = new Container({ label: "tickets" });
  readonly shine = new Container({ label: "ticketsShine" });
  private readonly small = Array.from({ length: T.pool }, () => new Ticket());
  private readonly great = Array.from({ length: T.most }, () => new Ticket());
  private readonly core = middle(light("soft"));
  private readonly flash = spr("rl_glow");
  private readonly gleam = spr("rl_vd_burst");
  private readonly hoops: readonly Sprite[];
  private readonly ring = middle(light("hoop"));
  /** how many are won, how many great ones show them; where they clap together */
  private won = 0;
  private many = 0;
  private mid = reelsLook.stage.w / 2; // not-look: the middle
  private y = 0;
  /** no ticket hangs higher than this */
  private roof = 0;
  /** how many watches there are, how many tickets have leapt */
  private need = 0;
  private out = 0;
  private pace = 1;
  /** they whirl round the great watch (gala/watch.ts): so much longer; told as the wheel sets off */
  solemn = 1;
  spins: (() => void) | null = null;
  private fast = 1;
  /** s since: it began; all of them hang; they are drawn together; they clapped; the sum has rammed them; they set off; the last one is home */
  private t = NEVER;
  private hung = NEVER;
  private drawn = NEVER;
  private stood = NEVER;
  private thrown = NEVER;
  private flown = NEVER;
  private rang = NEVER;
  /** how many have come home, where that is */
  private home = 0;
  private toX = 0;
  private toY = 0;
  private done: (() => void) | null = null;
  /** `sum`: beside it they stand */
  constructor(private readonly sparks: Emitter, private readonly sum: Tally) {
    this.hoops = C.hoop.tints.map((tint) => {
      const s = middle(light("hoop"));
      s.tint = tint;
      return s;
    });
    this.core.tint = W.core.tint;
    this.flash.tint = C.flash.tint;
    this.ring.tint = T.tail.home;
    for (const s of [this.core, this.flash, this.gleam, this.ring, ...this.hoops]) s.blendMode = "add";
    this.body.addChild(...[...this.small, ...this.great].flatMap((o) => [o.side, o.face]));
    this.shine.addChild(...[...this.small, ...this.great].map((o) => o.tail), this.core, this.gleam, this.flash, ...this.hoops, this.ring);
    this.body.eventMode = this.shine.eventMode = "none";
    this.hide();
  }
  /** `n` attempts are won and stand at the height `y`: `need` watches throw a ticket each (`leap`); resolves as these have clapped together. `roof`: none of them hangs over it; `pace`: how much sooner all of it goes */
  gather(n: number, need: number, y: number, roof: number, pace: number): Promise<void> {
    this.stop();
    this.won = n;
    this.many = Math.min(n, T.most);
    this.need = Math.min(need, T.pool);
    this.y = y;
    this.roof = roof;
    this.pace = pace;
    this.fast = 1;
    this.out = this.home = 0;
    this.t = 0;
    this.body.visible = this.shine.visible = true;
    return new Promise((done) => (this.done = done));
  }
  /** a watch at (x, y) has rung: its ticket leaps out */
  leap(x: number, y: number): void {
    if (this.t === NEVER || this.drawn < NEVER || this.out >= this.need) return;
    const o = this.small[this.out], w = reelsLook.stage.w / 2; // not-look: the middle
    o.n = this.out++;
    o.t = -L.wait;
    o.x0 = x;
    o.y0 = y;
    o.x1 = x + (x - w) * L.out;
    o.y1 = Math.max(this.roof, y - L.up - (o.n % 2) * L.vary); // not-look: by turns
  }
  /** the finger is in a hurry */
  hurry(): void {
    this.fast = T.hasty;
  }
  /** the sum has struck them */
  ram(): void {
    this.thrown = 0;
  }
  /** One after another into the capsule at (x, y); resolves as the last of them is there. */
  fly(x: number, y: number): Promise<void> {
    // the next spin has taken them already
    if (this.stood === NEVER) return Promise.resolve();
    this.toX = x;
    this.toY = y;
    this.flown = 0;
    this.fast = 1;
    return new Promise((done) => (this.done = done));
  }
  /** one has struck the capsule: so many attempts came with it; is it the last one? */
  landed: ((got: number, last: boolean) => void) | null = null;
  /** gone at once */
  stop(): void {
    this.hide();
    this.t = this.hung = this.drawn = this.stood = this.thrown = this.flown = this.rang = NEVER;
    this.finish();
  }
  private finish(): void {
    const { done } = this;
    this.done = null;
    done?.();
  }
  private hide(): void {
    for (const o of this.small) {
      o.t = NEVER;
      o.hide();
    }
    for (const o of this.great) o.hide();
    this.core.visible = this.flash.visible = this.gleam.visible = this.ring.visible = false;
    for (const h of this.hoops) h.visible = false;
    this.body.visible = this.shine.visible = false;
  }
  /** how far the wheel is, 0..1: whole, and shut as they clap */
  get wound(): number {
    return this.drawn < NEVER ? clamp01(this.drawn / W.s) : this.stood < NEVER ? 1 : 0;
  }
  private of(p: Pair): number {
    return p[this.won > 1 ? 1 : 0];
  }

  step(ms: number): void {
    if (this.t === NEVER) return;
    const dt = ms * this.pace * this.fast;
    this.t += dt;
    if (this.stood === NEVER) this.gathers(dt);
    else {
      this.stood += dt;
      this.thrown += dt;
      this.flown += dt;
      this.rang += dt;
      this.stands(dt);
      this.blaze();
    }
  }

  // ---- out of the watches, together ----
  private gathers(dt: number): void {
    let up = this.out === this.need;
    for (let i = 0; i < this.out; i++) {
      const o = this.small[i], was = o.t;
      o.t += dt;
      if (was < 0 && o.t >= 0) this.opens(o);
      if (o.t < L.s) up = false;
    }
    if (up && this.hung === NEVER) this.hung = 0;
    this.hung += dt;
    if (this.drawn === NEVER && (this.hung >= H.s && this.hung < NEVER || this.t > H.patience)) this.wheel();
    this.drawn += dt / this.solemn;
    const u = this.drawn < NEVER ? this.drawn / W.s : 0;
    if (u >= 1) return this.clap();
    for (let i = 0; i < this.out; i++) if (this.small[i].t >= 0) this.flies(this.small[i], u, dt);
    this.gathersLight(u);
  }
  /** all of them hang: each has its spoke, the nearest one in the order they are round the middle now */
  private wheel(): void {
    this.drawn = 0;
    this.spins?.();
    const { small, out, mid, y } = this;
    let base = 0;
    for (let i = 0; i < out; i++) {
      const o = small[i], dx = o.x - mid, dy = o.y - y;
      o.r = Math.hypot(dx, dy);
      o.a = Math.atan2(dy, dx);
      base += (o.a - (i * TAU) / out) / out;
    }
    for (let i = 0; i < out; i++) {
      let before = 0;
      for (let j = 0; j < out; j++) if (small[j].a < small[i].a || (small[j].a === small[i].a && j < i)) before++;
      // the spokes stand so that all of them together have the shortest way
      small[i].to = mod(base + (before / out) * TAU - small[i].a + Math.PI, TAU) - Math.PI;
    }
  }
  /** the lid flies open: light bursts out of the dial */
  private opens(o: Ticket): void {
    const Q = L.glint;
    o.x = o.x0;
    o.y = o.y0;
    burst(this.sparks, o.x0, o.y0, L.sparks);
    this.sparks.add({ art: "fx_glint", x: o.x0, y: o.y0, vx: 0, vy: 0, g: 0, size: Q.size, grow: Q.grow, life: Q.life, fade: Q.fade, vr: Q.turn });
  }
  /** one that is in the air: up it goes, turning over, and floats; then it is a spoke of the wheel (`u`: how far that is) */
  private flies(o: Ticket, u: number, dt: number): void {
    const { x: px, y: py } = o, a = clamp01(o.t / L.s), rise = outCubic(a), sway = clamp01((o.t - L.s / 2) / L.s), s = o.n % 2 ? 1 : -1, lean = s * L.lean * (1 - rise) + H.turn * sway * Math.sin(o.t * H.hz * 0.8 + o.n); // not-look: it rocks slower than it floats
    if (this.drawn === NEVER) o.put(lerp(o.x0, o.x1, rise), lerp(o.y0, o.y1, rise) + H.y * sway * Math.sin(o.t * H.hz + o.n), lerp(L.from, L.k, outBack(a, L.over)), (1 - rise) * L.turns * TAU, lean);
    else {
      const whole = smooth(0, W.whole, u), shut = clamp01((u - W.shut) / (1 - W.shut)) ** W.pow, round = W.turn * u ** W.hasten, at = o.a + o.to * whole + round, r = lerp(o.r, W.r, whole) * (1 - shut);
      o.put(this.mid + r * Math.cos(at), this.y + r * Math.sin(at), lerp(lerp(L.k, W.k, whole), W.end, shut), 0, lean * (1 - whole) + round);
    }
    o.trail(px, py, dt, 0.35 + o.face.scale.y / 2, T.tail.tint); // not-look: a small one too has a tail
  }
  private gathersLight(u: number): void {
    const { core } = this, Q = W.core;
    core.visible = u > 0;
    if (!core.visible) return;
    core.position.set(this.mid, this.y);
    core.scale.set(lerp(Q.from, Q.to, inCubic(u)));
    core.alpha = Q.a * u * u * u;
  }
  private clap(): void {
    for (let i = 0; i < this.out; i++) this.small[i].hide();
    this.core.visible = false;
    this.stood = this.t = 0;
    this.fast = 1;
    // the blow holds the picture: they are there in this very frame
    this.stands(0);
    this.blaze();
    this.finish();
  }

  // ---- the player's own ----
  private stands(dt: number): void {
    // as the uppermost goes those that are left close up
    const { sum, many } = this, left = many - (this.flown < NEVER ? Math.min(many - 1, this.flown / G.gap) : 0), y = this.thrown < NEVER ? sum.high : this.y;
    // to its place beside the sum, a little too far, and back
    const M1 = this.thrown < NEVER ? 1 - Math.exp(-this.thrown * M.damp) * Math.cos(this.thrown * M.w) : 0, on = clamp01(this.thrown * M.damp), ring = Math.exp(-this.stood * F.give.damp) * Math.cos(this.stood * F.give.w);
    const x = this.thrown < NEVER ? lerp(this.mid, sum.seat, M1) : this.mid, k = lerp(this.of(F.alone), sum.tall * this.of(F.k), on) * (1 + F.breath * Math.sin(this.stood * F.hz)), tilt = this.thrown < NEVER ? M.tilt * Math.exp(-this.thrown * M.damp) * Math.sin(this.thrown * M.w) : 0;
    for (let i = 0; i < many; i++) {
      // the uppermost goes first
      const o = this.great[i], turn = many - 1 - i, start = this.flown - turn * G.gap, { x: px, y: py } = o;
      if (this.home > turn) continue;
      const open = outBack((this.stood - i * F.lag) / F.openS, F.over), a = (i - (left - 1) / 2) * F.turn * open; // not-look: its place from the middle of the fan
      const fx = x + Math.sin(a) * F.r * k, fy = y + ((1 - Math.cos(a)) * F.r - F.up * (many - 1)) * k, hop = bell((this.thrown - F.hop.at - i * F.hop.lag) / F.hop.s), lean = a + tilt + F.rock * Math.sin(this.stood * F.hz * 0.6 + i); // not-look: slower than they breathe
      if (start < 0 || this.flown === NEVER) {
        o.put(fx, fy - F.hop.y * hop * k, k * (1 + F.give.k * ring + F.hop.k * hop), 0, lean);
        o.x0 = fx;
        o.y0 = fy;
        o.x1 = k;
        o.y1 = lean;
        o.tail.visible = false;
      } else this.goes(o, start / G.s, dt, px, py);
    }
  }
  /** on its way home, `u` of it: it draws back, is thrown up and out, and falls in */
  private goes(o: Ticket, u: number, dt: number, px: number, py: number): void {
    if (u >= 1) return this.comes(o);
    const back = bell(clamp01(u / G.crouch) / 2), v = clamp01((u - G.crouch) / (1 - G.crouch)) ** G.pow, f = 1 - v, [ox, oy] = G.out, [ix, iy] = G.over; // not-look: a half of a wave
    const a = f * f * f, b = 3 * f * f * v, c = 3 * f * v * v, d = v * v * v; // not-look: a bow with two bends
    const x = a * o.x0 + b * (o.x0 + ox) + c * (this.toX + ix) + d * this.toX, y = a * o.y0 + b * (o.y0 + oy) + c * (this.toY + iy) + d * this.toY + G.back * back * (1 - v);
    o.put(x, y, lerp(o.x1 * (1 + G.swell * back), G.end, v * v), v * G.turns * TAU, lerp(o.y1 - G.lean * back * (1 - v) / 2, 0, v)); // not-look: it leans half as far as it draws back
    o.trail(px, py, dt, lerp(1, 0.4, v), T.tail.home); // not-look: thinner as it falls in
  }
  private comes(o: Ticket): void {
    const got = Math.round((this.won * (this.home + 1)) / this.many) - Math.round((this.won * this.home) / this.many), last = ++this.home === this.many, Q = G.glow;
    o.hide();
    burst(this.sparks, this.toX, this.toY, last ? G.last : G.sparks);
    this.sparks.add({ art: "rl_glow", x: this.toX, y: this.toY, vx: 0, vy: 0, g: 0, size: Q.size, grow: Q.grow, life: Q.life, fade: Q.fade, alpha: Q.alpha, tint: T.tail.tint });
    this.rang = 0;
    this.landed?.(got, last);
    if (last) this.finish();
  }
  /** the light of the clap, and of each that comes home */
  private blaze(): void {
    const { flash, gleam, ring, stood } = this, Q = C.flash, u = stood / Q.s, R = G.ring, w = this.rang / R.s, g = clamp01(stood / F.shine);
    flash.visible = u < 1;
    if (flash.visible) {
      flash.position.set(this.mid, this.y);
      flash.scale.set(Q.size * (1 + outCubic(u)));
      flash.alpha = Q.a * (1 - u) ** 2;
    }
    gleam.visible = g < 1;
    if (gleam.visible) {
      gleam.position.set(this.mid, this.y);
      gleam.scale.set(lerp(1, 3.4, outCubic(g))); // not-look: over the whole field
      gleam.rotation = stood;
      gleam.alpha = (1 - g) ** 2;
      gleam.tint = mixTint(T.tail.home, T.tail.tint, g);
    }
    for (let i = 0; i < this.hoops.length; i++) {
      const h = this.hoops[i], z = (stood - i * C.hoop.lag) / C.hoop.s;
      h.visible = z > 0 && z < 1;
      if (!h.visible) continue;
      h.position.set(this.mid, this.y);
      h.scale.set(lerp(C.hoop.from, C.hoop.to, outCubic(z)));
      h.alpha = C.hoop.a * (1 - z) ** 2;
    }
    ring.visible = w < 1;
    if (ring.visible) {
      ring.position.set(this.toX, this.toY);
      ring.scale.set(lerp(R.from, R.to, outCubic(w)));
      ring.alpha = R.a * (1 - w) ** 2;
    } else if (this.home === this.many && this.stood < NEVER && this.many) this.stop();
  }
}

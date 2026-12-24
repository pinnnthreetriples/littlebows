// The climax of «Тапай, заводи»: the watch, wound to the top, strikes twelve; then all the time wound into it is let go. It swells in its place and breaks open: numerals, hands, gears, rubies and
// cards scatter over the reels and bounce off their edges, a hand of light wipes the empty watch away, time all but stands, and then all of it is drawn down into the four reels, a share into each,
// and each reel strikes home as its share falls in. Everything is made in the constructor; every piece is moved by `step` alone.
import { Container, Mesh, MeshGeometry, type Sprite } from "pixi.js";
import type { ArtName } from "../../design/art";
import { reelsLook } from "../../design/parts/reels";
import { finaleLook as L } from "../../design/parts/reelsFinale";
import { gearsLook } from "../../design/parts/reelsGears";
import { approach, bell, clamp01, inCubic, lerp, outBack, outCubic, outQuad, ring, smooth, TAU } from "../../fx/curves";
import { type Emitter, fly, scaled } from "../../fx/particles";
import { part, spr } from "./parts";
import { type Body, scatter } from "./windScatter";
import type { Watch } from "./windWatch";
import type { WindWords } from "./windWords";

const F = L.fly, H = L.hang, D = L.dent, Q = L.fall, S = L.swell, X = L.strike, P = L.parts, T = L.tints, COLS = reelsLook.cols, ALL = COLS.length, UP = -TAU / 4, TWELVE = P.numerals.length;
const OFF = -1;
/** a light of each reel's share */
const SHARE = [T.gold, T.ruby, T.royal, T.amber] as const;

export interface FinaleHost {
  watch: Watch; words: WindWords; sparks: Emitter;
  shake: (y: number, s: number) => void; quake: (a: number) => void;
  /** it breaks open: the flash of the field, the light up the bars, the blow in the eye */
  burst: () => void;
}

/** What is left of the watch, wiped away round its middle from the twelve on: a fan of its picture that closes. */
class Husk extends Mesh<MeshGeometry> {
  private static readonly SEG = 36; // not-look: smooth enough for a round thing
  private readonly pos: Float32Array;
  private readonly uv: Float32Array;
  constructor(name: ArtName, /** its middle, a share of its height */ private readonly mid: number) {
    const n = Husk.SEG, idx = new Uint32Array(n * 3), t = part(name);
    for (let i = 0; i < n; i++) idx.set([0, i + 1, i + 2], i * 3);
    const geometry = new MeshGeometry({ positions: new Float32Array((n + 2) * 2), uvs: new Float32Array((n + 2) * 2), indices: idx });
    super({ geometry, texture: t });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.uv = geometry.getBuffer("aUV").data as Float32Array;
    this.wipe(0);
  }
  /** `u`: how much of it is gone, 0..1 */
  wipe(u: number): void {
    const { pos, uv, mid, texture: t } = this, n = Husk.SEG, w = t.width / 2, h = t.height;
    uv[0] = 0.5;
    uv[1] = mid;
    for (let j = 0; j <= n; j++) {
      const a = UP + TAU * lerp(u, 1, j / n), c = Math.cos(a), s = Math.sin(a), r = Math.min(w / Math.max(Math.abs(c), 1e-6), (h * (s < 0 ? mid : 1 - mid)) / Math.max(Math.abs(s), 1e-6)); // not-look: never by nothing
      const i = 2 * j + 2;
      pos[i] = c * r;
      pos[i + 1] = s * r;
      uv[i] = 0.5 + (c * r) / (2 * w);
      uv[i + 1] = mid + (s * r) / h;
    }
    this.geometry.getBuffer("aPosition").update();
    this.geometry.getBuffer("aUV").update();
    this.onViewUpdate();
  }
}

interface Piece extends Body {
  s: Sprite; trail: Sprite; k: number; w: number; /** s since an edge struck it */ hit: number;
  /** the fall: into which reel, the how manieth from below, from where */ reel: number; n: number; x0: number; y0: number; rot0: number;
}
interface Dent { s: Sprite; t: number; up: boolean }

export class Finale {
  /** under the watch and its words, over the reels; what shines; what shines behind the pieces (WindFx puts it under them) */
  readonly body = new Container({ label: "windFinale" });
  readonly lights = new Container({ label: "windFinaleLights" });
  readonly trails = new Container({ label: "windFinaleTrails" });
  /** s: since the last tap, since time was let go, since it broke open; the time the pieces live by */
  private rung = OFF;
  private t = OFF;
  private open = OFF;
  private falls = false;
  /** the middle of the watch; its size; how much bigger the taps have made it */
  private x = 0;
  private y = 0;
  private fit = 1;
  private more = 0;
  private wide = 1;
  /** the field's top and the console's edge: what flies bounces off them and off the sides */
  private top = 0;
  private foot = 0;
  private readonly all: Piece[] = [];
  private readonly husk: Husk[] = P.husk.map(([n, mid]) => new Husk(n, mid));
  private readonly beams: Sprite[] = [];
  private readonly shafts: Sprite[];
  private readonly nums: Sprite[] = [];
  private readonly shines: Sprite[] = [];
  private readonly dents: Dent[] = [];
  /** a burst at the foot of each reel; s since its share struck */
  private readonly bursts: Sprite[];
  private readonly struck = new Float32Array(ALL).fill(OFF);
  private readonly hoops = L.burst.hoops.map((_, i) => this.light("rl_bw_hoop", i ? T.amber : T.gold, this.lights));
  private readonly heart = this.light("rl_glow", T.pale, this.lights);
  private readonly star = this.light("rl_vd_burst", T.gold, this.lights);
  private readonly hand = this.light("rl_fm_streak", T.pale, this.lights);
  private dentAt = 0;
  /** of each reel: s until it strikes, how much of its share's way is done, how many are in it */
  private readonly left = new Float32Array(ALL);
  private readonly way = new Float32Array(ALL);
  private readonly count = new Uint8Array(ALL);
  /** s since its share was lined up over it */
  private readonly lined = new Float32Array(ALL);

  constructor(private readonly h: FinaleHost) {
    this.hand.anchor.x = 0;
    for (let i = 0; i < S.beams; i++) this.beams.push(this.tail(i % 3 ? T.gold : T.amber));
    this.shafts = SHARE.map((c) => this.tail(c));
    this.body.addChild(...this.husk);
    const many = TWELVE + Math.min(P.things.length, scaled(P.things.length));
    for (let i = 0; i < many; i++) {
      const numeral = i < TWELVE, o = numeral ? null : P.things[i - TWELVE], art = o ? o.art : P.numerals[i], k = o ? o.k : P.numeralK;
      const s = spr(art), trail = this.tail(numeral ? T.gold : T.amber);
      this.body.addChild(s);
      this.all.push({ s, trail, k, w: o ? o.w : (i % 4) / 12, r: Math.min(s.texture.width, s.texture.height) * k * F.r, x: 0, y: 0, vx: 0, vy: 0, rot: 0, spin: 0, nx: 0, ny: 0, blow: 0, hit: 1, reel: 0, n: 0, x0: 0, y0: 0, rot0: 0 }); // not-look: no numeral flies like its neighbour
      if (i % H.shine.every === 0) this.shines.push(this.light("rl_twinkle", T.pale, this.lights));
    }
    for (let i = 0; i < TWELVE; i++) this.nums.push(this.light("rl_twinkle", T.pale, this.lights));
    for (let i = 0; i < D.n; i++) this.dents.push({ s: this.light("rl_glow", i % 2 ? T.gold : T.amber, this.lights), t: OFF, up: false });
    this.bursts = SHARE.map((c) => this.light("rl_vd_burst", c === T.royal ? T.pale : c, this.lights));
    this.fresh();
  }
  private light(name: Parameters<typeof spr>[0], tint: number, to: Container): Sprite {
    const s = spr(name);
    s.tint = tint;
    s.blendMode = "add";
    to.addChild(s);
    return s;
  }
  /** a streak that is held by its head */
  private tail(tint: number): Sprite {
    const s = this.light("rl_fm_streak", tint, this.trails);
    s.anchor.x = gearsLook.gear.tail.ax;
    return s;
  }
  /** it plays: from the first swell on, not while the clock strikes */
  get on(): boolean {
    return this.t >= 0;
  }
  place(x: number, y: number, fit: number, top: number, foot: number): void {
    this.x = x;
    this.y = y;
    this.fit = fit;
    this.top = top;
    this.foot = foot;
  }
  /** nothing of the last one is left */
  fresh(): void {
    this.rung = this.t = this.open = OFF;
    this.falls = false;
    this.more = 0;
    for (const c of [this.body, this.lights, this.trails]) for (const s of c.children) s.visible = false;
    for (const d of this.dents) d.t = OFF;
    this.struck.fill(OFF);
  }
  /** the last tap: it strikes twelve */
  strike(): void {
    this.rung = 0;
  }
  /** time is let go */
  start(): void {
    this.t = 0;
  }
  /** a tap while it runs: the watch swells with it, what flies is thrown away from the finger */
  tap(x: number, y: number): void {
    if (this.open < 0) return void (this.more += S.tap);
    if (this.falls) return;
    const B = L.push;
    for (const o of this.all) {
      const dx = o.x - x, dy = o.y - y, d = Math.hypot(dx, dy) || 1, k = clamp01(1 - d / B.far) * (1 - o.w / 2);
      o.vx += (dx / d) * B.v * k;
      o.vy += (dy / d) * B.v * k;
      o.spin += Math.sign(o.spin) * B.spin * k;
    }
  }
  /** the reel `i` strikes in `s` s: told in every frame while the reels run */
  due(i: number, s: number): void {
    this.left[i] = s;
  }
  /** the reels are about to brake: what flies is drawn down into them, each piece into the nearest one that has room */
  fall(): void {
    if (!this.on || this.falls) return;
    if (this.open < 0) this.break();
    this.falls = true;
    this.lined.fill(OFF);
    this.way.fill(0);
    this.count.fill(0);
    const room = Math.ceil(this.all.length / ALL);
    for (const o of this.all) {
      let best = 0, near = Infinity;
      for (let c = 0; c < ALL; c++) {
        const d = Math.abs(COLS[c] - o.x);
        if (this.count[c] >= room || d >= near) continue;
        best = c;
        near = d;
      }
      o.reel = best;
      this.count[best]++;
    }
  }
  /** the share of the reel `c` is lined up over it: the lower it is the sooner it falls */
  private line(c: number): void {
    this.lined[c] = 0;
    for (const o of this.all) {
      if (o.reel !== c) continue;
      o.x0 = o.x;
      o.y0 = o.y;
      // the shortest way to stand upright
      o.rot0 = o.rot - Math.round(o.rot / TAU) * TAU;
      o.n = 0;
      for (const p of this.all) if (p.reel === c && p.y > o.y) o.n++;
    }
  }

  // ---- every frame, after the watch's own step ----
  /** true in the frame all of it begins to fall */
  step(dt: number): boolean {
    if (this.rung >= 0) this.ring(dt);
    if (this.t < 0) return false;
    this.t += dt;
    if (this.open < 0) {
      this.swell();
      if (this.t < S.s) return false;
      this.break();
    }
    const was = this.open, began = this.falls && !this.fell;
    this.fell = this.falls;
    this.open += dt;
    if (was < L.burst.sayAt && this.open >= L.burst.sayAt && !this.falls) this.h.words.say("peak");
    this.shock();
    this.wipe(dt);
    this.dent(dt);
    if (!this.falls) this.flight(dt);
    else if (this.sink(dt)) this.fresh();
    return began;
  }
  private fell = false;
  /** the light in the dial beats, the numerals flash round */
  private ring(dt: number): void {
    const { watch } = this.h, k = watch.body.scale.x, U = X.pulse, t = (this.rung += dt), u = clamp01((t - U.at) / U.s), { heart } = this;
    heart.visible = u > 0 && u < 1;
    heart.position.set(this.x, this.y);
    heart.scale.set(lerp(U.k[0], U.k[1], outCubic(u)) * this.fit);
    heart.alpha = U.a * (1 - u);
    for (let i = 0; i < TWELVE; i++) {
      const s = this.nums[i], q = (t - X.at - (i * X.round) / TWELVE) / X.s, at = watch.numeral(i);
      s.visible = q > 0 && q < 1;
      if (!s.visible) continue;
      s.position.set(this.x + at.x * k, this.y + at.y * k);
      s.scale.set(lerp(X.k[0], X.k[1], q) * this.fit * X.glow);
      s.alpha = 1 - q * q;
    }
    if (t > X.at + X.round + X.s) this.rung = OFF;
  }
  /** it is drawn together, then swells faster and faster; the light breaks out from behind it */
  private swell(): void {
    const { watch } = this.h, u = clamp01(this.t / S.s), q = clamp01((u - S.down) / (1 - S.down)), out = q * q, { heart, star } = this;
    this.wide = this.fit * (1 - S.sink * bell(clamp01(u / S.down) / 2) * (1 - q) + (S.k + this.more) * out);
    // its own step has just set its size
    watch.body.scale.set(this.wide);
    watch.lights.scale.set(this.wide);
    heart.visible = true;
    heart.position.set(this.x, this.y);
    heart.scale.set(lerp(S.heart.k[0], S.heart.k[1], out) * this.fit);
    heart.alpha = S.heart.a * q;
    star.visible = true;
    star.position.set(this.x, this.y);
    star.scale.set(S.star * lerp(0.4, 1, out) * this.fit); // not-look: it opens
    star.rotation = u;
    star.alpha = q;
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i], v = clamp01(q * 1.5 - (i % 3) / 4), a = (i / this.beams.length) * TAU + S.turn * u * (i % 2 ? 1 : -1), r = lerp(S.from, S.from + S.out, v * v) * this.fit; // not-look: not all at once
      b.visible = v > 0;
      b.position.set(this.x + Math.cos(a) * r, this.y + Math.sin(a) * r);
      b.rotation = a;
      b.scale.set(lerp(S.long[0], S.long[1], v), lerp(S.wide[0], S.wide[1], v));
      b.alpha = v;
    }
  }
  /** it breaks open */
  private break(): void {
    const { h, x, y } = this, k = this.wide;
    this.open = 0;
    this.fell = false;
    this.wide = k;
    for (let i = 0; i < this.all.length; i++) {
      const o = this.all[i], numeral = i < TWELVE, at = h.watch.numeral(i % TWELVE), wild = (Math.random() - 0.5) * 2 * F.wild;
      const a = numeral ? Math.atan2(at.y, at.x) + wild : i * 2.4 + wild, v = lerp(F.v[0], F.v[1], o.w) * (0.85 + 0.3 * Math.random()), from = numeral ? 1 : 0; // not-look: the golden angle: to all sides; not one like another
      o.x = x + (from ? at.x * k : Math.cos(a) * F.core * k);
      o.y = y + (from ? at.y * k : Math.sin(a) * F.core * k);
      o.vx = Math.cos(a) * v;
      o.vy = Math.sin(a) * v - F.lift;
      o.rot = numeral ? 0 : a;
      o.spin = (i % 2 ? 1 : -1) * lerp(F.spin[0], F.spin[1], o.w) * (0.5 + Math.random() / 2); // not-look: the same
      o.hit = 1;
      o.s.visible = o.trail.visible = true;
    }
    for (const b of this.beams) b.visible = false;
    for (const m of this.husk) {
      m.visible = true;
      m.position.set(x, y);
      m.scale.set(k);
    }
    h.watch.gone();
    h.burst();
    h.quake(L.burst.quake);
    h.shake(L.burst.y, L.burst.s);
  }
  /** the light of the blow and its rings */
  private shock(): void {
    const B = L.burst, { star, heart, hoops } = this, u = clamp01(this.open / B.lightS);
    star.visible = heart.visible = u < 1;
    star.position.set(this.x, this.y);
    star.scale.set(B.k * lerp(0.6, 1, outCubic(u))); // not-look: it opens
    star.alpha = (1 - u) ** 2;
    heart.position.set(this.x, this.y);
    heart.scale.set(S.heart.k[1] * lerp(1, 1.6, u)); // not-look: it runs out
    heart.alpha = (1 - u) ** 3;
    for (let i = 0; i < hoops.length; i++) {
      const O = B.hoops[i], q = (this.open - O.at) / O.s, s = hoops[i];
      s.visible = q > 0 && q < 1;
      if (!s.visible) continue;
      s.position.set(this.x, this.y);
      s.scale.set(O.to * outCubic(q));
      s.alpha = O.a * (1 - q) ** 2;
    }
  }
  /** a hand of light goes once round and wipes the empty watch away; it runs out into gold dust */
  private wipe(dt: number): void {
    const V = L.wipe, U = V.dust, u = clamp01((this.open - V.at) / V.s) ** V.pow, on = u < 1 && !(this.falls && this.open > V.s * 2), a = UP + TAU * u, { hand } = this, k = this.wide;
    for (const m of this.husk) {
      if (!m.visible) continue;
      m.visible = on;
      if (on) m.wipe(u);
    }
    hand.visible = on;
    if (!on || u <= 0) return;
    hand.position.set(this.x, this.y);
    hand.rotation = a;
    hand.scale.set(V.hand * k, V.wide);
    hand.alpha = 1;
    for (let i = dt > 0 ? scaled(V.n) : 0; i > 0; i--) {
      const r = V.r * k * Math.sqrt(Math.random()), v = lerp(U.v[0], U.v[1], Math.random()), c = Math.cos(a), s = Math.sin(a), side = Math.random();
      this.h.sparks.add({ art: i % 2 ? "rl_glow" : "rl_twinkle", x: this.x + c * r, y: this.y + s * r, vx: (-s * side + c / 2) * v, vy: (c * side + s / 2) * v, g: U.g, drag: U.drag, size: lerp(U.size[0], U.size[1], Math.random()), life: U.life, fade: U.fade, tint: T.gold }); // frame-ok: dust is born
    }
  }
  /** they fly, bounce off the four edges; for a moment time all but stands */
  private flight(dt: number): void {
    const t = this.open, slow = lerp(1, H.k, smooth(H.at, H.at + H.inS, t)) + (H.float - H.k) * smooth(H.at + H.s, H.at + H.s + H.outS, t), d = dt * slow;
    const grow = lerp(F.from, 1, outQuad(t / F.inS));
    for (let i = 0; i < this.all.length; i++) {
      const o = this.all[i];
      o.hit += dt;
      if (scatter(o, d, this.top, this.foot)) this.edge(o);
      const k = o.k * grow, b = D.bump * ring(o.hit, D.hz, D.damp), v = Math.hypot(o.vx, o.vy) * slow, R = F.trail, q = clamp01((v - R.from) / (R.full - R.from));
      o.s.position.set(o.x, o.y);
      o.s.rotation = o.rot;
      o.s.scale.set(k * (1 + b), k * (1 - b));
      this.drawn(o, Math.atan2(o.vy, o.vx), R.long * q, R.wide * (0.5 + o.w), R.a * q);
    }
    const Z = H.shine, w = (t - H.at) / Z.s;
    for (let i = 0; i < this.shines.length; i++) {
      const s = this.shines[i], o = this.all[i * Z.every], u = w - (i % 4) / 8; // not-look: one after another
      s.visible = u > 0 && u < 1;
      if (!s.visible) continue;
      s.position.set(o.x, o.y - o.r / 2);
      s.scale.set(Z.k * bell(u));
      s.rotation = u;
    }
  }
  private drawn(o: Piece, a: number, long: number, wide: number, alpha: number): void {
    const { trail } = o;
    trail.visible = alpha > 0.02; // not-look: nobody sees it
    if (!trail.visible) return;
    trail.position.set(o.x, o.y);
    trail.rotation = a;
    trail.scale.set(long, wide);
    trail.alpha = alpha;
  }
  /** an edge has given it back: it is dented by light, sparks fly */
  private edge(o: Piece): void {
    const hard = clamp01((o.blow - F.trail.from / 2) / F.trail.from), up = o.nx !== 0, x = up ? o.x - o.nx * (o.r - F.edge) : o.x, y = up ? o.y : o.y - o.ny * (o.r - F.edge);
    if (hard <= 0) return;
    o.hit = 0;
    this.glow(x, y, up);
    fly(this.h.sparks, D.spark, x, y, D.sparks);
  }
  private glow(x: number, y: number, up: boolean): void {
    const d = this.dents[this.dentAt++ % this.dents.length];
    d.t = 0;
    d.up = up;
    d.s.position.set(x, y);
  }
  private dent(dt: number): void {
    for (let i = 0; i < this.dents.length; i++) {
      const d = this.dents[i];
      if (d.t < 0) continue;
      d.t += dt;
      const u = d.t / D.s, long = lerp(D.long[0], D.long[1], outCubic(u)), thick = D.thick * (1 - u);
      d.s.visible = u < 1;
      if (u >= 1) d.t = OFF;
      d.s.scale.set(d.up ? thick : long, d.up ? long : thick);
      d.s.alpha = Math.max(0, D.a * (1 - u));
    }
  }
  /** Into the reels: as a reel is about to strike its share is lined up over it with a snap and plunges; till then it floats on, drawn to its reel. True: all of it is home. */
  private sink(dt: number): boolean {
    const { way, left, count } = this, end = this.foot + Q.under, tall = this.foot - this.top, d = dt * H.float;
    let over = true;
    for (let c = 0; c < ALL; c++) {
      const was = way[c], soon = left[c] <= Q.s || was > 0;
      if (this.lined[c] >= 0) this.lined[c] += dt;
      else if (left[c] <= Q.s + Q.line.s) this.line(c);
      // what is left of the way takes what is left of the time, however that changes: a tap may throw the reels down
      if (soon) way[c] = left[c] <= dt ? 1 : Math.min(1, was + (dt * (1 - was)) / left[c]);
      left[c] -= dt;
      if (was < 1 && way[c] >= 1) this.home(c);
      if (this.struck[c] >= 0) this.flare(c, dt);
      over &&= way[c] >= 1 && this.struck[c] < 0;
      const s = this.shafts[c], u = inCubic(way[c]);
      s.visible = way[c] < 1 && u > 0;
      s.position.set(COLS[c], lerp(this.top, end, u));
      s.rotation = -UP;
      s.scale.set(Q.beam.long * clamp01(u * 3), Q.beam.wide);
      s.alpha = Q.beam.a * clamp01(u * 3);
    }
    for (let i = 0; i < this.shines.length; i++) this.shines[i].visible = false;
    for (let i = 0; i < this.all.length; i++) {
      const o = this.all[i], c = o.reel, t = this.lined[c];
      if (t < 0) {
        scatter(o, d, this.top, this.foot);
        o.x = approach(o.x, COLS[c], Q.draw, dt);
        o.s.position.set(o.x, o.y);
        o.s.rotation = o.rot;
        o.s.scale.set(o.k);
        o.trail.visible = false;
        continue;
      }
      const u = clamp01((way[c] - o.n * Q.lag) / (1 - (count[c] - 1) * Q.lag)), down = u ** Q.pow;
      o.s.visible = u < 1;
      if (u >= 1) {
        o.trail.visible = false;
        continue;
      }
      const q = clamp01((t - o.n * Q.line.lag) / Q.line.s), on = outBack(q, Q.line.over), wait = q * (1 - u) * Q.line.shiver * Math.sin(t * Q.line.hz + i), y = lerp(o.y0, this.foot - (tall * (o.n + 0.5)) / count[c], on);
      o.x = lerp(o.x0, COLS[c], on) + wait;
      o.y = lerp(y, end, down) - Q.up * bell(clamp01(u / Q.upTo));
      o.s.position.set(o.x, o.y);
      o.s.rotation = o.rot0 * (1 - on);
      o.s.scale.set(o.k * (1 - Q.thin * down), o.k * (1 + Q.long * down));
      this.drawn(o, -UP, Q.trail * down, F.trail.wide, F.trail.a * clamp01(down * 4)); // not-look: it comes with the speed
    }
    return over;
  }
  private flare(c: number, dt: number): void {
    const M = L.home, s = this.bursts[c], u = (this.struck[c] += dt) / M.s;
    s.visible = u < 1;
    if (u >= 1) return void (this.struck[c] = OFF);
    s.position.set(COLS[c], this.foot + M.y);
    s.scale.set(M.k * lerp(0.5, 1, outCubic(u * 2)));
    s.alpha = (1 - u) ** 2;
  }
  /** a share is in its reel: it strikes home */
  private home(c: number): void {
    const M = L.home, U = L.wipe.dust, x = COLS[c], y = this.foot + M.y;
    this.struck[c] = 0;
    this.glow(x, y, false);
    fly(this.h.sparks, M.spark, x, y, M.sparks);
    for (let i = scaled(M.dust); i > 0; i--) {
      this.h.sparks.add({ art: "rl_glow", x: x + (Math.random() - 0.5) * COLS[0], y, vx: (Math.random() - 0.5) * U.v[0], vy: -lerp(U.v[0], U.v[1], Math.random()), g: U.g, drag: U.drag, size: lerp(U.size[0], U.size[1], Math.random()), life: U.life, fade: U.fade, tint: SHARE[c] });
    }
  }
}

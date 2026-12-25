// The climax of «Тапай, заводи»: the watch, wound to the top, strikes twelve and opens its dial, and the whole screen goes down into it as into a black hole (windHole.ts), cards and rubies with it, and we
// after it: through the dial, down the clockwork as down a tunnel. At its end the theatre comes back, unwinds and is slammed into its place, and there all of the watch bursts: numerals, hands, gears, rubies and
// cards scatter over the reels and bounce off their edges, time all but stands, and then all of it is drawn down into the four reels, a share into each, and each reel strikes home as its share falls in. Everything is made in the constructor; every piece is moved by `step` alone.
import { Container, type Sprite } from "pixi.js";
import type { ArtName } from "../../design/art";
import { reelsLook } from "../../design/parts/reels";
import { finaleLook as L } from "../../design/parts/reelsFinale";
import { gearsLook } from "../../design/parts/reelsGears";
import { watchLook } from "../../design/parts/reelsWatch";
import { approach, bell, clamp01, inCubic, lerp, outBack, outCubic, outQuad, ring, smooth, TAU } from "../../fx/curves";
import { Flickers } from "../../fx/flicker";
import { type Emitter, fly, scaled } from "../../fx/particles";
import { blink } from "./parts";
import { Hole } from "./windHole";
import { type Body, scatter } from "./windScatter";
import type { Watch } from "./windWatch";
import type { WindWords } from "./windWords";
import type { Works } from "./windWorks";

const F = L.fly, H = L.hang, D = L.dent, Q = L.fall, G = L.swallow, X = L.strike, P = L.parts, T = L.tints, COLS = reelsLook.cols, ALL = COLS.length, UP = -TAU / 4, TWELVE = P.numerals.length;
const OFF = -1;
/** a light of each reel's share */
const SHARE = [T.gold, T.ruby, T.royal, T.amber] as const;

export interface FinaleHost {
  watch: Watch; works: Works; words: WindWords; sparks: Emitter;
  /** what the taps have thrown out of the watch: it flies on over the mouth */
  coins: Emitter;
  shake: (y: number, s: number) => void; quake: (a: number) => void;
  /** what only shines on the reels, and the dark under the watch: they are not taken with the screen */
  glare: readonly Container[];
  /** it breaks open: the flash of the field, the light up the bars, the blow in the eye */
  burst: () => void;
}

interface Piece extends Body {
  s: Sprite; trail: Sprite; k: number; w: number; /** it is drawn in first: the how manieth, or -1 */ far: number; /** s since an edge struck it */ hit: number;
  /** the fall: into which reel, the how manieth from below, from where */ reel: number; n: number; x0: number; y0: number; rot0: number;
}
interface Dent { s: Sprite; t: number; up: boolean }

export class Finale {
  /** under the watch and its words, over the reels; what shines; what shines behind the pieces (WindFx puts it under them) */
  readonly body = new Flickers({ label: "windFinale" });
  readonly lights = new Flickers({ label: "windFinaleLights" });
  readonly trails = new Flickers({ label: "windFinaleTrails" });
  /** the dial that swallows the screen */
  readonly hole: Hole;
  /** s: since the last tap, since time was let go, since it burst */
  private rung = OFF;
  private t = OFF;
  private open = OFF;
  private falls = false;
  /** the middle of the watch; its size; how much bigger the taps have made it */
  private x = 0;
  private y = 0;
  private fit = 1;
  private more = 0;
  /** the field's top and the console's edge: what flies bounces off them and off the sides */
  private top = 0;
  private foot = 0;
  private readonly all: Piece[] = [];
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
  private dentAt = 0;
  /** of each reel: s until it strikes, how much of its share's way is done, how many are in it */
  private readonly left = new Float32Array(ALL);
  private readonly way = new Float32Array(ALL);
  private readonly count = new Uint8Array(ALL);
  /** s since its share was lined up over it */
  private readonly lined = new Float32Array(ALL);

  constructor(private readonly h: FinaleHost) {
    this.hole = new Hole(h.works);
    for (let i = 0; i < G.beams.n; i++) this.beams.push(this.tail(SHARE[i % 3])); // not-look: gold, ruby, sapphire
    this.shafts = SHARE.map((c) => this.tail(c));
    let far = 0;
    const many = TWELVE + Math.min(P.things.length, scaled(P.things.length));
    for (let i = 0; i < many; i++) {
      const numeral = i < TWELVE, o = numeral ? null : P.things[i - TWELVE], art = o ? o.art : P.numerals[i], k = o ? o.k : P.numeralK;
      const s = blink(art), trail = this.tail(numeral ? T.gold : T.amber);
      this.body.addChild(s);
      this.all.push({ s, trail, k, w: o ? o.w : (i % 4) / 12, far: o?.far ? far++ : -1, r: Math.min(s.texture.width, s.texture.height) * k * F.r, x: 0, y: 0, vx: 0, vy: 0, rot: 0, spin: 0, nx: 0, ny: 0, blow: 0, hit: 1, reel: 0, n: 0, x0: 0, y0: 0, rot0: 0 }); // not-look: no numeral flies like its neighbour
      if (i % H.shine.every === 0) this.shines.push(this.light("rl_twinkle", T.pale, this.lights));
    }
    for (let i = 0; i < TWELVE; i++) this.nums.push(this.light("rl_twinkle", T.pale, this.lights));
    for (let i = 0; i < D.n; i++) this.dents.push({ s: this.light("rl_glow", i % 2 ? T.gold : T.amber, this.lights), t: OFF, up: false });
    this.bursts = SHARE.map((c) => this.light("rl_vd_burst", c === T.royal ? T.pale : c, this.lights));
    this.fresh();
  }
  private light(name: ArtName, tint: number, to: Container): Sprite {
    const s = blink(name);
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
  /** it plays: from the first breath on, not while the clock strikes */
  get on(): boolean {
    return this.t >= 0;
  }
  place(x: number, y: number, fit: number, top: number, foot: number): void {
    this.x = x;
    this.y = y;
    this.fit = fit;
    this.top = top;
    this.foot = foot;
    this.hole.place();
  }
  /** nothing of the last one is left */
  fresh(): void {
    this.rung = this.t = this.open = OFF;
    this.falls = false;
    this.more = 0;
    this.hole.off();
    const { hands } = this.h.watch;
    // the flight before has left them in the dark at the end of the tunnel
    hands.body.visible = hands.gold.visible = this.trails.visible = this.lights.visible = true;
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
  /** a tap while it runs: the watch grows with it, what flies is thrown away from the finger */
  tap(x: number, y: number): void {
    if (this.open < 0) return void (this.more += G.tap);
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
  step(dt: number, /** how far it is wound; how much of the time still runs */ level: number, flow: number): boolean {
    if (this.rung >= 0) this.ring(dt);
    if (this.t < 0) {
      this.lure(dt * flow, this.h.watch.stands ? smooth(G.beams.early[0], G.beams.early[1], level) : 0);
      return false;
    }
    this.t += dt;
    if (this.open < 0) {
      this.swallow(dt);
      if (this.t < G.s) return false;
      this.break();
    }
    const was = this.open, began = this.falls && !this.fell;
    this.fell = this.falls;
    this.open += dt;
    if (was < L.burst.sayAt && this.open >= L.burst.sayAt && !this.falls) this.h.words.peak();
    this.shock();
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
  /** The screen goes into the dial, and we after it, through the clockwork and out of it. */
  private swallow(dt: number): void {
    const { hole, t } = this, { watch } = this.h, V = G.dive, u = clamp01((t - G.pull[0]) / (G.pull[1] - G.pull[0])), drunk = u * u, dive = clamp01((t - V.at) / V.s), gone = dive >= 1;
    // the frame that takes the screen draws it twice: all that only shines waits for the next one
    const takes = !hole.on && t >= G.take, again = hole.on && !this.shot && t >= G.out.at, dark = takes || again;
    this.trails.visible = this.lights.visible = !dark;
    if (takes) {
      // the dial opens: what the hand has left behind it on the enamel is gone
      watch.hands.gold.visible = this.shot = false;
      hole.take([this.trails, watch.body, watch.lights, this.lights], watch.hands.body, [this.body, this.h.coins], this.h.glare);
    }
    if (again) {
      this.shot = true;
      hole.again(this.h.glare);
    }
    // together for a moment, then greater and greater; it swells as the last of the screen goes down, draws itself together and comes over us
    const back = V.back * smooth(0, V.till, dive), over = clamp01((dive - V.till) / (1 - V.till)) ** V.pow;
    const size = this.fit * (1 - G.breath * bell(t / G.open[0] / 2) * (1 - u) + (G.grow + this.more) * drunk + G.throb.k * u * Math.sin(t * TAU * G.throb.hz) * (1 - dive) + G.gulp.k * bell((t - G.gulp.at) / G.gulp.s) - back) * V.to ** over; // not-look: the breath is over as the dial opens
    // its own step has just set its size
    watch.body.scale.set(size);
    watch.lights.scale.set(size);
    watch.body.visible = !gone;
    watch.lights.visible = !dark && dive < V.till;
    watch.hands.body.visible = !gone;
    if (!hole.on) return;
    const A = G.chain, up = (t - A.at) / A.s;
    watch.hang(up < 1 ? this.top - A.up * clamp01(up) : -Infinity);
    const { pull, run, way } = hole, E = G.ember, Z = G.flight, O = G.out;
    // its hands go down before us
    hole.aim(this.x, this.y, gone ? this.fit : size, this.fit, watchLook.window.hole, gone ? 0 : 1 - smooth(0, V.hands, dive), V.spin * dive * dive);
    if (gone) hole.through();
    else pull[1] = outBack(clamp01((t - G.open[0]) / (G.open[1] - G.open[0])), 1); // not-look: a little past its rim
    this.gulp(t);
    const out = clamp01((t - O.at) / O.s), flies = smooth(Z.from, Z.to, t) * (1 - smooth(O.at + O.s / 2, G.s, t)); // not-look: it is over as the theatre stands
    // in it is wound up more and more; out it comes from far away, unwound to the last
    pull[0] = again || this.shot ? O.from * (1 - out) ** O.pow : u ** G.pow;
    pull[3] = this.shot ? 1 - clamp01((t - O.at) / O.inS) : u < 1 ? 0 : 1;
    run[1] = 1 + this.land(t);
    run[2] = this.shot ? 1 : 0;
    run[3] = t;
    way[0] = Z.bend * flies * Math.sin((t - Z.from) * TAU * Z.hz[0]);
    way[1] = Z.bend * flies * Math.sin((t - Z.from) * TAU * Z.hz[1]);
    way[2] = flies;
    way[3] = E.k * smooth(E.at, E.at + E.s, t) * (1 - smooth(O.at + O.inS, O.at + O.inS + E.outS, t));
    const fast = u * u, in_ = lerp(G.run[0], G.run[1], fast) * (1 - smooth(G.gulp.at, V.at + V.s * V.till, t)), past = lerp(Z.v, Z.last, out) * smooth(V.at + (V.s * V.till) / 2, Z.to, t); // not-look: it stands still as the watch draws itself together
    this.h.works.fall(dt, in_ - past, G.wind * (this.shot ? (1 - out) ** 2 : fast), smooth(G.pull[0], G.pull[0] + G.lit, t)); // not-look: wound up no more as the theatre stands
    if (dive < V.till) this.stream(t, u, 1 - smooth(G.gulp.at, V.at, t));
    else this.rays(t, smooth(V.at + V.s * V.till, Z.to, t) * (1 - out)); // not-look: they are gone as the theatre stands
    this.drawn(t);
  }
  /** the page was taken again; the last of the screen is down */
  private shot = false;
  private gulped = false;
  /** the last of the screen goes over the rim with a snap of light, and all shakes */
  private gulp(t: number): void {
    const U = G.gulp, q = (t - U.at) / U.s;
    this.hole.run[0] = q > 0 ? Math.max(0, 1 - q / 2) ** 2 : 0; // not-look: it burns on a little longer than the swell
    if (q <= 0) this.gulped = false;
    if (q <= 0 || this.gulped) return;
    this.gulped = true;
    this.h.quake(U.quake);
    this.h.shake(U.y, U.shakeS);
  }
  /** the theatre swings nearer than its place and is slammed back into it: how much bigger it is */
  private land(t: number): number {
    const D = G.land, q = clamp01((t - G.s + D.s) / D.s);
    return D.k * (q < D.up ? outQuad(q / D.up) : 1 - inCubic((q - D.up) / (1 - D.up)));
  }
  /** as we fly the light runs out past us */
  private rays(t: number, a: number): void {
    const B = G.beams, U = B.out;
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i], q = (t * U.rate * (0.7 + (i % 5) / 8) + i * 0.618) % 1, r = lerp(U.from, B.from, q * q), way = i * 2.4 + 0.3 * q; // not-look: no two alike; the golden angle: to all sides
      b.visible = a > 0;
      b.position.set(this.x + Math.cos(way) * r, this.y + Math.sin(way) * r);
      b.rotation = way;
      b.scale.set(lerp(B.long[0], B.long[1], q), lerp(B.wide[1], B.wide[0], q));
      b.alpha = a * U.a * Math.min(1, q * 4); // not-look: it comes out of nothing
    }
  }
  /** near the top the watch begins to draw light in */
  private lure(dt: number, k: number): void {
    this.called = approach(this.called, k, 1 / G.breath, dt);
    if (this.called > 0.01) this.stream((this.clock += dt * lerp(0.5, 1, k)), this.called, this.called * G.beams.soft); // not-look: as good as out; quicker with every tap
    else if (this.beams[0].visible) for (const b of this.beams) b.visible = false;
  }
  private called = 0;
  private clock = 0;
  /** light runs in from all sides, winding round the watch */
  private stream(t: number, u: number, a: number): void {
    const B = G.beams;
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i], q = (t * B.rate * (0.7 + (i % 5) / 8) + i * 0.618) % 1, r = lerp(B.from, B.to, q ** 1.6), way = i * 2.4 + B.wind * q * q; // not-look: no two alike; the golden angle: to all sides
      b.visible = a > 0;
      b.position.set(this.x + Math.cos(way) * r, this.y + Math.sin(way) * r);
      b.rotation = way + Math.PI - 0.9 * q; // not-look: along its way
      b.scale.set(lerp(B.long[0], B.long[1], q * u), lerp(B.wide[0], B.wide[1], q));
      b.alpha = a * B.a * Math.min(1, q * 4) * u; // not-look: it comes out of nothing
    }
  }
  /** cards and rubies fall in along a spiral */
  private drawn(t: number): void {
    const D = G.things;
    for (let i = 0; i < this.all.length; i++) {
      const o = this.all[i], q = (t - D.at - o.far * D.lag) / D.s, u = q ** D.pow, a = o.far * 2.4 + D.wind * u, r = D.from * (1 - u); // not-look: the golden angle: from all sides
      o.s.visible = o.far >= 0 && q > 0 && q < 1;
      if (!o.s.visible) continue;
      o.s.position.set(this.x + Math.cos(a) * r, this.y + Math.sin(a) * r);
      o.s.rotation = a + 6 * u; // not-look: it tumbles
      o.s.scale.set(o.k * lerp(D.k[0], D.k[1], u));
    }
  }
  /** it bursts */
  private break(): void {
    const { h, x, y } = this;
    this.open = 0;
    this.fell = false;
    for (let i = 0; i < this.all.length; i++) {
      const o = this.all[i], numeral = i < TWELVE, at = numeral ? h.watch.numeral(i) : P.things[i - TWELVE].at, wild = (Math.random() - 0.5) * 2 * F.wild;
      const a = (at ? Math.atan2(at.y, at.x) : i * 2.4) + wild, v = lerp(F.v[0], F.v[1], o.w) * (0.85 + 0.3 * Math.random()); // not-look: the golden angle: to all sides; not one like another
      o.x = x + Math.cos(a) * F.core;
      o.y = y + Math.sin(a) * F.core;
      o.vx = Math.cos(a) * v;
      o.vy = Math.sin(a) * v - F.lift;
      o.rot = at ? 0 : a;
      o.spin = (i % 2 ? 1 : -1) * lerp(F.spin[0], F.spin[1], o.w) * (0.5 + Math.random() / 2); // not-look: the same
      o.hit = 1;
      o.s.visible = o.trail.visible = true;
    }
    for (const b of this.beams) b.visible = false;
    this.hole.off();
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
    heart.scale.set(B.heart * lerp(1, 1.6, u)); // not-look: it runs out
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
      this.tailed(o, Math.atan2(o.vy, o.vx), R.long * q, R.wide * (0.5 + o.w), R.a * q);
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
  private tailed(o: Piece, a: number, long: number, wide: number, alpha: number): void {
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
      this.tailed(o, -UP, Q.trail * down, F.trail.wide, F.trail.a * clamp01(down * 4)); // not-look: it comes with the speed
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
    const M = L.home, U = M.gold, x = COLS[c], y = this.foot + M.y;
    this.struck[c] = 0;
    this.glow(x, y, false);
    fly(this.h.sparks, M.spark, x, y, M.sparks);
    for (let i = scaled(M.dust); i > 0; i--) {
      this.h.sparks.add({ art: "rl_glow", x: x + (Math.random() - 0.5) * COLS[0], y, vx: (Math.random() - 0.5) * U.v[0], vy: -lerp(U.v[0], U.v[1], Math.random()), g: U.g, drag: U.drag, size: lerp(U.size[0], U.size[1], Math.random()), life: U.life, fade: U.fade, tint: SHARE[c] });
    }
  }
}

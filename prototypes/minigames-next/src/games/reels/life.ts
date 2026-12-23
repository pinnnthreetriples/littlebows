// How the theatre lives while nobody spins: the light runs over the gold, one symbol after another stirs, stars flash on the gems, the emerald
// breathes, dust hangs in the stage light. Everything is a function of time on sprites made ahead; the moment a spin starts the symbols stand
// as they stood (`hush`), only the light of the stage and its dust go on.
import { Container, type Sprite } from "pixi.js";
import { ONE, reelsLook } from "../../design/parts/reels";
import { fieldLook, lifeLook } from "../../design/parts/reelsField";
import { bell, clamp01, lerp, outCubic, TAU } from "../../fx/curves";
import { scaled } from "../../fx/particles";
import type { Bird } from "./bird";
import type { Columns } from "./columns";
import { beam, type Cut } from "./cut";
import type { Desk } from "./desk";
import { type Drum, seen } from "./field";
import { Glint } from "./glint";
import type { Marquee } from "./marquee";
import { middle, part, spr } from "./parts";
import { Puppet, stirs } from "./puppet";
import type { Cell, Reel } from "./reel";
import { theme } from "./theme";
import { shock } from "./win/ring";
import type { Wind } from "./wind";

const R = reelsLook, L = lifeLook, D = R.console, ROWS = 4, PLACES = ROWS * ROWS;
interface Star { s: Sprite; t: number; size: number; turn: number }
interface Mote { s: Sprite; /** a small star, not dust */ spark: boolean; size: number; x: number; at: number; fall: number; phase: number }

interface LifeHost { reels: readonly Reel[]; drums: readonly Drum[]; columns: Columns; bulbs: readonly Sprite[]; marquee: Marquee; desk: Desk; wind: Wind; birds: Bird[]; /** something stands before the reels: a video, the discount, a big win */ covered: () => boolean }

export class Life {
  /** the stage's light and its dust, under the arch; the light on the symbols and the stars, over everything */
  readonly air = new Container({ label: "air" });
  readonly shine = new Container({ label: "lifeShine" });
  readonly glint = new Glint(PLACES + 2 + fieldLook.column.most);
  private readonly stars: Star[];
  /** what stirs now: the picture that stands in for its symbol, the symbol's cell; the petal of a rose */
  private readonly puppet = new Puppet(spr("rl_s_seven"));
  private actor: Cell | null = null;
  private readonly petal = spr("rl_w_petal");
  private readonly beams: Cut[];
  private readonly motes: Mote[];
  private readonly breath: Sprite;
  private readonly spot = { x: 0, y: 0 };
  /** the ring that runs out of the emerald; the emerald's own picture */
  private readonly call = middle(shock(), D.gem.x, D.gem.y);
  private readonly stone: Container;
  private top = 0;
  private tall = 1;
  private deskY = 0;
  private clock = 0;
  /** s of the emerald's heart; how much it calls, 0..1 */
  private pulse = 0;
  private eager = 0;
  /** seconds the reels have stood; how many runs of the light there were, how many have stirred since the last; when the next star flashes */
  private rest = 0;
  /** how long it is to the first run: the way in is answered at once, a loss is left alone */
  private first: number = L.sweep.enter;
  /** when the light was last seen, when it last began; the heart's beat now, the one the last ring left with, whether this one has a ring */
  private swept = 0;
  private ran = 0;
  private turn = 0;
  private rang = -1;
  private rings = false;
  private runs = 0;
  private acts = 0;
  private star = 0;
  /** where the last one stirred, and what it was */
  private last = -1;
  private kind = "";
  private still = false;
  constructor(private readonly host: LifeHost) {
    const H = L.haze, M = L.mote, T = L.star;
    this.beams = H.x.map((x, i) => {
      const s = beam();
      s.position.set(x, H.y);
      s.tint = theme.haze.tints[i];
      return s;
    });
    this.motes = Array.from({ length: scaled(M.n) }, (_, i) => {
      const spark = i % M.spark.each === 0, K = spark ? M.spark : M, size = lerp(K.sizeMin, K.sizeMax, Math.random()), s = spr(spark ? "rl_twinkle" : "rl_glow", 0, 0, size);
      s.tint = spark ? M.spark.tint : theme.mote.tint;
      return { s, spark, size, x: Math.random() * R.stage.w, at: Math.random(), fall: 1 / lerp(M.sMin, M.sMax, Math.random()), phase: Math.random() * TAU };
    });
    this.air.addChild(...this.beams, ...this.motes.map((m) => m.s));
    this.stars = Array.from({ length: T.n }, () => {
      const s = spr("rl_twinkle");
      s.tint = T.tint;
      s.visible = false;
      return { s, t: 0, size: 1, turn: 0 };
    });
    this.shine.addChild(...this.stars.map((s) => s.s), this.glint);
    for (const s of [...this.air.children, ...this.shine.children]) s.blendMode = "add";
    this.shine.eventMode = this.air.eventMode = "none";
    this.petal.visible = false;
    this.breath = spr("rl_glow", D.gem.x, D.gem.y, L.gem.k);
    this.breath.tint = L.gem.tint;
    this.breath.blendMode = "add";
    this.call.tint = L.gem.ring.tint;
    this.call.blendMode = "add";
    this.call.visible = false;
    this.stone = host.desk.gem.children[0];
    host.desk.lights.addChildAt(this.breath, 0);
    host.desk.lights.addChildAt(this.call, 1);
  }
  place(top: number, low: number, deskY: number): void {
    this.top = top;
    this.tall = low - top;
    this.deskY = deskY;
    for (let i = 0; i < this.beams.length; i++) this.beams[i].scale.set(L.haze.k[i], ((low - L.haze.y) * L.haze.tall) / this.beams[i].texture.height);
  }
  /** a spin starts, or a win is shown: the symbols stand as they stood, at once */
  hush(): void {
    this.first = L.sweep.first;
    this.ran = this.swept = this.rest = this.star = this.runs = this.acts = 0;
    this.glint.stop();
    this.home();
    for (const s of this.stars) s.s.visible = false;
  }
  private home(): void {
    if (!this.actor) return;
    this.actor.sit(this.puppet);
    if (this.petal.visible) this.actor.removeChild(this.petal);
    this.actor = null;
    this.puppet.visible = this.petal.visible = false;
  }
  /** `calm`: nothing decisive moves and no win stands on the reels */
  step(dt: number, calm: boolean): void {
    this.clock += dt;
    const to = this.host.covered() ? 0 : 1;
    if (this.air.alpha !== to) this.air.alpha += Math.sign(to - this.air.alpha) * Math.min(Math.abs(to - this.air.alpha), dt * L.haze.rate);
    this.air.visible = this.air.alpha > 0;
    this.light();
    this.beckon(dt, calm);
    this.dust(dt);
    this.host.wind.creep(L.ring * dt);
    if (!calm) {
      if (this.still) this.hush();
      this.still = false;
      return;
    }
    this.still = true;
    this.rest += dt;
    this.glint.step(dt);
    if (this.glint.visible) this.swept = this.rest;
    if (this.actor) {
      if (this.puppet.step(dt)) this.home();
      else {
        this.actor.throws(this.puppet.cast);
        if (this.petal.visible) this.fall(this.actor);
      }
    }
    this.flicker(dt);
    const since = this.rest - this.ran;
    // the light waits for the ring of the emerald
    if (since > (this.runs ? L.sweep.every : this.first) && !this.call.visible) {
      this.runs++;
      this.ran = this.rest;
      this.acts = 0;
      this.run();
    } else if (this.runs && this.acts < L.act.at.length && since > L.act.at[this.acts] && !this.moves()) {
      this.acts++;
      this.stir();
    }
  }
  private light(): void {
    const H = L.haze, t = this.clock, bulbs = this.host.bulbs;
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i];
      b.rotation = H.lean[i] + H.sway * Math.sin(t * H.hz + i * 2);
      b.alpha = theme.haze.a * (1 - H.breath * (0.5 + 0.5 * Math.sin(t * H.breathHz + i * 2))) * (1 - H.lamps + (H.lamps * (bulbs[2 * i].alpha + bulbs[2 * i + 1].alpha)) / 2);
    }
  }
  /** «press me»: the heart of the emerald, as much of it as the reels are at rest */
  private beckon(dt: number, calm: boolean): void {
    const G = L.gem, Q = G.ring, { call } = this, { calls } = this.host.desk;
    // no tickets: there is nothing to press for
    if (!calls) calm = false;
    this.eager = clamp01(this.eager + (calm ? dt : -dt * 4)); // not-look: a spin starts, it is calm at once
    // a new heart begins with the rest
    this.pulse = calm ? this.pulse + dt : 0;
    const u = (this.pulse / G.s) % 1, one = Math.exp(-(((u - G.beat[0]) / G.soft) ** 2) * 4), two = G.second * Math.exp(-(((u - G.beat[1]) / G.soft) ** 2) * 4), k = Math.max(one, two) * this.eager;
    this.breath.alpha = calls ? lerp(G.low, G.high, k) : 0;
    this.stone.scale.set(ONE.x + G.swell * k);
    const r = (this.pulse - G.s * Q.at) / Q.s, turn = Math.floor(this.pulse / G.s), v = r - (turn * G.s) / Q.s;
    if (!calm) this.rang = -1; // not-look: the first one comes a beat sooner
    if (turn !== this.turn) {
      this.turn = turn;
      this.rings = turn - this.rang >= Q.every && !this.glint.visible && this.rest - this.swept > Q.after;
      if (this.rings) this.rang = turn;
    }
    call.visible = calm && this.rings && v > 0 && v < 1;
    if (calm) this.host.desk.arrow.rotation = call.visible ? G.nudge.turn * Math.sin(v * TAU * G.nudge.waves) * (1 - v) ** 2 : 0;
    if (!call.visible) return;
    call.scale.set(lerp(Q.from, Q.to, outCubic(v)));
    call.alpha = Q.a * (1 - v) ** 2;
  }
  private dust(dt: number): void {
    const M = L.mote;
    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i];
      m.at = (m.at + dt * m.fall) % 1;
      m.s.position.set(m.x + M.drift * Math.sin(this.clock * M.driftHz + m.phase), this.top + (M.from + M.fall * m.at) * this.tall);
      const lit = 0.5 + 0.5 * Math.sin(this.clock * M.blink + m.phase);
      if (m.spark) {
        const k = bell(m.at) * lit ** M.spark.sharp;
        m.s.alpha = M.spark.a * k;
        m.s.scale.set(m.size * k);
        m.s.rotation = M.spark.turn * Math.sin(this.clock * M.blink + m.phase);
      } else m.s.alpha = theme.mote.a * bell(m.at) * lit;
    }
  }
  /** the light runs over the arch and its lamps, down the columns, over the symbols, last over the emerald */
  private run(): void {
    // where each will stand: on the way in the drums still drop into their places
    const S = L.sweep, g = this.glint, cell = (this.deskY + D.over - this.top) / ROWS;
    g.begin();
    if (this.runs % S.symbols === 1) for (let i = 0; i < PLACES; i++) { // not-look: the first one and on
      const col = i % ROWS, row = Math.floor(i / ROWS), c = this.host.reels[col].row(row);
      c.perch(this.host.birds);
      if (c.pic.visible) g.add(c.pic.texture, c.x, this.top + (ROWS / 2 + seen(row + 0.5 - ROWS / 2)) * cell, c.curve.x * c.pic.scale.x, c.curve.y * c.pic.scale.y, S.start + (col + row) * S.lag, S.s);
    }
    const arch = part("rl_top");
    g.add(arch, arch.width / 2, arch.height / 2, ONE.x, ONE.y, 0, S.archS);
    this.host.marquee.sweep();
    this.host.columns.sweep(g, S.columns);
    g.add(part("rl_gem"), D.gem.x * D.k, this.deskY + D.gem.y * D.k, D.k, D.k, S.gemAt, S.gemS, S.gemA);
    g.run();
  }
  /** one of them still moves: the next waits for it */
  private moves(): boolean {
    return !!this.actor || (this.last >= 0 && !!this.at(this.last).bird?.busy);
  }
  private at(i: number): Cell {
    return this.host.reels[i % ROWS].row(Math.floor(i / ROWS));
  }
  /** a symbol stirs: neither a neighbour of the last one nor of its kind */
  private stir(): void {
    const from = Math.floor(Math.random() * PLACES), l = this.last;
    for (let n = 0; n < PLACES; n++) {
      const i = (from + n) % PLACES, c = this.at(i);
      if (c.id === this.kind || !c.pic.visible || (l >= 0 && Math.abs((i % ROWS) - (l % ROWS)) < 2 && Math.abs(Math.floor(i / ROWS) - Math.floor(l / ROWS)) < 2)) continue; // not-look: side by side, across a corner too
      if (c.id === "bird") {
        const b = c.wake(this.host.birds);
        if (!b) continue;
        b.twitch();
      } else {
        if (!stirs(c.id)) continue;
        this.puppet.play(c.id, c.pic);
        c.stir(this.puppet);
        this.actor = c;
        if (c.id === "rose") {
          c.addChild(this.petal);
          this.petal.visible = true;
          this.fall(c);
        }
      }
      this.last = i;
      this.kind = c.id;
      this.sparkle(c, true);
      return;
    }
  }
  /** the rose lets a petal go: it sways down under the glass and lies there a moment */
  private fall(c: Cell): void {
    const P = L.stir.rose.petal, t = this.puppet.age, u = clamp01((t - P.at) / P.s), k = c.pic.scale.x, w = c.pic.texture.width * k * c.curve.x, h = c.pic.texture.height * k * c.curve.y, sway = Math.sin(u * P.waves * TAU) * (1 - u * u);
    this.petal.position.set(w * (lerp(P.from[0], P.to[0], u) + P.sway * sway), h * lerp(P.from[1], P.to[1], u * (0.35 + 0.65 * u))); // not-look: it hangs in the air at first
    this.petal.rotation = P.turn * sway + u;
    this.petal.scale.set(P.k, P.k * lerp(1, 0.45, 0.5 - 0.5 * Math.cos(u * P.waves * TAU * 2))); // not-look: seen from its edge, it turns over
    this.petal.alpha = clamp01((t - P.at) / P.inS) * clamp01((L.stir.rose.s - t) / P.outS);
  }
  // ---- the stars ----
  private flicker(dt: number): void {
    const T = L.star;
    this.star += dt;
    if (this.star > T.every) {
      this.star = 0;
      const w = Math.random();
      if (w < T.crest) this.crest();
      else if (w < T.crest + T.arch) this.fixed();
      else {
        const i = Math.floor(Math.random() * PLACES);
        this.sparkle(this.host.reels[i % ROWS].row(Math.floor(i / ROWS)), false);
      }
    }
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      if (!s.s.visible) continue;
      s.t += dt;
      const u = clamp01(s.t / T.s), k = bell(u) * bell(u);
      s.s.scale.set(s.size * k);
      s.s.alpha = T.a * k;
      s.s.rotation = s.turn + T.turn * u;
      s.s.visible = u < 1;
    }
  }
  /** `late`: s until it comes */
  private flash(x: number, y: number, late = 0): void {
    const T = L.star;
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      if (s.s.visible) continue;
      s.t = -late;
      s.size = lerp(T.sizeMin, T.sizeMax, Math.random());
      s.turn = -T.turn / 2;
      s.s.position.set(x, y);
      s.s.scale.set(0);
      s.s.visible = true;
      return;
    }
  }
  private sparkle(c: Cell, first: boolean): void {
    const at = L.star.on[c.id];
    if (!at) return;
    const p = at[first ? 0 : Math.floor(Math.random() * at.length)], t = c.pic.texture, k = c.pic.scale.x, x = p[0] * t.width, y = p[1] * t.height;
    // the star of a key flashes as the lock gives: it has turned by then
    const K = L.stir.key, a = first && c.id === "key" ? K.turn : 0;
    this.flash(c.x + (x - y * a) * k * c.curve.x, c.y + (y + x * a) * k * c.curve.y, a ? K.s / 2 - L.star.s / 2 : 0); // not-look: half way through both
  }
  private crest(): void {
    const i = Math.floor(Math.random() * ROWS);
    if (Math.random() < L.star.joint) {
      this.host.columns.ruby(this.spot);
      return this.flash(this.spot.x, this.spot.y);
    }
    this.flash(R.cols[i], this.host.drums[i].ruby(1 + Math.floor(Math.random() * (ROWS - 1))));
  }
  private fixed(): void {
    const T = L.star, onDesk = Math.random() < T.deskShare, from = onDesk ? T.deskAt : T.archAt, p = from[Math.floor(Math.random() * from.length)];
    if (onDesk) this.flash(p[0] * D.k, this.deskY + p[1] * D.k);
    else this.flash(p[0], p[1]);
  }
}

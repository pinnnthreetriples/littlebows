// How the theatre lives while nobody spins: the light runs over the gold, one symbol after another stirs, stars flash on the gems, the emerald
// breathes, dust hangs in the stage light. Everything is a function of time on sprites made ahead; the moment a spin starts the symbols stand
// as they stood (`hush`), only the light of the stage and its dust go on.
import { Container, type Sprite } from "pixi.js";
import { ONE, reelsLook } from "../../design/parts/reels";
import { fieldLook, lifeLook } from "../../design/parts/reelsField";
import { revueLook } from "../../design/parts/reelsRevue";
import { bell, clamp01, lerp, outCubic, TAU } from "../../fx/curves";
import { scaled } from "../../fx/particles";
import { ArchRig } from "./archRig";
import { Calls } from "./calls";
import type { Columns } from "./columns";
import { beam, type Cut } from "./cut";
import type { Desk } from "./desk";
import { type Drum, seen } from "./field";
import { Glint } from "./glint";
import type { Marquee } from "./marquee";
import { blink, middle, part, spr } from "./parts";
import type { Cell, Reel } from "./reel";
import type { Counter } from "./counter";
import type { Lamps } from "./lamps";
import type { Magic } from "./magic";
import { type Emitter, fly } from "../../fx/particles";
import { Revue } from "./revue";
import { Rig } from "./rig";
import { theme } from "./theme";
import { Pose, restOf } from "./win/pose";
import { shock } from "./win/ring";
import type { Wind } from "./wind";

const R = reelsLook, L = lifeLook, D = R.console, ROWS = 4, PLACES = ROWS * ROWS;
interface Star { s: Sprite; t: number; size: number; turn: number }
interface Mote { s: Sprite; /** a small star, not dust */ spark: boolean; size: number; x: number; at: number; fall: number; phase: number }

/** one that stirs: what stands in for its picture, its cell, s since it began */
interface Stirring { rig: Rig; pose: Pose; cell: Cell | null; t: number; /** it does its trick */ bold: boolean }

interface LifeHost { arch: ArchRig; reels: readonly Reel[]; drums: readonly Drum[]; columns: Columns; bulbs: readonly Sprite[]; marquee: Marquee; desk: Desk; wind: Wind; counter: Counter; magic: Magic; lamps: Lamps; sparks: Emitter; quake: (units: number) => void; /** something stands before the reels: a video, the discount, a big win */ covered: () => boolean }

export class Life {
  /** the stage's light and its dust, under the arch; the light on the symbols and the stars, over everything */
  readonly air = new Container({ label: "air" });
  readonly shine = new Container({ label: "lifeShine" });
  readonly glint = new Glint(PLACES + 1 + ArchRig.shines + fieldLook.column.most);
  /** the theatre's own acts */
  readonly revue: Revue;
  private readonly stars: Star[];
  /** the symbols that stir now, three at the most by themselves, more in an act of several; when the next one will, s of rest; where the last ones were and what */
  private readonly stirring: Stirring[] = Array.from({ length: L.act.rigs }, () => ({ rig: new Rig(), pose: new Pose(), cell: null, t: 0, bold: false }));
  private next: number = L.act.first;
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
  /** s since a ring was let out of it, with an act or after a loss */
  private hail = Infinity;
  private runs = 0;
  private star = 0;
  /** where the last one stirred, and what the last ones were */
  private last = -1;
  private kind = "";
  private kind2 = "";
  /** a small move and a trick take turns */
  private trick = false;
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
      const s = blink("rl_twinkle");
      s.tint = T.tint;
      s.visible = false;
      return { s, t: 0, size: 1, turn: 0 };
    });
    this.revue = new Revue({ reels: host.reels, calls: new Calls(host.reels, (c, bold, wait) => this.act(c, bold, wait)), counter: host.counter, magic: host.magic, lamps: host.lamps, marquee: host.marquee, sparks: host.sparks, quake: host.quake, ring: () => this.toll(0), gem: (n) => fly(host.sparks, revueLook.magic.spit, D.gem.x * D.k, this.deskY + D.gem.y * D.k, n), star: (x, y, k) => this.flash(x, y, 0, k) });
    this.shine.addChild(...this.stars.map((s) => s.s), this.glint, this.revue.star);
    for (const s of [...this.air.children, ...this.shine.children]) s.blendMode = "add";
    this.shine.eventMode = this.air.eventMode = "none";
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
    this.revue.place(top);
    for (let i = 0; i < this.beams.length; i++) this.beams[i].scale.set(L.haze.k[i], ((low - L.haze.y) * L.haze.tall) / this.beams[i].texture.height);
  }
  /** a spin starts, or a win is shown: the symbols stand as they stood, at once */
  hush(): void {
    this.first = L.sweep.first;
    this.ran = this.swept = this.rest = this.star = this.runs = 0;
    this.next = L.act.first;
    this.hail = Infinity;
    this.glint.stop();
    this.revue.stop();
    this.home();
    for (const s of this.stars) s.s.visible = false;
  }
  /** nothing has come: one symbol takes it lightly and does its trick, the rest stand */
  shrugOff(): void {
    this.solo = L.act.solo;
  }
  /** the reels are back after a scene that stood before them: one does its trick at once, or they would stand dead */
  back(): void {
    this.solo = L.act.back;
  }
  /** all of it has come to stand for a new visit: the ruby beats twice, its light climbs both sides to the crown and runs down over everything, back to the ruby: «press me» */
  open(): void {
    this.first = L.sweep.enter;
    this.revue.early();
  }
  /** a ring leaves the ruby `wait` s from now, with an act of the theatre or as it asks «again?»; the heart's own one waits its turn */
  toll(wait: number): void {
    this.hail = -wait;
    this.rang = this.turn;
  }
  /** s until it does */
  private solo = Infinity;
  private home(): void {
    this.solo = Infinity;
    for (const s of this.stirring) this.sit(s);
  }
  private sit(s: Stirring): void {
    s.cell?.sit(s.rig);
    s.cell = null;
  }
  /** `calm`: nothing decisive moves and no win stands on the reels */
  step(dt: number, calm: boolean): void {
    this.clock += dt;
    if (this.solo !== Infinity && (this.solo -= dt) <= 0) {
      this.solo = Infinity;
      this.stir(true);
    }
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
      // the one that took a loss lightly goes on with its trick
      this.play(dt);
      return;
    }
    this.still = true;
    this.rest += dt;
    this.revue.step(dt);
    this.glint.step(dt);
    if (this.glint.visible) this.swept = this.rest;
    this.play(dt);
    this.flicker(dt);
    const since = this.rest - this.ran;
    // the light waits for the heart's own ring; the ring of an act sends it on its way
    if (since > (this.runs ? L.sweep.every : this.first) && (!this.call.visible || this.tolls)) {
      this.runs++;
      this.ran = this.rest;
      this.run();
    }
    // while the theatre acts the symbols watch
    if (this.rest > this.next && !this.revue.acts && this.stir()) this.next = this.rest + lerp(L.act.gapMin, L.act.gapMax, Math.random());
  }
  private play(dt: number): void {
    for (let i = 0; i < this.stirring.length; i++) {
      const s = this.stirring[i];
      if (!s.cell) continue;
      s.t += dt;
      if (s.t >= restOf(s.cell.id, s.bold).s) {
        this.sit(s);
        continue;
      }
      s.pose.stir(s.cell.id, Math.max(0, s.t), s.bold);
      s.rig.stand(s.pose, s.cell.pic.scale.x);
      const p = s.pose, wide = p.wide * Math.abs(p.kx);
      s.cell.throws(clamp01(1 + Math.min(0, p.my) / L.act.lift) * p.cast * clamp01(wide), wide, Math.abs(p.ky), p.my);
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
    const u = (this.pulse / G.s) % 1, one = Math.exp(-(((u - G.beat[0]) / G.soft) ** 2) * 4), two = G.second * Math.exp(-(((u - G.beat[1]) / G.soft) ** 2) * 4), k = Math.max(Math.max(one, two) * this.eager, this.revue.thump * revueLook.heart.k);
    this.breath.alpha = calls ? lerp(G.low, G.high, Math.min(1, k)) : 0;
    this.stone.scale.set(ONE.x + G.swell * k);
    // the fire in its heart beats with it
    this.host.desk.ruby.beat = calls ? k : 0;
    const r = (this.pulse - G.s * Q.at) / Q.s, turn = Math.floor(this.pulse / G.s), beat = r - (turn * G.s) / Q.s;
    if (!calm) this.rang = -1; // not-look: the first one comes a beat sooner
    if (turn !== this.turn) {
      this.turn = turn;
      this.rings = turn - this.rang >= Q.every && !this.glint.visible && this.rest - this.swept > Q.after;
      if (this.rings) this.rang = turn;
    }
    this.hail += dt;
    const own = this.tolls, v = own ? this.hail / Q.s : beat;
    call.visible = calls && (own || (calm && this.rings && v > 0 && v < 1));
    if (calm) this.host.desk.arrow.rotation = call.visible ? G.nudge.turn * Math.sin(v * TAU * G.nudge.waves) * (1 - v) ** 2 : 0;
    if (!call.visible) return;
    call.scale.set(lerp(Q.from, Q.to, outCubic(v)));
    call.alpha = Q.a * (1 - v) ** 2;
  }
  private get tolls(): boolean {
    return this.hail >= 0 && this.hail < L.gem.ring.s;
  }
  private dust(dt: number): void {
    const M = L.mote;
    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i];
      m.at = (m.at + dt * m.fall) % 1;
      m.s.position.set(m.x + M.drift * Math.sin(this.clock * M.driftHz + m.phase), this.top + (M.from + M.fall * m.at) * this.tall);
      const lit = 0.5 + 0.5 * Math.sin(this.clock * M.blink + m.phase);
      if (m.spark) {
        // nothing stands still over a reel that runs
        const over = this.host.reels[Math.max(0, Math.min(ROWS - 1, Math.floor((m.s.x / R.stage.w) * ROWS)))], k = bell(m.at) * lit ** M.spark.sharp * clamp01(1 - over.blur / M.spark.blur);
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
      if (c.pic.visible) g.add(c.pic.texture, c.x, this.top + (ROWS / 2 + seen(row + 0.5 - ROWS / 2)) * cell, c.curve.x * c.pic.scale.x, c.curve.y * c.pic.scale.y, S.start + (col + row) * S.lag, S.s);
    }
    this.host.arch.sheen(g, S.archS);
    this.host.marquee.sweep();
    this.host.columns.sweep(g, S.columns);
    g.add(part("rl_gem"), D.gem.x * D.k, this.deskY + D.gem.y * D.k, D.k, D.k, S.gemAt, S.gemS, S.gemA);
    g.run();
  }
  private at(i: number): Cell {
    return this.host.reels[i % ROWS].row(Math.floor(i / ROWS));
  }
  /** side by side with the place `n`, across a corner too */
  private beside(i: number, n: number): boolean {
    return n >= 0 && Math.abs((i % ROWS) - (n % ROWS)) < 2 && Math.abs(Math.floor(i / ROWS) - Math.floor(n / ROWS)) < 2; // not-look: neighbours
  }
  /** the light that runs over the symbols does not meet this one for so long */
  private dark(i: number, s: number): boolean {
    if (!this.glint.visible) return true;
    const S = L.sweep, on = S.start + ((i % ROWS) + Math.floor(i / ROWS)) * S.lag, t = this.rest - this.ran;
    return t + s < on || t > on + S.s;
  }
  /** A symbol stirs: not beside one that does or did last, nor of the kinds of the last two. Is there one? */
  private stir(solo = false): boolean {
    let busy = 0;
    for (const s of this.stirring) if (s.cell) busy++;
    if (busy >= L.act.most) return false;
    const from = Math.floor(Math.random() * PLACES);
    for (let n = 0; n < PLACES; n++) {
      const i = (from + n) % PLACES, c = this.at(i);
      if (c.id === this.kind || c.id === this.kind2 || !c.pic.visible || this.beside(i, this.last) || !this.dark(i, restOf(c.id, solo || !this.trick).s)) continue;
      // the last reel still rings
      if (solo && i % ROWS === ROWS - 1) continue;
      const bold = (this.trick = solo || !this.trick);
      this.act(c, bold);
      this.last = i;
      this.kind2 = this.kind;
      this.kind = c.id;
      return true;
    }
    return false;
  }
  /** this one does its small move or its trick (`bold`), `wait` s from now; false: every hand is full, or it is at it already */
  act(c: Cell, bold: boolean, wait = 0): boolean {
    let free: Stirring | null = null;
    for (const s of this.stirring) if (!s.cell) free = s;
    if (!free || !c.pic.visible) return false;
    free.cell = c;
    free.t = -wait;
    free.bold = bold;
    free.rig.dress(c.id);
    free.pose.stir(c.id, 0, bold);
    free.rig.stand(free.pose, c.pic.scale.x);
    c.stir(free.rig);
    this.sparkle(c, wait + restOf(c.id, bold).hit);
    return true;
  }
  // ---- the stars ----
  private flicker(dt: number): void {
    const T = L.star;
    this.star += dt;
    if (this.star > T.every) {
      this.star = 0;
      const w = Math.random();
      if (w < T.crest) this.gold();
      else if (w < T.crest + T.arch) this.fixed();
      else {
        const i = Math.floor(Math.random() * PLACES);
        this.sparkle(this.at(i));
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
  /** `late`: s until it comes; `k`: how much bigger than the others */
  private flash(x: number, y: number, late = 0, k = 1): void {
    const T = L.star;
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      if (s.s.visible) continue;
      s.t = -late;
      s.size = k * lerp(T.sizeMin, T.sizeMax, Math.random());
      s.turn = -T.turn / 2;
      s.s.position.set(x, y);
      s.s.scale.set(0);
      s.s.visible = true;
      return;
    }
  }
  /** a gem of the symbol flashes; `hit`: the first of them, as its act strikes */
  private sparkle(c: Cell, hit = 0): void {
    const at = L.star.on[c.id], p = at[hit ? 0 : Math.floor(Math.random() * at.length)], t = c.pic.texture, k = c.pic.scale.x;
    this.flash(c.x + p[0] * t.width * k * c.curve.x, c.y + p[1] * t.height * k * c.curve.y, hit);
  }
  private gold(): void {
    const i = Math.floor(Math.random() * ROWS);
    if (Math.random() < L.star.joint) {
      this.host.columns.stone(this.spot);
      return this.flash(this.spot.x, this.spot.y);
    }
    this.flash(R.cols[i], this.host.drums[i].stud(1 + Math.floor(Math.random() * (ROWS - 1))));
  }
  private fixed(): void {
    const T = L.star, onDesk = Math.random() < T.deskShare, from = onDesk ? T.deskAt : T.archAt, p = from[Math.floor(Math.random() * from.length)];
    if (onDesk) this.flash(p[0] * D.k, this.deskY + p[1] * D.k);
    else this.flash(p[0], p[1]);
  }
}

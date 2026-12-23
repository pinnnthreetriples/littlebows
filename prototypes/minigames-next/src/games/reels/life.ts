// How the theatre lives while nobody spins: the light runs over the gold, one symbol after another stirs, stars flash on the gems, the emerald
// breathes, dust hangs in the stage light. Everything is a function of time on sprites made ahead; the moment a spin starts the symbols stand
// as they stood (`hush`), only the light of the stage and its dust go on.
import { Container, type Sprite } from "pixi.js";
import { ONE, reelsLook } from "../../design/parts/reels";
import { lifeLook } from "../../design/parts/reelsField";
import { bell, clamp01, lerp, outCubic, TAU } from "../../fx/curves";
import { scaled } from "../../fx/particles";
import type { Bird } from "./bird";
import { beam, type Cut } from "./cut";
import type { Desk } from "./desk";
import type { Drum } from "./field";
import { Glint } from "./glint";
import { middle, part, spr } from "./parts";
import { Puppet, stirs } from "./puppet";
import type { Cell, Reel } from "./reel";
import { theme } from "./theme";
import { shock } from "./win/ring";
import type { Wind } from "./wind";

const R = reelsLook, L = lifeLook, D = R.console, ROWS = 4, PLACES = ROWS * ROWS;
interface Star { s: Sprite; t: number; size: number; turn: number }
interface Actor { p: Puppet; c: Cell | null }
interface Mote { s: Sprite; x: number; at: number; fall: number; phase: number }

interface LifeHost { reels: readonly Reel[]; drums: readonly Drum[]; desk: Desk; wind: Wind; birds: Bird[]; /** something stands before the reels: a video, the discount, a big win */ covered: () => boolean }

export class Life {
  /** the stage's light and its dust, under the arch; the light on the symbols and the stars, over everything */
  readonly air = new Container({ label: "air" });
  readonly shine = new Container({ label: "lifeShine" });
  readonly glint = new Glint(PLACES + 2);
  private readonly stars: Star[];
  private readonly actors: Actor[];
  private readonly beams: Cut[];
  private readonly motes: Mote[];
  private readonly breath: Sprite;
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
  private runs = 0;
  /** when the light first runs: soon as the player comes in, later after a spin */
  private first: number = L.sweep.enter;
  private acts = 0;
  private star = 0;
  private last = -1;
  private still = false;
  constructor(private readonly host: LifeHost) {
    const H = L.haze, M = L.mote, T = L.star;
    this.beams = H.x.map((x, i) => {
      const s = beam();
      s.position.set(x, H.y);
      s.tint = theme.haze.tints[i];
      return s;
    });
    this.motes = Array.from({ length: scaled(M.n) }, () => {
      const s = spr("rl_glow", 0, 0, lerp(M.sizeMin, M.sizeMax, Math.random()));
      s.tint = theme.mote.tint;
      return { s, x: Math.random() * R.stage.w, at: Math.random(), fall: 1 / lerp(M.sMin, M.sMax, Math.random()), phase: Math.random() * TAU };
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
    this.actors = Array.from({ length: L.act.most }, () => ({ p: new Puppet(spr("rl_s_seven")), c: null }));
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
    this.rest = this.star = this.runs = this.acts = 0;
    this.first = L.sweep.first;
    this.glint.stop();
    for (const a of this.actors) if (a.c) this.home(a);
    for (const s of this.stars) s.s.visible = false;
  }
  private home(a: Actor): void {
    a.c?.sit(a.p);
    a.c = null;
    a.p.visible = false;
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
    for (const a of this.actors) {
      if (!a.c) continue;
      if (a.p.step(dt)) this.home(a);
      else a.c.throws(a.p.cast);
    }
    this.flicker(dt);
    const since = this.rest - this.first - (this.runs - 1) * L.sweep.every;
    if (since > L.sweep.every) {
      this.runs++;
      this.acts = 0;
      this.run();
    } else if (this.runs && this.acts < L.act.at.length && since > L.act.at[this.acts]) {
      this.acts++;
      this.stir();
    }
  }
  private light(): void {
    const H = L.haze, t = this.clock;
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i];
      b.rotation = H.lean[i] + H.sway * Math.sin(t * H.hz + i * 2);
      b.alpha = theme.haze.a * (1 - H.breath * (0.5 + 0.5 * Math.sin(t * H.breathHz + i * 2)));
    }
  }
  /** «press me»: the heart of the emerald, as much of it as the reels are at rest */
  private beckon(dt: number, calm: boolean): void {
    const G = L.gem, Q = G.ring, { call } = this;
    this.eager = clamp01(this.eager + (calm ? dt : -dt * 4)); // not-look: a spin starts, it is calm at once
    // a new heart begins with the rest
    this.pulse = calm ? this.pulse + dt : 0;
    const u = (this.pulse / G.s) % 1, one = Math.exp(-(((u - G.beat[0]) / G.soft) ** 2) * 4), two = G.second * Math.exp(-(((u - G.beat[1]) / G.soft) ** 2) * 4), k = Math.max(one, two) * this.eager;
    this.breath.alpha = lerp(G.low, G.high, k);
    this.stone.scale.set(ONE.x + G.swell * k);
    const r = (this.pulse - G.s * Q.at) / Q.s, turn = Math.floor(this.pulse / G.s), v = r - (turn * G.s) / Q.s;
    call.visible = calm && turn % Q.every === Q.every - 1 && v > 0 && v < 1;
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
      m.s.alpha = theme.mote.a * bell(m.at) * (0.5 + 0.5 * Math.sin(this.clock * M.blink + m.phase));
    }
  }
  /** the light runs over the arch, the symbols, the emerald */
  private run(): void {
    const S = L.sweep, g = this.glint;
    g.begin();
    for (let i = 0; i < PLACES; i++) {
      const col = i % ROWS, row = Math.floor(i / ROWS), c = this.host.reels[col].row(row);
      c.perch(this.host.birds);
      if (c.pic.visible) g.add(c.pic.texture, c.x, c.y, c.curve.x * c.pic.scale.x, c.curve.y * c.pic.scale.y, S.start + (col + row) * S.lag, S.s);
    }
    const arch = part("rl_top");
    g.add(arch, arch.width / 2, arch.height / 2, ONE.x, ONE.y, 0, S.archS);
    g.add(part("rl_gem"), D.gem.x * D.k, this.deskY + D.gem.y * D.k, D.k, D.k, S.gemAt, S.gemS, S.gemA);
    g.run();
  }
  /** one of the middle rows' symbols stirs; never the same place twice running */
  private stir(): void {
    const from = Math.floor(Math.random() * PLACES);
    for (let n = 0; n < PLACES; n++) {
      const i = (from + n) % PLACES, c = this.host.reels[i % ROWS].row(Math.floor(i / ROWS));
      if (i === this.last || c.bird?.busy || !c.pic.visible) continue;
      if (c.id === "bird") {
        const b = c.wake(this.host.birds);
        if (!b) continue;
        b.twitch();
      } else {
        const a = this.free();
        if (!a || !stirs(c.id)) continue;
        a.p.play(c.id, c.pic);
        c.stir(a.p);
        a.c = c;
      }
      this.last = i;
      this.sparkle(c, true);
      return;
    }
  }
  private free(): Actor | null {
    for (let i = 0; i < this.actors.length; i++) if (!this.actors[i].c) return this.actors[i];
    return null;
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
  private flash(x: number, y: number): void {
    const T = L.star;
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      if (s.s.visible) continue;
      s.t = 0;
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
    const p = at[first ? 0 : Math.floor(Math.random() * at.length)], t = c.pic.texture, k = c.pic.scale.x;
    this.flash(c.x + p[0] * t.width * k * c.curve.x, c.y + p[1] * t.height * k * c.curve.y);
  }
  private crest(): void {
    const i = Math.floor(Math.random() * ROWS);
    this.flash(R.cols[i], this.host.drums[i].ruby(1 + Math.floor(Math.random() * (ROWS - 1))));
  }
  private fixed(): void {
    const T = L.star, onDesk = Math.random() < T.deskShare, from = onDesk ? T.deskAt : T.archAt, p = from[Math.floor(Math.random() * from.length)];
    if (onDesk) this.flash(p[0] * D.k, this.deskY + p[1] * D.k);
    else this.flash(p[0], p[1]);
  }
}

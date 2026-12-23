// One winning symbol of «Барабаны»: struck by the beam it leaps out of its place towards the player, over the dark, in a burst of light and a
// gold frame, and lives there its own life (pose.ts) until the next spin; or it turns over into the prize it has won. The cell under it is empty meanwhile. Every value is a function
// of the time since the strike; made once, a pool of them.
import { Container, type Sprite } from "pixi.js";
import type { ArtName } from "../../../design/art";
import { ONE, reelsLook, type Sym, SYMBOLS } from "../../../design/parts/reels";
import { actLook, rigs } from "../../../design/parts/reelsRigs";
import { winLook } from "../../../design/parts/reelsWin";
import { bell, clamp01, hump, lerp, mixTint, outBack, outCubic, smooth } from "../../../fx/curves";
import { middle, part, spr } from "../parts";
import type { Cell } from "../reel";
import { Rig } from "../rig";
import { theme } from "../theme";
import { blows, Pose } from "./pose";
import { Ring, shock } from "./ring";
import { Gleam } from "./sheet";

const V = winLook, J = V.jump, H = V.halo, G = V.gleam, P = V.prize, N = V.colors, SIZE = reelsLook.size, NIGHT = mixTint(theme.dim, V.dusk.veil, V.dusk.a);
/** the whole picture of a symbol */
const FACES = Object.fromEntries(SYMBOLS.map((s) => [s, `rl_s_${s}`])) as Record<Sym, ArtName>;
export interface Struck { cell: Cell; /** s from now to the strike */ wait: number; /** s from the strike to the blow of all */ all: number; /** what it turns into, s from the strike */ prize: ArtName | null; at: number; power: number; few: boolean; order: number; w: number; h: number; /** how far it steps in from the edges of the field, units */ dx: number; dy: number; /** a ring runs out of its strike */ hoop: boolean }
export interface ActorHost { struck: (a: Actor) => void; beat: (a: Actor) => void; born: (a: Actor) => void }

export class Actor {
  /** under the symbols: light; over the frames: the symbol; over all: light */
  readonly under = new Container({ label: "winUnder" });
  readonly ring = new Ring();
  readonly shadow = spr("rl_shade");
  readonly body = new Container({ label: "winBody" });
  readonly over = new Container({ label: "winOver" });
  readonly pose = new Pose();
  private readonly glow = spr("rl_glow");
  /** the burst it stands in: drawn over the dark velvet of its frame, not added to it, so that its gold stays gold */
  readonly burst = spr("rl_vd_burst");
  private readonly hoop = middle(shock());
  private readonly echo = middle(shock());
  private readonly rig = new Rig();
  private readonly gleam: Gleam;
  private readonly lamp = spr("rl_glow");
  private readonly prize = spr("rl_video");
  cell: Cell | null = null;
  id: Sym = "seven";
  on = false;
  order = 0;
  power = 1;
  x = 0;
  y = 0;
  /** s since the strike (below 0: it waits for it) */
  t = 0;
  private all = 0;
  private at = Infinity;
  private few = false;
  private up = false;
  private turned = false;
  private handed = false;
  /** how many blows of its act there have been, s since the last one; it did its act before and does it again */
  beats = 0;
  private rang = Infinity;
  private again = false;
  private off = -1;
  private readonly stood = { x: 0, y: 0, fit: 1, kx: 1, ky: 1 };
  private gave: number = J.giveS;
  /** its line is shown; how much of it is seen; when (by `t`) its own dance began anew */
  private shown = true;
  private ringed = true;
  /** it has stood there before: it comes back out of the light, not out of the dark */
  private fresh = false;
  private seen = 1;
  private since = 0;
  private dx = 0;
  private dy = 0;
  constructor(private readonly h: ActorHost) {
    const t = part("rl_s_seven");
    this.gleam = new Gleam(t);
    this.body.addChild(this.rig, this.prize);
    for (const s of [this.glow, this.hoop, this.echo, this.lamp]) s.blendMode = "add";
    this.glow.tint = N.amber;
    this.burst.tint = N.warm;
    this.hoop.tint = this.echo.tint = N.warm;
    this.shadow.tint = J.shadow.tint;
    this.under.addChild(this.glow);
    this.over.addChild(this.gleam, this.lamp, this.hoop, this.echo, this.ring.lights);
    this.hide();
  }
  start(o: Struck): void {
    const { cell } = o, id = cell.id;
    this.stop();
    this.cell = cell;
    this.id = id;
    this.t = -o.wait;
    this.all = o.all;
    this.at = o.prize ? o.at : Infinity;
    this.power = o.power;
    this.few = o.few;
    this.order = o.order;
    this.dx = o.dx;
    this.dy = o.dy;
    this.ringed = o.hoop;
    this.on = true;
    this.up = this.turned = this.handed = false;
    this.beats = 0;
    this.rang = Infinity;
    this.again = false;
    this.off = -1;
    this.gave = J.giveS;
    this.shown = true;
    this.fresh = false;
    this.seen = 1;
    this.since = 0;
    this.body.tint = N.white;
    this.rig.dress(id);
    this.rig.visible = true;
    this.lamp.tint = this.echo.tint = rigs[id].light;
    this.prize.visible = false;
    if (o.prize) this.prize.texture = part(o.prize);
    this.ring.place(cell.x, cell.y, o.w, o.h);
  }
  private hide(): void {
    this.under.visible = this.burst.visible = this.body.visible = this.over.visible = this.shadow.visible = false;
    this.ring.hide();
  }
  /** gone at once */
  stop(): void {
    this.on = false;
    this.cell = null;
    this.hide();
  }
  /** goes back into its place, which is itself again */
  leave(): void {
    if (!this.up) this.stop();
    else if (this.off < 0) {
      // its reel may turn under it from now on: it goes out where it stood
      const { cell, stood } = this;
      this.off = 0;
      stood.x = cell!.x;
      stood.y = cell!.y;
      stood.fit = cell!.fit;
      stood.kx = cell!.curve.x;
      stood.ky = cell!.curve.y;
    }
  }
  /** how big and how turned its prize stands */
  get prizeK(): number {
    return this.body.scale.y * this.prize.scale.y;
  }
  get prizeTurn(): number {
    return this.body.rotation + this.prize.rotation;
  }
  /** what it has become goes on without it: its light and its frame go out */
  hand(): void {
    this.leave();
    this.handed = true;
    this.body.visible = this.gleam.visible = this.shadow.visible = false;
  }
  /** the finger is in a hurry: struck now if it was not, and the blow of all comes in `s` s */
  hurry(s: number): void {
    const was = this.all;
    this.t = Math.max(0, this.t);
    this.all = this.t + s;
    this.at += this.all - was;
  }
  /** it stands in its frame as if it had been struck long ago: only its light comes up */
  stand(): void {
    this.t = V.recall.past;
    this.all = this.t + V.recall.still;
    this.seen = 0;
    this.fresh = true;
  }
  /** While the lines are shown one by one: is one of its own shown? If not it lies in the dark like those that have not won. `lag`: s until its dance begins anew, none: it goes on. */
  show(on: boolean, lag = -1): void {
    this.shown = on;
    if (lag < 0) return;
    this.again = this.beats > 0;
    this.since = this.t + lag;
    this.beats = 0;
  }
  /** a star has left it */
  give(): void {
    this.gave = 0;
  }
  private rise(): void {
    const { cell } = this;
    this.up = true;
    cell!.scale.set(ONE.x);
    cell!.hide();
    this.under.visible = this.burst.visible = this.body.visible = this.over.visible = this.shadow.visible = true;
    this.h.struck(this);
  }
  step(dt: number): void {
    const { cell, pose } = this;
    if (!cell) return;
    this.t += dt;
    const t = this.t;
    if (t < 0) {
      if (t > -J.drawS) cell.scale.set(lerp(1, J.draw, smooth(-J.drawS, 0, t)));
      return;
    }
    if (!this.up) this.rise();
    if (this.off >= 0) this.off += dt / V.beat.offS;
    if (this.off >= 1) return this.stop();
    if (this.seen !== +this.shown) {
      this.seen = clamp01(this.seen + (this.shown ? dt : -dt) / V.tour.s);
      if (this.seen === 1) this.fresh = false;
      this.body.tint = this.fresh ? N.white : mixTint(NIGHT, N.white, this.seen);
    }
    const gone = Math.max(0, this.off), stay = 1 - gone, lit = stay * this.seen, gift = this.at < Infinity;
    const life = gift ? this.eve(t) : t - Math.max(this.all + this.order * V.prize.lag, this.since), live = life < 0 ? 0 : lit;
    pose.set(this.id, life, this.again && life < 0 ? lit : live, this.again);
    this.count(life, dt);
    this.place(t, stay, cell, dt);
    this.light(t, lit);
    this.ring.show(t, lit, this.few);
    if (this.handed) return;
    this.rig.take(pose);
    this.shimmer(t, lit);
  }
  /** What turns into a prize does its act up to the blow, and the blow is the turn. How far its act is, `t` s after the strike. */
  private eve(t: number): number {
    const hit = actLook[this.id].win.hit, lead = Math.min(this.at, hit);
    return t < this.at ? hit * clamp01(1 - (this.at - t) / lead) : hit + t - this.at;
  }
  /** the blows of its act */
  private count(life: number, dt: number): void {
    this.rang += dt;
    if (this.at < Infinity || life <= 0) return;
    const n = blows(this.id, life);
    if (n === this.beats) return;
    this.beats = n;
    // nothing flies off one that is in the dark, or on its way out of it
    if (this.seen < 1) return;
    this.rang = 0;
    this.h.beat(this);
  }
  private place(t: number, stay: number, cell: Cell, dt: number): void {
    const { pose, body } = this, up = clamp01(t / J.upS), after = Math.max(0, t - J.upS), ring = Math.exp(-after * J.damp) * Math.cos(after * J.hz);
    const all = hump((t - this.all) / J.allS) * this.power, lit = stay * this.seen;
    this.gave = Math.min(J.giveS, this.gave + dt);
    const u = clamp01((t - this.at) / P.s), turning = u > 0;
    let k = lerp(J.draw, J.near + (lerp(J.near, J.top, this.power) - J.near) * ring, up) + J.all * all + J.give * bell(this.gave / J.giveS);
    k = lerp(k, 1, turning ? smooth(0, 1, u) : 1 - lit) + (turning ? P.grow * hump(u) : 0);
    // what it has won breathes and sways, from nothing
    const won = Math.max(0, t - this.at - P.s), alive = smooth(0, P.liveS, won) * stay;
    k += alive * P.beat * Math.sin(won * P.hz);
    this.prize.rotation = alive * P.sway * Math.sin((won * P.hz) / 2);
    const gone = this.off >= 0, { stood } = this, cx = gone ? stood.x : cell.x, cy = gone ? stood.y : cell.y, fit = gone ? stood.fit : cell.fit;
    const near = smooth(0, J.upS * 2, t) * lit, sx = lerp(gone ? stood.kx : cell.curve.x, 1, near) * k * fit, sy = lerp(gone ? stood.ky : cell.curve.y, 1, near) * k * fit;
    this.x = cx + pose.mx * fit + this.dx * near;
    this.y = cy + pose.my * fit - J.hop * all + this.dy * near;
    body.position.set(this.x, this.y);
    body.rotation = pose.turn;
    body.alpha = stay;
    let wide = 1;
    if (turning) {
      const c = Math.cos(outCubic(u) * P.turns * Math.PI);
      wide = Math.max(P.edge, Math.abs(c));
      this.rig.visible = c > 0;
      this.prize.visible = c <= 0;
      this.prize.scale.set(ONE.x / fit);
      if (c <= 0 && !this.turned) {
        this.turned = true;
        this.gleam.texture = this.prize.texture;
        this.h.born(this);
      }
    }
    body.scale.set(sx * pose.kx * wide, sy * pose.ky);
    const D = J.shadow, lift = (k - 1) * D.up;
    this.shadow.position.set(cx, cy + (SIZE[FACES[this.id]]![1] * D.y + lift) * fit);
    this.shadow.scale.set(D.k * fit * wide, D.k * D.flat * fit);
    this.shadow.alpha = D.a * lit;
  }
  /** the light behind it, the rings of the strike */
  private light(t: number, stay: number): void {
    const { glow, burst, hoop } = this, L = H.glow, B = H.burst, p = lerp(0.72, 1, this.power), all = hump((t - this.all) / J.allS), on = clamp01(t / B.inS); // not-look: the smallest win's share
    glow.position.set(this.x, this.y);
    burst.position.set(this.x, this.y);
    glow.scale.set(L.k * p * (1 + L.breath * Math.sin(t * L.hz) + all / 3));
    glow.alpha = L.a * on * stay * p;
    burst.scale.set(B.k * p * lerp(B.from, 1, outBack(on, 2)) * (1 + B.breath * Math.sin(t * B.hz) + B.over * (all + 1 - smooth(0, H.burst.over, t)) / 2));
    burst.alpha = B.a * stay * p;
    burst.rotation = B.turn * t + this.order;
    this.wave(hoop, this.ringed ? t / V.hoop.s : 1, V.hoop.from, V.hoop.to * p, V.hoop.a * stay, this.x, this.y);
    this.lit(stay);
  }
  private wave(s: Sprite, u: number, from: number, to: number, a: number, x: number, y: number): void {
    s.visible = u > 0 && u < 1;
    if (!s.visible) return;
    s.position.set(x, y);
    s.scale.set(lerp(from, to, outCubic(u)));
    s.alpha = a * (1 - u) ** 2;
  }
  /** what shines in the symbol itself, in its own colour, and the ring that runs out of the blow of its act */
  private lit(stay: number): void {
    const { id, pose, lamp, echo } = this, on = this.turned ? 0 : stay, L = V.lamp, E = V.echo, [x, y] = L.at[id], a = pose.glow * L.a * on, kx = this.body.scale.x, ky = Math.abs(this.body.scale.y);
    lamp.visible = a > 0;
    if (lamp.visible) {
      lamp.position.set(this.x + x * kx, this.y + y * ky);
      lamp.scale.set(L.k * (1 + pose.glow / 4));
      lamp.alpha = Math.min(1, a);
    }
    this.wave(echo, this.rang / E.s, E.from, this.beats > 1 ? E.next : E.to, (this.beats > 1 ? E.low : E.a) * on, this.x + x * kx, this.y + y * ky);
  }
  /** the light that runs over it, or over its prize; the white of the strike */
  private shimmer(t: number, stay: number): void {
    const { gleam, body, rig, prize } = this, flash = 1 - clamp01(t / G.flashS), again = 1 - clamp01((t - this.all) / G.flashS), born = this.turned ? 1 - clamp01((t - this.at - P.s / 2) / G.flashS) : 0;
    const hot = this.turned ? born : t < this.all ? flash : again, run = ((t - this.all) % G.every) / G.s, white = hot > 0, seen = this.turned ? prize.visible : rig.visible;
    gleam.visible = seen && (white || (t > this.all && run < 1));
    if (!gleam.visible) return;
    const k = this.turned ? prize.scale.x : ONE.x;
    gleam.position.copyFrom(body.position);
    gleam.scale.set(body.scale.x * k, body.scale.y * k);
    gleam.rotation = body.rotation + (this.turned ? prize.rotation : 0);
    gleam.alpha = (white ? G.flash * hot : G.a) * stay;
    if (!this.turned) {
      // till its act begins all of it flashes, then its main piece, bent as that is
      const whole = t < this.all, { net } = rig;
      gleam.texture = whole ? part(FACES[this.id]) : net.texture;
      gleam.ox = whole ? 0 : net.ox;
      gleam.oy = whole ? 0 : net.oy;
    } else gleam.ox = gleam.oy = 0;
    gleam.run(this.pose, run, white);
  }
}

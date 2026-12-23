// One winning symbol of «Барабаны»: struck by the beam it leaps out of its place towards the player, over the dark, in a burst of light and a
// gold frame, and lives there its own life (pose.ts) until the next spin; or it turns over into the prize it has won. The cell under it is empty meanwhile. Every value is a function
// of the time since the strike; made once, a pool of them.
import { Container, Sprite, Texture, Rectangle } from "pixi.js";
import type { ArtName } from "../../../design/art";
import { ONE, reelsLook, type Sym } from "../../../design/parts/reels";
import { winLook } from "../../../design/parts/reelsWin";
import { bell, clamp01, hump, lerp, mixTint, outBack, outCubic, smooth } from "../../../fx/curves";
import { Bird } from "../bird";
import { middle, part, spr } from "../parts";
import { theme } from "../theme";
import type { Cell } from "../reel";
import { Pose } from "./pose";
import { Ring, shock } from "./ring";
import { Gleam, Sheet } from "./sheet";

const V = winLook, J = V.jump, H = V.halo, A = V.acts, G = V.gleam, P = V.prize, N = V.colors, SIZE = reelsLook.size, NIGHT = mixTint(theme.dim, V.dusk.veil, V.dusk.a);
/** the picture that is bent: two of them come in parts */
const face = (id: Sym): ArtName => (id === "horse" ? "rl_w_horse" : id === "masks" ? "rl_w_masks" : `rl_s_${id}`) as ArtName;

/** the pole's foot: it stands before the hoof that the horse hides behind it */
let foot: Texture | null = null;
function poleFoot(): Texture {
  const t = part("rl_w_pole"), [w, h] = SIZE.rl_w_pole!, u = A.horse.low, f = t.frame;
  if (foot && foot.source === t.source && !foot.destroyed) return foot;
  return (foot = new Texture({ source: t.source, frame: new Rectangle(f.x, f.y + f.height * u, f.width, f.height * (1 - u)), orig: new Rectangle(0, 0, w, h * (1 - u)) }));
}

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
  private readonly act = new Container({ label: "winAct" });
  private readonly sheet: Sheet;
  private readonly gleam: Gleam;
  private readonly pole = spr("rl_w_pole", A.horse.pole);
  private readonly low: Sprite;
  private readonly merry = spr("rl_w_merry");
  private readonly shine = spr("rl_w_merry");
  private readonly lamp = spr("rl_glow");
  private readonly prize = spr("rl_video");
  private readonly bird = new Bird();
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
  private beats = 0;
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
    this.sheet = new Sheet(t);
    this.gleam = new Gleam(t);
    this.low = new Sprite(poleFoot());
    this.low.anchor.set(0.5, 1);
    this.low.position.set(A.horse.pole, SIZE.rl_w_pole![1] / 2);
    this.act.addChild(this.pole, this.sheet, this.low, this.merry, this.bird);
    this.body.addChild(this.act, this.prize);
    for (const s of [this.glow, this.hoop, this.echo, this.shine, this.lamp]) s.blendMode = "add";
    this.glow.tint = N.amber;
    this.burst.tint = N.warm;
    this.hoop.tint = this.echo.tint = N.warm;
    this.lamp.tint = N.gold;
    this.shadow.tint = J.shadow.tint;
    this.under.addChild(this.glow);
    this.over.addChild(this.gleam, this.shine, this.lamp, this.hoop, this.echo, this.ring.lights);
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
    this.beats = -1;
    this.off = -1;
    this.gave = J.giveS;
    this.shown = true;
    this.fresh = false;
    this.seen = 1;
    this.since = 0;
    this.body.tint = N.white;
    this.sheet.texture = this.gleam.texture = part(face(id));
    this.sheet.visible = id !== "bird";
    this.bird.visible = id === "bird";
    this.bird.rest();
    this.pole.visible = this.low.visible = id === "horse";
    this.merry.visible = id === "masks";
    this.act.visible = true;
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
    this.since = this.t + lag;
    this.beats = -1;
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
    const gone = Math.max(0, this.off), stay = 1 - gone, lit = stay * this.seen, life = t - Math.max(this.all + this.order * V.prize.lag, this.since), live = this.at < Infinity ? 0 : smooth(0, J.liveS, life) * lit;
    pose.set(this.id, life, live);
    this.count(life);
    this.place(t, stay, cell, dt);
    this.light(t, lit);
    this.ring.show(t, lit, this.few);
    if (this.handed) return;
    if (this.id === "bird") this.bird.sing(Math.max(0, life), live);
    else this.sheet.bend(pose);
    if (this.id === "masks") this.pair();
    this.shimmer(t, lit);
  }
  /** the act's blow: once a beat */
  private count(life: number): void {
    const a = A[this.id], n = Math.floor(life / a.s - a.at + 1);
    if (life <= 0 || this.at < Infinity || n === this.beats) return;
    const first = this.beats < 0;
    this.beats = n;
    // nothing flies off one that is in the dark, or on its way out of it
    if (this.seen === 1 && (!first || a.at === 0)) this.h.beat(this);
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
      this.act.visible = c > 0;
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
    this.shadow.position.set(cx, cy + (SIZE[`rl_s_${this.id}` as ArtName]![1] * D.y + lift) * fit);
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
  /** what shines in the symbol itself: the horn's sound, the rose's heart, the key's star */
  private lit(stay: number): void {
    const { id, pose, lamp, echo } = this, on = this.at < Infinity ? 0 : stay;
    echo.visible = lamp.visible = false;
    if (id === "gram") {
      const Q = A.gram.hoop, [x, y] = A.gram.horn;
      this.wave(echo, (pose.q * A.gram.s) / Q.s, Q.from, Q.to, pose.lead > 0 || pose.q > 0 ? Q.a * on : 0, this.x + x * this.body.scale.x, this.y + y * this.body.scale.y);
    } else if (id === "rose") {
      const [x, y] = A.rose.mid;
      lamp.visible = true;
      lamp.tint = N.rose;
      lamp.position.set(this.x + x, this.y + y * this.body.scale.y);
      lamp.scale.set(V.roseGlow.k * (1 + pose.lead / 4));
      lamp.alpha = V.roseGlow.a * on * (1 + 2 * pose.lead) * (1 / 3);
    } else if (id === "key" && pose.lead > 0 && pose.lead < 1) {
      const [x, y] = A.key.star;
      lamp.visible = true;
      lamp.tint = N.warm;
      lamp.position.set(this.x + x * this.body.scale.x, this.y + y * this.body.scale.y);
      lamp.scale.set(V.keyGlow.k * (1 - pose.lead / 2));
      lamp.alpha = V.keyGlow.a * on * (1 - pose.lead) ** 2;
    }
  }
  /** the light that runs over it, or over its prize; the white of the strike */
  private shimmer(t: number, stay: number): void {
    const { gleam, body, act, prize } = this, flash = 1 - clamp01(t / G.flashS), again = 1 - clamp01((t - this.all) / G.flashS), born = this.turned ? 1 - clamp01((t - this.at - P.s / 2) / G.flashS) : 0;
    const hot = this.turned ? born : t < this.all ? flash : again, run = ((t - this.all) % G.every) / G.s, white = hot > 0, seen = this.turned ? prize.visible : act.visible;
    gleam.visible = seen && (white || ((this.turned || this.id !== "bird") && t > this.all && run < 1));
    this.shine.visible = this.id === "masks" && white && act.visible && !this.turned;
    if (this.shine.visible) {
      this.stick(this.shine);
      this.shine.alpha = hot;
    }
    if (!gleam.visible) return;
    const k = this.turned ? prize.scale.x : ONE.x;
    gleam.position.copyFrom(body.position);
    gleam.scale.set(body.scale.x * k, body.scale.y * k);
    gleam.rotation = body.rotation + (this.turned ? prize.rotation : 0);
    gleam.alpha = (white ? G.flash * hot : G.a) * stay;
    gleam.run(this.pose, run, white);
  }
  /** the merry mask, before the sad one or behind it */
  private pair(): void {
    const M = A.masks, m = this.merry, f = Math.max(0, this.pose.lead);
    m.position.set(M.merry[0] - M.out * f, M.merry[1] - M.up * f);
    m.scale.set(ONE.x + M.grow * f);
    m.rotation = -M.tilt * f;
  }
  /** a light over the merry mask, wherever it is */
  private stick(s: Sprite): void {
    const { body, merry: m } = this, c = Math.cos(body.rotation), n = Math.sin(body.rotation), x = m.x * body.scale.x, y = m.y * body.scale.y;
    s.position.set(body.x + x * c - y * n, body.y + x * n + y * c);
    s.scale.set(m.scale.x * body.scale.x, m.scale.y * body.scale.y);
    s.rotation = body.rotation + m.rotation;
  }
}

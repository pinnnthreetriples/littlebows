// One winning symbol of «Барабаны»: struck by the beam it leaps out of its place towards the player, over the dark, in a burst of light and a
// gold frame, and lives there its own life (pose.ts) until the next spin; or it turns over into the prize it has won. The cell under it is empty meanwhile. Every value is a function
// of the time since the strike; made once, a pool of them.
import { Container, Sprite, Texture, Rectangle } from "pixi.js";
import type { ArtName } from "../../../design/art";
import { ONE, reelsLook, type Sym } from "../../../design/parts/reels";
import { winLook } from "../../../design/parts/reelsWin";
import { bell, clamp01, hump, inCubic, lerp, mixTint, outBack, outCubic, smooth } from "../../../fx/curves";
import { Bird } from "../bird";
import { middle, part, spr } from "../parts";
import type { Cell } from "../reel";
import { Pose } from "./pose";
import { light } from "./lights";
import { Ring, shock } from "./ring";
import { Gleam, Sheet } from "./sheet";

const V = winLook, J = V.jump, H = V.halo, A = V.acts, G = V.gleam, P = V.prize, N = V.colors, SIZE = reelsLook.size, F = V.flip, X = V.trick, NIGHT = V.dusk.dark, TRICK = X.outS + X.gapS + X.inS;
/** the picture that is bent: two of them come in parts */
const face = (id: Sym): ArtName => (id === "horse" ? "rl_w_horse" : id === "masks" ? "rl_w_masks" : `rl_s_${id}`) as ArtName;

/** the pole's foot: it stands before the hoof that the horse hides behind it */
let foot: Texture | null = null;
function poleFoot(): Texture {
  const t = part("rl_w_pole"), [w, h] = SIZE.rl_w_pole!, u = A.horse.low, f = t.frame;
  if (foot && foot.source === t.source && !foot.destroyed) return foot;
  return (foot = new Texture({ source: t.source, frame: new Rectangle(f.x, f.y + f.height * u, f.width, f.height * (1 - u)), orig: new Rectangle(0, 0, w, h * (1 - u)) }));
}

export interface Struck { cell: Cell; /** s from now to the strike */ wait: number; /** s from the strike to the blow of all */ all: number; /** what it turns into, s from the strike */ prize: ArtName | null; at: number; power: number; few: boolean; order: number; /** where its cell rests: its reel may still swing */ rest: number; w: number; h: number; /** how far it steps in from the edges of the field, units */ dx: number; dy: number; /** a ring runs out of its strike */ hoop: boolean; /** before the blow of all it vanishes and comes back */ trick: boolean; /** the light of its win */ hue: number }
export interface ActorHost { struck: (a: Actor) => void; beat: (a: Actor) => void; born: (a: Actor) => void; /** the trick: it has vanished */ gone: (a: Actor) => void }

export class Actor {
  /** the light behind it and its frame; over the frames: the symbol; over all: light */
  readonly ring = new Ring();
  readonly shadow = spr("rl_shade");
  readonly body = new Container({ label: "winBody" });
  readonly over = new Container({ label: "winOver" });
  readonly pose = new Pose();
  /** the burst it stands in: drawn over the dark velvet of its frame, not added to it, so that its gold stays gold */
  readonly burst = spr("rl_vd_burst");
  private readonly hoop = middle(light("hoop"));
  /** the ring it leaves as it vanishes; the edge of the card in the strike's light */
  private readonly puff = middle(light("hoop"));
  private readonly blade = middle(light("blade"));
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
  /** the beam has struck it; it vanishes before the blow of all, and has */
  private hit = false;
  private tricky = false;
  private vanished = false;
  /** how big its cell stood, how high over its place, as it left it */
  private k0 = 1;
  /** how long it turns away before the strike, s */
  private lead = 1;
  private y0 = 0;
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
  /** s since it began to turn back (below 0: it waits for that) */
  private back = -Infinity;
  /** its line is shown alone; how near it has come for that, 0..1 */
  private alone = false;
  private nigh = 0;
  private homing = false;
  constructor(private readonly h: ActorHost) {
    const t = part("rl_s_seven");
    this.sheet = new Sheet(t);
    this.gleam = new Gleam(t);
    this.low = new Sprite(poleFoot());
    this.low.anchor.set(0.5, 1);
    this.low.position.set(A.horse.pole, SIZE.rl_w_pole![1] / 2);
    this.act.addChild(this.pole, this.sheet, this.low, this.merry, this.bird);
    this.body.addChild(this.act, this.prize);
    for (const s of [this.hoop, this.puff, this.blade, this.echo, this.shine, this.lamp]) s.blendMode = "add";
    this.echo.tint = N.warm;
    this.puff.tint = X.tint;
    this.lamp.tint = N.gold;
    this.shadow.tint = J.shadow.tint;
    this.over.addChild(this.gleam, this.shine, this.lamp, this.hoop, this.puff, this.blade, this.echo);
    this.hide();
  }
  start(o: Struck): void {
    const { cell } = o, id = cell.id;
    this.stop();
    this.cell = cell;
    this.id = id;
    this.t = -o.wait;
    this.lead = Math.max(1e-3, Math.min(F.s, o.wait)); // not-look: never nothing
    this.all = o.all;
    this.at = o.prize ? o.at : Infinity;
    this.power = o.power;
    this.few = o.few;
    this.order = o.order;
    this.dx = o.dx;
    this.dy = o.dy;
    this.ringed = o.hoop;
    this.on = true;
    this.up = this.hit = this.vanished = this.turned = this.handed = this.homing = false;
    this.tricky = o.trick;
    this.back = -Infinity;
    this.beats = -1;
    this.off = -1;
    this.gave = J.giveS;
    this.shown = true;
    this.alone = false;
    this.nigh = 0;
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
    this.hoop.tint = o.hue;
    this.burst.tint = mixTint(N.white, o.hue, H.burst.tint);
    this.ring.place(cell.x, o.rest, o.w, o.h, o.hue, V.hues[id].velvet, o.order);
  }
  private hide(): void {
    this.burst.visible = this.body.visible = this.over.visible = this.shadow.visible = false;
    this.ring.hide();
  }
  /** gone at once */
  stop(): void {
    if (this.homing) this.cell!.scale.set(ONE.x);
    this.homing = this.on = false;
    this.cell = null;
    this.hide();
  }
  /** goes back into its place, which is itself again; `wait`: nobody is in a hurry: so many s from now it turns over and is as it was */
  leave(wait = -1): void {
    if (!this.up || (wait < 0 && this.homing)) this.stop();
    else if (wait >= 0) {
      if (this.off < 0 && this.back === -Infinity) this.back = -wait;
    } else if (this.off < 0) {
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
    this.tricky = false;
    this.t = Math.max(0, this.t);
    this.all = this.t + s;
    this.at += this.all - was;
  }
  /** it stands in its frame as if it had been struck long ago: only its light comes up */
  stand(): void {
    this.tricky = false;
    this.t = V.recall.past;
    this.all = this.t + V.recall.still;
    this.seen = 0;
    this.fresh = true;
  }
  /** While the lines are shown one by one: is one of its own shown? If not it lies in the dark like those that have not won. `lag`: s until its dance begins anew, none: it goes on. */
  show(on: boolean, lag = -1): void {
    this.shown = on;
    this.alone = on && lag >= 0;
    if (lag < 0) return;
    this.since = this.t + lag;
    this.beats = -1;
  }
  /** a star has left it */
  give(): void {
    this.gave = 0;
  }
  /** it takes its cell's place, as the cell stood */
  private rise(): void {
    const { cell } = this;
    this.up = true;
    this.k0 = cell!.scale.x;
    this.y0 = cell!.pivot.y;
    cell!.hide();
    this.body.visible = this.over.visible = true;
  }
  /** the beam is there: the card is edge on now */
  private strike(): void {
    this.hit = true;
    this.burst.visible = this.shadow.visible = true;
    this.h.struck(this);
  }
  step(dt: number): void {
    const { cell, pose } = this;
    if (!cell) return;
    this.t += dt;
    const t = this.t;
    if (t < -this.lead) return;
    if (!this.up) this.rise();
    if (t >= 0 && !this.hit) this.strike();
    if (this.off >= 0) this.off += dt / V.beat.offS;
    if (this.back > -Infinity) this.back += dt;
    if (this.off >= 1 || this.back >= V.rest.s) return this.stop();
    if (this.back >= V.rest.s / 2) return this.home(cell);
    if (this.seen !== +this.shown) {
      this.seen = clamp01(this.seen + (this.shown ? dt : -dt) / V.tour.s);
      if (this.seen === 1) this.fresh = false;
      this.body.tint = this.fresh ? N.white : mixTint(NIGHT, N.white, this.seen);
    }
    const gone = Math.max(0, this.off), stay = 1 - gone, lit = this.hit ? stay * this.seen : 0, life = t - Math.max(this.all + this.order * V.prize.lag, this.since), live = this.at < Infinity ? 0 : smooth(0, J.liveS, life) * lit;
    pose.set(this.id, life, live);
    this.count(life);
    const card = this.stands(t), turn = this.turning(t);
    this.place(t, stay, cell, dt, card, turn);
    this.light(t, lit * Math.min(1, card), card);
    this.ring.show(t, lit, this.few, turn, F.skew * (1 - Math.min(1, turn)) * (t < 0 ? 1 : -1), card, hump((t - this.all) / J.allS));
    if (this.handed) return;
    if (this.id === "bird") this.bird.sing(Math.max(0, life), live);
    else this.sheet.bend(pose);
    if (this.id === "masks") this.pair();
    this.shimmer(t, lit);
  }
  /** its card has turned over: the cell is itself again, and comes round the other half of the way */
  private home(cell: Cell): void {
    if (!this.homing) {
      this.homing = true;
      this.hide();
      cell.seen();
    }
    cell.scale.set(outBack((2 * this.back) / V.rest.s - 1), 1);
  }
  /** how wide the turning card is seen: 1 its face, 0 edge on */
  private turning(t: number): number {
    const back = 1 - clamp01((2 * this.back) / V.rest.s) ** 2;
    return t < 0 ? 1 - clamp01(1 + t / this.lead) ** 2 : outBack(t / F.openS, F.over) * back;
  }
  /** How big the whole card stands: 1, but in the trick, where it shrinks to nothing, is not there for a breath, and falls back from over the player's head. */
  private stands(t: number): number {
    const u = t - this.all + TRICK;
    if (!this.tricky || u < 0) return 1;
    if (u < X.outS) return 1 - (X.back + 1) * inCubic(u / X.outS) + X.back * (u / X.outS) ** 2;
    if (!this.vanished) {
      this.vanished = true;
      this.h.gone(this);
    }
    const v = (u - X.outS - X.gapS) / X.inS, r = (v - 1) * X.inS;
    if (v < 0) return 0;
    return v < 1 ? lerp(X.from, 1, v ** X.pow) : 1 - X.squash * Math.exp(-r * X.damp) * Math.cos(r * X.hz);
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
  private place(t: number, stay: number, cell: Cell, dt: number, card: number, turn: number): void {
    const { pose, body } = this, up = clamp01(t / J.upS), after = Math.max(0, t - J.upS), ring = Math.exp(-after * J.damp) * Math.cos(after * J.hz);
    const all = hump((t - this.all) / J.allS) * this.power, lit = stay * this.seen;
    this.gave = Math.min(J.giveS, this.gave + dt);
    const u = clamp01((t - this.at) / P.s), turning = u > 0;
    let k = lerp(1, J.near + (lerp(J.near, J.top, this.power) - J.near) * ring, up) + J.all * all + J.give * bell(this.gave / J.giveS);
    k = lerp(k, 1, turning ? smooth(0, 1, u) : 1 - lit) + (turning ? P.grow * hump(u) : 0);
    // what it has won breathes and sways, from nothing
    const won = Math.max(0, t - this.at - P.s), alive = smooth(0, P.liveS, won) * stay;
    k += alive * P.beat * Math.sin(won * P.hz);
    // the one whose line is shown alone comes nearer; as it turns away from its cell it stands as the cell stood
    this.nigh = clamp01(this.nigh + (this.alone ? dt : -dt) / V.tour.s);
    k += V.tour.k * smooth(0, 1, this.nigh);
    if (t < 0) k = this.k0;
    this.prize.rotation = alive * P.sway * Math.sin((won * P.hz) / 2);
    const gone = this.off >= 0, { stood } = this, cx = gone ? stood.x : cell.x, cy = gone ? stood.y : cell.y, fit = gone ? stood.fit : cell.fit;
    const near = smooth(0, J.upS * 2, t) * lit, sx = lerp(gone ? stood.kx : cell.curve.x, 1, near) * k * fit, sy = lerp(gone ? stood.ky : cell.curve.y, 1, near) * k * fit;
    this.x = cx + pose.mx * fit + this.dx * near;
    this.y = cy + pose.my * fit - J.hop * all + this.dy * near - (t < 0 ? this.y0 : 0);
    body.position.set(this.x, this.y);
    body.rotation = pose.turn;
    body.skew.y = F.skew * (1 - Math.min(1, turn)) * (t < 0 ? 1 : -1);
    body.alpha = stay;
    let wide = turn;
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
    body.scale.set(sx * pose.kx * wide * card, sy * pose.ky * card);
    const D = J.shadow, lift = (k - 1) * D.up;
    this.shadow.position.set(cx, cy + (SIZE[`rl_s_${this.id}` as ArtName]![1] * D.y + lift) * fit);
    this.shadow.scale.set(D.k * fit * wide * card, D.k * D.flat * fit * card);
    this.shadow.alpha = D.a * lit;
  }
  /** the light behind it, the rings of the strike and of the trick, the edge of the card in the light */
  private light(t: number, stay: number, card: number): void {
    const { burst, blade } = this, B = H.burst, S = F.blade, p = lerp(0.72, 1, this.power), all = hump((t - this.all) / J.allS), on = clamp01(t / B.inS); // not-look: the smallest win's share
    burst.position.set(this.x, this.y);
    burst.scale.set(B.k * p * lerp(B.from, 1, outBack(on, 2)) * (1 + B.breath * Math.sin(t * B.hz) + B.over * (all + 1 - smooth(0, H.burst.over, t)) / 2) * card);
    burst.alpha = B.a * stay * p;
    burst.rotation = B.turn * t + this.order;
    this.wave(this.hoop, this.ringed ? t / V.hoop.s : 1, V.hoop.from, V.hoop.to * p, V.hoop.a * this.seen, this.x, this.y);
    const Q = X.ring, gone = t - this.all + X.gapS + X.inS;
    this.wave(this.puff, this.tricky ? gone / Q.s : 1, Q.from, Q.to, Q.a * this.seen, this.x, this.y);
    const u = Math.abs(t) / S.s;
    blade.visible = u < 1 && this.off < 0;
    if (blade.visible) {
      blade.position.set(this.x, this.y);
      blade.setSize(S.w * (1 + 2 * Math.max(0, t / S.s)), S.h);
      blade.alpha = S.a * (1 - u) ** 2;
    }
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
    const { gleam, body, act, prize } = this, flash = t < 0 ? 0 : 1 - clamp01(t / G.flashS), again = 1 - clamp01((t - this.all) / G.flashS), born = this.turned ? 1 - clamp01((t - this.at - P.s / 2) / G.flashS) : 0;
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
    gleam.skew.y = body.skew.y;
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

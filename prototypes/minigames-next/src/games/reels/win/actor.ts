// One winning symbol of «Барабаны»: struck by the beam it leaps out of its place towards the player, over the dark, in a burst of light and a
// gold frame, and lives there its own life (pose.ts) until the next spin; or it turns over into the prize it has won. The cell under it is empty meanwhile. Every value is a function
// of the time since the strike; made once, a pool of them.
import { Container, type Sprite } from "pixi.js";
import { Fold } from "../../../core/fold";
import type { ArtName } from "../../../design/art";
import { ONE, reelsLook, type Sym, SYMBOLS } from "../../../design/parts/reels";
import { actLook, rigs } from "../../../design/parts/reelsRigs";
import { winLook } from "../../../design/parts/reelsWin";
import { bell, clamp01, hump, inCubic, lerp, mixTint, outBack, outCubic, smooth } from "../../../fx/curves";
import { blink, part, spr } from "../parts";
import { type Cell, LID } from "../reel";
import { Rig } from "../rig";
import { cut } from "../walled";
import { light } from "./lights";
import { blows, main, Pose } from "./pose";
import { Ring, shock } from "./ring";
import { Gleam } from "./sheet";

const V = winLook, J = V.jump, H = V.halo, G = V.gleam, P = V.prize, N = V.colors, SIZE = reelsLook.size, F = V.flip, X = V.trick, NIGHT = V.dusk.dark, TRICK = X.outS + X.gapS + X.inS;
/** the whole picture of a symbol */
const FACES = Object.fromEntries(SYMBOLS.map((s) => [s, `rl_s_${s}`])) as Record<Sym, ArtName>;

export interface Struck { cell: Cell; /** s from now to the strike */ wait: number; /** s from the strike to the blow of all */ all: number; /** what it turns into, s from the strike */ prize: ArtName | null; /** how big that stands */ size: number; at: number; power: number; few: boolean; order: number; /** its act begins so long after the blow of all */ lag: number; /** a big win: all of them slam so long after it, together (0: each by itself) */ slam: number; /** where its cell rests, and the middle of its place there: its reel may still swing, or stand nearer to the player */ rest: number; mid: number; w: number; h: number; /** so much of its frame is not there at its foot, at its head */ cut: number; cap: number; /** how far it steps in from the edges of the field, units */ dx: number; dy: number; /** a ring runs out of its strike */ hoop: boolean; /** its act goes so much quicker */ pace: number; /** before the blow of all it vanishes and comes back */ trick: boolean; /** the light of its win; it is gold */ hue: number; gilt: boolean }
export interface ActorHost { struck: (a: Actor) => void; beat: (a: Actor) => void; born: (a: Actor) => void; /** the trick: it has vanished */ gone: (a: Actor) => void }

export class Actor {
  /** the light behind it and its frame; over the frames: the symbol; over all: light */
  readonly ring = new Ring();
  readonly shadow = spr("rl_shade");
  readonly body = new Fold({ label: "winBody" });
  readonly over = new Container({ label: "winOver" });
  readonly pose = new Pose();
  /** the burst it stands in: drawn over the dark velvet of its frame, not added to it, so that its gold stays gold */
  readonly burst = spr("rl_vd_burst");
  private readonly hoop = blink(light("hoop"));
  /** the ring it leaves as it vanishes; the edge of the card in the strike's light */
  private readonly puff = blink(light("hoop"));
  private readonly blade = blink(light("blade"));
  private readonly echo = blink(shock());
  private readonly rig = new Rig();
  private readonly gleam: Gleam;
  private readonly lamp = blink("rl_glow");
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
  /** how big its prize stands */
  private gift = 1;
  private up = false;
  /** the beam has struck it; it vanishes before the blow of all, and has */
  private hit = false;
  private tricky = false;
  private lag = 0;
  private slam = 0;
  private pace = 1;
  /** how near the player it stays, how near it is thrown */
  private near = 1;
  private top = 1;
  private vanished = false;
  /** how big its cell stood, how high over its place, as it left it */
  private k0 = 1;
  /** how long it turns away before the strike, s */
  private lead = 1;
  private y0 = 0;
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
  /** s since it began to turn back (below 0: it waits for that) */
  private back = -Infinity;
  /** how long that takes it */
  private restS: number = V.rest.s;
  /** its line is shown alone; how near it has come for that, 0..1 */
  private alone = false;
  private nigh = 0;
  private homing = false;
  constructor(private readonly h: ActorHost) {
    const t = part("rl_s_seven");
    this.gleam = new Gleam(t);
    this.body.addChild(this.rig, this.prize);
    for (const s of [this.hoop, this.puff, this.blade, this.echo, this.lamp]) s.blendMode = "add";
    this.puff.tint = X.tint;
    this.shadow.tint = J.shadow.tint;
    this.over.addChild(this.gleam, this.lamp, this.hoop, this.puff, this.blade, this.echo);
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
    this.lag = o.lag;
    this.slam = o.slam;
    this.pace = o.pace;
    // it fills its frame, and the frame stays whole
    this.near = Math.min(J.near, J.room / (part(FACES[id]).orig.width * cell.fit));
    this.top = this.near + (J.top - J.near) * (o.few ? J.crowd : 1);
    this.gleam.tint = V.hues[id].shine;
    this.dx = o.dx;
    this.dy = o.dy;
    this.ringed = o.hoop;
    this.on = true;
    this.up = this.hit = this.vanished = this.turned = this.handed = this.homing = false;
    this.tricky = o.trick;
    this.back = -Infinity;
    this.beats = 0;
    this.rang = Infinity;
    this.again = false;
    this.off = -1;
    this.gave = J.giveS;
    this.sprung = Infinity;
    this.shown = true;
    this.alone = false;
    this.nigh = 0;
    this.fresh = false;
    this.seen = 1;
    this.since = 0;
    this.body.tint = N.white;
    this.rig.dress(id);
    this.rig.visible = true;
    this.lamp.tint = this.echo.tint = rigs[id].light;
    this.prize.visible = false;
    if (o.prize) this.prize.texture = part(o.prize);
    // out of a heart beats a heart of light
    this.echo.texture = id === "heart" ? part("rl_p_heart_body") : shock();
    this.gift = o.size;
    this.hoop.tint = V.hues[id].ring;
    this.burst.tint = mixTint(N.white, o.hue, H.burst.tint);
    this.ring.place(o.mid, o.rest + (o.cap - o.cut) / 2, o.w, o.h - o.cap - o.cut, o.hue, V.hues[id].velvet, V.hues[id].gold, o.order, o.gilt);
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
  leave(wait = -1, s: number = V.rest.s): void {
    this.restS = s;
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
    this.pace = 1;
    this.t = V.recall.past;
    this.all = this.t + V.recall.still;
    this.seen = 0;
    this.fresh = true;
  }
  /** While the lines are shown one by one: is one of its own shown? If not it lies in the dark like those that have not won. `lag`: s until its dance begins anew, none: it goes on. */
  show(on: boolean, lag = -1): void {
    this.shown = on;
    this.least = 0;
    this.alone = on && lag >= 0;
    if (lag < 0) return;
    this.again = this.beats > 0;
    this.since = this.t + lag;
    this.beats = 0;
  }
  /** A word stands over it from now on: its gold steps back into the dusk, or gold would lie on gold. */
  under(): void {
    this.shown = false;
    this.least = V.dusk.under;
  }
  /** no darker than this, 0..1 */
  private least = 0;
  /** `lag` s from now it leaps, hangs, and slams */
  leap(lag: number): void {
    this.sprung = -lag;
  }
  private sprung = Infinity;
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
    if (this.off >= 1 || this.back >= this.restS) return this.stop();
    if (this.back >= this.restS / 2) return this.home(cell);
    if (this.seen !== (this.shown ? 1 : this.least)) {
      this.seen = this.shown ? Math.min(1, this.seen + dt / V.tour.s) : Math.max(this.least, this.seen - dt / V.tour.s);
      if (this.seen === 1) this.fresh = false;
      this.body.tint = this.fresh ? N.white : mixTint(NIGHT, N.white, this.seen);
    }
    const gone = Math.max(0, this.off), stay = 1 - gone, lit = this.hit ? stay * this.seen : 0, gift = this.at < Infinity;
    const life = gift ? this.eve(t) : this.acts(t), live = life < 0 ? 0 : lit;
    pose.set(this.id, life, this.again && life < 0 ? lit : live, this.again);
    this.count(life, dt);
    const card = this.stands(t), turn = this.turning(t);
    this.place(t, stay, cell, dt, card, turn);
    this.light(t, lit * Math.min(1, card), card);
    this.ring.show(t, lit, this.few, turn, F.skew * (1 - Math.min(1, turn)) * (t < 0 ? 1 : -1), card, hump((t - this.all) / J.allS));
    if (this.handed) return;
    this.rig.take(pose);
    this.shimmer(t, lit);
  }
  /** its card has turned over: the cell is itself again, and comes round the other half of the way */
  private home(cell: Cell): void {
    if (!this.homing) {
      this.homing = true;
      this.hide();
      cell.seen();
    }
    cell.scale.set(Math.max(F.edge, outBack((2 * this.back) / this.restS - 1)), 1);
  }
  /** how wide the turning card is seen: 1 its face; never quite edge on: that would be a strip of noise */
  private turning(t: number): number {
    const back = 1 - clamp01((2 * this.back) / this.restS) ** 2;
    return Math.max(F.edge, t < 0 ? 1 - clamp01(1 + t / this.lead) ** 2 : outBack(t / F.openS, F.over) * back);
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
  /** What turns into a prize does its act up to the blow, and the blow is the turn. How far its act is, `t` s after the strike. */
  private eve(t: number): number {
    const hit = actLook[this.id].win.hit, lead = Math.min(this.at, hit);
    return t < this.at ? hit * clamp01(1 - (this.at - t) / lead) : hit + t - this.at;
  }
  /** How far its own act is, `t` s after the strike. In a big win they rise one after another, hang over the player, and come down all at once. */
  private acts(t: number): number {
    const own = (t - Math.max(this.all + this.lag, this.since)) * (this.since > 0 ? 1 : this.pace), M = V.grand, left = this.all + this.slam - t, { hit } = actLook[this.id].win;
    if (!this.slam || this.since > 0) return own;
    return left <= 0 ? hit - left : left < M.fall ? hit - left : Math.min(own, hit - M.fall);
  }
  /** the blows of its act */
  private count(life: number, dt: number): void {
    this.rang += dt;
    if (this.at < Infinity || life <= 0) return;
    const n = blows(this.id, life);
    if (n === this.beats) return;
    this.beats = n;
    // nothing flies off one that is in the dark, or on its way out of it, or turns back
    if (this.seen < 1 || this.back > -Infinity) return;
    this.rang = 0;
    this.h.beat(this);
  }
  private place(t: number, stay: number, cell: Cell, dt: number, card: number, turn: number): void {
    const { pose, body } = this, up = clamp01(t / J.upS), after = Math.max(0, t - J.upS), ring = Math.exp(-after * J.damp) * Math.cos(after * J.hz);
    const all = hump((t - this.all) / J.allS) * this.power, lit = stay * this.seen;
    this.gave = Math.min(J.giveS, this.gave + dt);
    const u = clamp01((t - this.at) / P.s), turning = u > 0;
    let k = lerp(1, this.near + (this.top - this.near) * this.power * ring, up) + J.all * (this.few ? J.crowd : 1) * all + J.give * bell(this.gave / J.giveS);
    k = lerp(k, 1, turning ? smooth(0, 1, u) : 1 - lit) + (turning ? P.grow * hump(u) : 0);
    // what it has won breathes and sways, from nothing
    const won = Math.max(0, t - this.at - P.s), alive = smooth(0, P.liveS, won) * stay;
    k += alive * P.beat * Math.sin(won * P.hz);
    // the one whose line is shown alone comes nearer; as it turns away from its cell it stands as the cell stood
    this.nigh = clamp01(this.nigh + (this.alone ? dt : -dt) / V.tour.s);
    k += V.tour.k * smooth(0, 1, this.nigh);
    if (t < 0) k = this.k0;
    // a big win's breath before they slam
    const M = V.grand, hang = this.slam && t < this.all + this.slam ? smooth(this.all + this.lag, this.all + this.slam - M.fall, t) : 0;
    k += M.nigh * hang;
    // the leap of a good win's crown
    const Z = V.leap;
    this.sprung += dt;
    const v = this.sprung / Z.s, high = v >= 1 ? 0 : v < Z.top ? outCubic(v / Z.top) : 1 - ((v - Z.top) / (1 - Z.top)) ** 3, r = this.sprung - Z.s, give = v < 1 || r > 1 ? 0 : Z.squash * Math.exp(-r * Z.damp) * Math.cos(r * Z.hz); // not-look: it falls faster and faster; a second later it stands still
    k += Z.k * high;
    // under the arch there is no room to leap up: it only comes nearer
    const room = this.dy > 0 ? Z.low : 1;
    this.prize.rotation = alive * P.sway * Math.sin((won * P.hz) / 2);
    const gone = this.off >= 0, { stood } = this, cx = gone ? stood.x : cell.x, cy = gone ? stood.y : cell.y, fit = gone ? stood.fit : cell.fit;
    const near = smooth(0, J.upS * 2, t) * lit, sx = lerp(gone ? stood.kx : cell.curve.x, 1, near) * k * fit, sy = lerp(gone ? stood.ky : cell.curve.y, 1, near) * k * fit;
    this.x = cx + pose.mx * fit + this.dx * near + M.shake * hang * Math.sin(t * M.hz + this.order);
    this.y = cy + pose.my * fit - J.hop * all - Z.up * room * high * lit + this.dy * near - (t < 0 ? this.y0 : 0);
    // in the top row it grows down: the counter over it never cuts it
    if (this.dy > 0) this.y = lerp(this.y, Math.max(this.y, LID + (SIZE[FACES[this.id]]![1] / 2) * sy * pose.ky * card), near);
    body.position.set(this.x, this.y);
    body.rotation = pose.turn;
    body.skew.y = F.skew * (1 - Math.min(1, turn)) * (t < 0 ? 1 : -1);
    body.alpha = stay;
    let wide = turn;
    if (turning) {
      const c = Math.cos(outCubic(u) * P.turns * Math.PI);
      wide = Math.max(P.edge, Math.abs(c));
      this.rig.visible = c > 0;
      this.prize.visible = c <= 0;
      this.prize.scale.set((ONE.x * this.gift) / fit);
      if (c <= 0 && !this.turned) {
        this.turned = true;
        this.gleam.texture = this.prize.texture;
        this.gleam.tint = N.white;
        this.h.born(this);
      }
    }
    body.scale.set(sx * pose.kx * wide * card * (1 + give / 2), sy * pose.ky * card * (1 - give));
    const D = J.shadow, lift = (k - 1) * D.up;
    this.shadow.position.set(cx, cy + (SIZE[FACES[this.id]]![1] * D.y + lift) * fit);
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
    s.alpha = a * (1 - u) ** 2 * cut(x, s.width / 2); // not-look: half of it
  }
  /** what shines in the symbol itself, in its own colour, and the ring that runs out of the blow of its act */
  private lit(stay: number): void {
    const { id, pose, lamp, echo } = this, on = this.turned ? 0 : stay, L = V.lamp, E = V.echo, big = this.beats === main(id), [x, y] = L.at[id], a = pose.glow * L.a * on, kx = this.body.scale.x, ky = Math.abs(this.body.scale.y);
    lamp.visible = a > 0;
    if (lamp.visible) {
      lamp.position.set(this.x + x * kx, this.y + y * ky);
      lamp.scale.set(L.k * (1 + pose.glow / 4));
      lamp.alpha = Math.min(1, a);
    }
    const beats = id === "heart", Z = E.heart;
    this.wave(echo, this.rang / E.s, beats ? Z.from : E.from, beats ? (big ? Z.to : Z.next) : big ? E.to : E.next, (big ? E.a : E.low) * on, this.x + x * kx, this.y + y * ky);
    echo.rotation = beats ? pose.turn : 0;
  }
  /** the light that runs over it, or over its prize; the white of the strike */
  private shimmer(t: number, stay: number): void {
    const { gleam, body, rig, prize } = this, flash = t < 0 ? 0 : 1 - clamp01(t / G.flashS), again = 1 - clamp01((t - this.all) / G.flashS), born = this.turned ? 1 - clamp01((t - this.at - P.s / 2) / G.flashS) : 0;
    const hot = this.turned ? born : t < this.all ? flash : again, run = ((t - this.all) % G.every) / G.s, white = hot > 0, seen = this.turned ? prize.visible : rig.visible;
    gleam.visible = seen && (white || (t > this.all && run < 1));
    if (!gleam.visible) return;
    const k = this.turned ? prize.scale.x : ONE.x;
    gleam.position.copyFrom(body.position);
    gleam.scale.set(body.scale.x * k, body.scale.y * k);
    gleam.rotation = body.rotation + (this.turned ? prize.rotation : 0);
    gleam.skew.y = body.skew.y;
    gleam.alpha = (white ? G.flash * hot : G.a) * stay;
    // its own jewel lights up, its gold is not bleached
    gleam.tint = this.turned ? N.white : mixTint(N.white, rigs[this.id].light, G.own);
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

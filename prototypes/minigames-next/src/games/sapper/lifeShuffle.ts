// The second way the field lives: the hats change places. Two go round each other, one in front, one behind, two pairs at once, three in
// a round, a whole row moves on; now and then they all hop. After «ИГРАТЬ» they leave their podiums, go round the field in a ring and
// land one after another on new ones. All closed hats look the same, so a hat that has come is simply the hat of that podium
// again (`settle`): the game never learns of it, and a finger always finds a hat where it taps. Numbers: design/parts/sapperLife.ts `shuffle`.
import { fly } from "../../fx/particles";
import { approach, clamp01, D2R, lerp, outQuad, smooth, TAU } from "../../fx/curves";
import { spotPool } from "../../fx/textures";
import { sapperLook } from "../../design/parts/sapper";
import { sapperLife } from "../../design/parts/sapperLife";
import { GIVEN, Life, type Act, type Actor, type LifeStage } from "./life";
import { light, type Part } from "./parts";

const S = sapperLife.shuffle, F = S.fly, O = S.opening, FX = sapperLife.fx, G = sapperLook.grid;

/** From its podium to another one: half an orbit, in front of the other or behind it. It stands there until the whole mix has come. */
const trip: Act = {
  run(a, t) {
    if (t < F.crouch) {
      a.squash += F.squat * outQuad(t / F.crouch);
      return false;
    }
    const u = clamp01((t - F.crouch) / a.time), e = lerp(u, smooth(0, 1, u), F.rush), turn = Math.PI * e, side = Math.sin(turn), way = (1 - Math.cos(turn)) / 2;
    const far = Math.hypot(a.dx, a.dy) || 1, wide = Math.abs(a.dx) >= Math.abs(a.dy) - 1;
    const bulge = a.high * side;
    // round a neighbour in the row: below it or above it; in the column: past its right or its left
    a.x = a.dx * way + (wide ? 0 : bulge * a.dir) + (wide ? bulge * a.dir * (-a.dy / far) : 0);
    a.y = a.dy * way + (wide ? bulge * a.front * Math.abs(a.dx / far) : 0);
    a.near = 1 + (a.front > 0 ? F.front : -F.back) * side;
    a.lit = 1 - (a.front > 0 ? 0 : F.dark * side);
    a.up = F.high * side;
    a.deg -= (Math.abs(a.dx) > 1 ? Math.sign(a.dx) : a.dir) * F.lean * Math.sin(2 * turn);
    if (u === 1 && !a.there) {
      a.there = true;
      a.land(1);
    }
    return false;
  },
};

export class ShuffleLife extends Life {
  private lights: Part[] = [];
  /** the hats on their way in this mix, and whose podium each goes to */
  private going: Actor[] = [];
  private to: Actor[] = [];
  private kept: number[] = [];
  /** until the next mix, s */
  private wait = 0;
  private turn = 0;
  /** quick pairs still to come one after another, and how quick */
  private fast = 0;
  private haste: { speed: number; rest: number; after: number } = S.again;
  private motes = 0;
  private lately = -1;
  /** seconds of the opening, -1: over; it was cut short: the hats go straight home */
  private intro = -1;
  private cut = false;
  private spin = 0;
  private share: number[] = [];
  private homes: Actor[] = [];
  private seat: number[] = [];
  private down: boolean[] = [];

  constructor(stage: LifeStage) {
    super(stage);
    for (const a of this.actors) {
      const l = light(spotPool(), S.wait.size, S.wait.size * (G.ring.h / G.ring.w)).stand(a.hat.x, a.hat.y);
      l.visible = false;
      this.lights.push(l);
      this.front.addChildAt(l, 0);
      this.share.push(0);
      this.seat.push(0);
      this.down.push(false);
      this.homes.push(a);
    }
  }
  protected override get busy(): boolean {
    return this.intro >= 0;
  }

  protected open(): void {
    const n = this.actors.length;
    this.intro = 0;
    this.cut = false;
    this.spin = 0;
    O.order.forEach((i, k) => {
      this.seat[i] = k;
      this.homes[i] = this.actors[O.order[(k + O.turns) % n]];
      this.share[i] = 0;
      this.down[i] = false;
    });
  }
  protected again(): void {
    // whatever was opened, the others change places anew
    this.hurry(S.again);
  }
  private hurry(q: typeof S.again | typeof S.quick): void {
    this.haste = q;
    this.fast = q.n;
    this.wait = 0;
  }
  protected stop(): void {
    this.cut = true;
    this.fast = 0;
  }

  protected direct(dt: number): void {
    const R = S.breath;
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i], k = a.level * a.idle;
      if (!k) continue;
      const w = Math.sin(TAU * (this.t / R.period - a.hat.col * R.col - a.hat.row * R.row));
      a.squash += R.squash * w * k;
      a.deg += R.deg * Math.cos(TAU * (this.t / R.period / 2 - a.hat.col * R.row)) * k;
    }
    if (this.intro >= 0) return this.round(dt);
    if (!this.on || this.going.length) return;
    this.wait -= dt;
    if (this.wait <= 0) this.mix();
  }

  // ---- the ring of the opening ----
  private round(dt: number): void {
    const t = (this.intro += dt), n = this.actors.length, H = O.home, C = O.ring;
    if (!this.cut) this.spin = O.turns * smooth(0, O.spin, t);
    let up = 0;
    for (let i = 0; i < n; i++) {
      const a = this.actors[i], k = this.seat[i], leave = O.crouch + k * O.out.step, back = H.at + k * H.step;
      if (this.cut) {
        this.share[i] = approach(this.share[i], 0, sapperLife.level.down, dt);
        if (this.share[i] < sapperLife.level.off) this.share[i] = 0;
      } else this.share[i] = t < back ? smooth(leave, leave + O.out.time, t) : 1 - smooth(back, back + H.time, t);
      const w = this.share[i], home = t < back ? a : this.homes[i], turn = (TAU * (k + this.spin)) / n + O.from * D2R, bx = home.hat.x - a.hat.x, by = home.hat.y - a.hat.y;
      const low = Math.sin(turn), land = t > back && !this.cut ? Math.sin(Math.PI * clamp01((t - back) / H.time)) : 0;
      if (t < leave) a.squash += F.squat * outQuad(clamp01((t - leave + O.crouch) / O.crouch));
      a.idle = 0;
      a.x = lerp(bx, C.x + C.w * Math.cos(turn) - a.hat.x, w);
      a.y = lerp(by, C.y + C.h * low - a.hat.y, w);
      a.up = F.high * w + H.high * land;
      a.near = 1 + O.near * low * w;
      a.lit = 1 - O.dark * (0.5 - 0.5 * low) * w;
      if (w > 0) up++;
      else if (t > back && !this.down[i] && !this.cut) {
        this.down[i] = true;
        a.land(1);
      }
      this.lamp(home, smooth(0, 1, w));
    }
    this.trail(dt);
    if (up || (t < O.crouch && !this.cut)) return;
    // all are down: each is the hat of the podium it stands on
    for (let i = 0; i < n; i++) this.going[i] = this.actors[i];
    for (let i = 0; i < n; i++) this.to[i] = t < H.at ? this.actors[i] : this.homes[i];
    this.settle();
    this.intro = -1;
    this.wait = O.end;
    if (!this.on) return;
    this.flash = 1;
    fly(this.sparks, FX.burst, C.x, C.y, O.stars);
  }

  // ---- the mixes ----
  private mix(): void {
    const free = this.actors.filter((a) => a.closed);
    if (free.length < 2) return void (this.wait = 1);
    if (this.fast > 0) {
      this.pair(free, this.haste.speed);
      this.wait = --this.fast ? this.haste.rest : this.haste.after;
      return;
    }
    const act = S.acts[this.turn++ % S.acts.length];
    this.wait = lerp(S.rest[0], S.rest[1], Math.random());
    if (act === "quick") return this.hurry(S.quick);
    if (act === "wave") {
      this.wave(free[Math.floor(Math.random() * free.length)].hat, S.wave.step, S.wave.high);
      this.wait = S.wave.after;
      return;
    }
    if (act === "row" && this.row(free)) return;
    if (act === "three" && free.length > 2) return this.three(free);
    this.pair(free, 1);
    if (act === "two") {
      const rest = free.filter((a) => !this.going.includes(a));
      if (rest.length > 1) this.pair(rest, 1);
    }
  }
  private pair(free: Actor[], speed: number): void {
    const list = free.filter((a) => a.hat.i !== this.lately), a = list[Math.floor(Math.random() * list.length)];
    // a neighbour, or the nearest there is
    const near = free.filter((b) => b !== a).sort((b, c) => this.far(a, b) - this.far(a, c)), b = near[Math.floor(Math.random() * Math.min(near.length, 3))];
    this.lately = a.hat.i;
    this.send(b, a, -1, speed);
    this.send(a, b, 1, speed);
  }
  private three(free: Actor[]): void {
    const a = free[Math.floor(Math.random() * free.length)], [b, c] = free.filter((x) => x !== a).sort((x, y) => this.far(a, x) - this.far(a, y));
    this.send(c, a, -1, 1, S.three.step * 2);
    this.send(b, c, 1, 1, S.three.step);
    this.send(a, b, 1, 1);
  }
  /** a row (or a column) of three closed hats moves one place on */
  private row(free: Actor[]): boolean {
    const lines = [0, 1, 2].flatMap((n) => [free.filter((a) => a.hat.row === n), free.filter((a) => a.hat.col === n)]).filter((l) => l.length === 3);
    const line = lines[Math.floor(Math.random() * lines.length)];
    if (!line) return false;
    if (Math.random() < 0.5) line.reverse();
    const [a, b, c] = line;
    this.send(c, a, -1, 1);
    this.send(b, c, 1, 1, S.row.step);
    this.send(a, b, 1, 1, S.row.step * 2);
    return true;
  }
  private far(a: Actor, b: Actor): number {
    return Math.hypot(a.hat.x - b.hat.x, a.hat.y - b.hat.y);
  }
  /** `a` goes to the podium of `b`, in front of the others or behind them (the ones behind are sent first: the last sent is drawn over the rest) */
  private send(a: Actor, b: Actor, front: 1 | -1, speed: number, delay = 0): void {
    const far = this.far(a, b), cols = a.hat.col + b.hat.col, side = cols > 2 ? -1 : 1;
    // past its neighbour on the side of the middle; the other one, on the side of the screen's edge, keeps closer
    a.begin(trip, delay, front * side, Math.max(F.min, Math.min(F.max, far * F.bulge)) * (front < 0 && cols !== 2 ? F.edge : 1));
    a.dx = b.hat.x - a.hat.x;
    a.dy = b.hat.y - a.hat.y;
    a.front = front;
    a.time = (F.time + (F.more * far) / 100) / speed;
    // over the other hats and their podiums, under the lights
    this.stage.field.setChildIndex(a.hat, this.stage.field.children.length - 2);
    this.going.push(a);
    this.to.push(b);
  }
  protected override after(): void {
    if (this.intro >= 0 || !this.going.length) return;
    let there = 0;
    for (let i = 0; i < this.going.length; i++) {
      const a = this.going[i];
      if (a.there) there++;
      this.lamp(this.to[i], a.there ? 0 : clamp01(a.at / F.crouch - 1));
    }
    this.trail(1 / 60);
    if (there === this.going.length) this.settle();
  }
  /** Every hat of the mix has come: it is the hat of its new podium now, and looks no different. */
  private settle(): void {
    for (let i = 0; i < this.going.length; i++) this.going[i].give(this.kept, i * GIVEN);
    for (let i = 0; i < this.going.length; i++) {
      const b = this.to[i];
      b.take(this.kept, i * GIVEN);
      b.x = b.y = b.up = 0;
      b.near = b.lit = 1;
      this.lights[b.hat.i].visible = false;
    }
    this.going.length = this.to.length = 0;
  }
  /** the light on a podium that waits for its hat */
  private lamp(a: Actor, k: number): void {
    const l = this.lights[a.hat.i];
    l.alpha = S.wait.alpha * k;
    l.visible = k > 0;
  }
  /** a glint now and then behind every hat in the air */
  private trail(dt: number): void {
    this.motes += dt;
    if (this.motes < F.motes) return;
    this.motes = 0;
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i];
      if (a.up > F.high / 4) fly(this.sparks, FX.trail, a.hat.x + a.x, a.hat.y + a.y - a.up + G.turnY / 2, 1, { exact: true });
    }
  }
}

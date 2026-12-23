// The clockwork of «Завод» as a whole: its works (windWorks.ts: every part on springs of its own), fire round it, a light for every pair of lamps. It is thrown in
// from the glass, pushed by every tap, draws breath, bursts and dives into the console's stone. Every move is written here
// as a function of the time or a spring; nothing is made after the constructor.
import { Container, type Sprite } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { windLook } from "../../design/parts/reelsWind";
import { worksLook } from "../../design/parts/reelsWorks";
import { approach, bell, clamp01, inCubic, lerp, outCubic, TAU } from "../../fx/curves";
import { spr } from "./parts";
import { WindFire } from "./windFire";
import { type Mood, smear, Works } from "./windWorks";

const L = windLook, D = L.dial, F = L.fire, LAND = worksLook.land, N = L.colors, FULL = reelsLook.wind.full;
export type { Mood };

export class Dial {
  readonly body = new Container({ label: "windDial" });
  readonly works = new Works();
  /** what shines on it, for the layer of the lights */
  readonly lights = new Container({ label: "windDialLights" });
  readonly fire = new WindFire();
  private readonly heart = spr("rl_glow");
  private readonly dots: Sprite[] = [];
  private readonly lit = new Float32Array(FULL);
  private readonly born = new Float32Array(FULL).fill(1);
  /** where it stands, how big it is there, where it dives to */
  private x = 0;
  private y = 0;
  private fit = 1;
  private toX = 0;
  private toY = 0;
  private t = -1;
  private out = -1;
  /** the push of a blow, on a spring */
  private k = 0;
  private kv = 0;
  /** what a tap turns all of it by, against the gear */
  private twist = 0;
  private twistV = 0;
  private leanX = 0;
  private leanY = 0;
  /** its size in this mood; the fire thrown on it */
  private mood = 1;
  private fuel = 0;
  private power = 0;
  private fill = 0;
  private clock = 0;
  private struck = false;
  /** it draws breath: since when, how big it was then */
  private breathT = -1;
  private breathK = 1;

  constructor() {
    this.body.addChild(this.works);
    this.heart.tint = N.honey;
    for (let i = 0; i < FULL; i++) {
      const s = spr("rl_glow");
      s.tint = N.warm;
      this.dots.push(s);
    }
    this.lights.addChild(this.heart, ...this.dots, this.works.glint);
    for (const s of this.lights.children) s.blendMode = "add";
    this.show(false);
  }
  private show(on: boolean): void {
    this.body.visible = this.lights.visible = this.fire.visible = on;
  }
  place(x: number, y: number, fit: number, toX: number, toY: number): void {
    this.x = x;
    this.y = y;
    this.fit = fit;
    this.toX = toX;
    this.toY = toY;
  }
  get on(): boolean {
    return this.t >= 0;
  }
  /** it stands there and takes blows */
  get stands(): boolean {
    return this.t >= D.inS && this.out < 0;
  }
  get size(): number {
    return this.fit;
  }
  open(): void {
    if (this.on && this.out < 0) return;
    this.t = 0;
    this.out = -1;
    this.twist = this.twistV = this.k = this.kv = this.fuel = this.power = this.fill = this.leanX = this.leanY = 0;
    this.mood = 1;
    this.lit.fill(0);
    this.struck = false;
    this.breathT = -1;
    this.works.fresh();
    this.show(true);
  }
  /** it dives into the stone */
  close(): void {
    if (!this.on || this.out >= 0) return;
    this.out = 0;
    this.works.shut();
  }
  /** a tap from (x, y): the gear is thrown a tooth further, the dial is pushed in and leans to the finger */
  hit(x: number, y: number, poke: boolean): void {
    // it holds its breath: nothing moves it
    if (this.breathT >= 0) return;
    this.kv += D.push;
    this.twistV -= D.twist;
    this.fuel = Math.max(this.fuel, F.tap);
    const dx = x - this.x, dy = y - this.y, r = Math.hypot(dx, dy) || 1;
    this.leanX = dx / r;
    this.leanY = dy / r;
    if (poke) this.works.poke();
    else this.works.tap(this.leanX, this.leanY);
  }
  stage(): void {
    this.kv += D.stage;
    this.fuel = F.stage;
  }
  /** it bursts out of its breath */
  burst(): void {
    this.breathT = -1;
    this.kv = D.storm.pop;
    this.fuel = F.storm;
    this.works.burst();
  }
  /** a blow of the storm: all of it is thrown open and slams shut */
  pulse(): void {
    this.fuel = Math.max(this.fuel, F.tap);
    this.works.clap(worksLook.clap.beat);
  }
  /** what its parts have struck in this frame it feels: thrown the way of the blow, a little bigger with each */
  private felt(): void {
    const { works } = this;
    if (works.clapped) this.kv += LAND.clap;
    for (let i = 0; i < works.hits; i++) {
      const k = works.hitK[i];
      if (!k) continue;
      const x = works.hitX[i], y = works.hitY[i], r = Math.hypot(x, y) || 1;
      this.leanX = (-x / r) * LAND.lean * k;
      this.leanY = (-y / r) * LAND.lean * k;
      if (k === 1) this.kv = -D.storm.pop / 2;
      else this.kv += LAND.push;
    }
  }
  /** `heat`: how far it is wound, 0..1 (the taps it holds, of all); `fill`: how much of the ring is alight. True in the frame it strikes its place, or the stone. */
  step(dt: number, mood: Mood, heat: number, fill: number): boolean {
    if (!this.on) return false;
    this.t += dt;
    this.clock += dt;
    if (this.out >= 0) this.out += dt;
    const h = Math.min(dt, 0.033), S = D.spring, storm = mood === "storm", breath = mood === "breath"; // not-look: a long frame does not throw the spring
    this.twistV += (-this.twist * S.stiff - this.twistV * S.damp) * h;
    this.twist += this.twistV * h;
    this.kv += (-this.k * S.stiff - this.kv * S.damp) * h;
    this.k += this.kv * h;
    this.leanX = approach(this.leanX, 0, S.damp / 2, dt);
    this.leanY = approach(this.leanY, 0, S.damp / 2, dt);
    if (breath && this.breathT < 0) {
      this.breathT = this.k = this.kv = this.twist = this.twistV = 0;
      this.breathK = this.mood;
    }
    if (breath) {
      // it jams, is drawn in quicker and quicker, and is still
      this.breathT += dt;
      this.mood = lerp(this.breathK, D.breath.k, inCubic((this.breathT - worksLook.jam) / worksLook.move.suck.s));
    } else this.mood = approach(this.mood, storm ? D.storm.k : 1 + D.swell * heat, F.rate, dt);
    const now = !this.struck && this.t >= D.inS;
    if (now) {
      this.struck = true;
      this.kv += D.slam;
    }
    this.works.step(dt, mood, heat * worksLook.taps.all, heat);
    this.felt();
    this.draw(heat);
    this.burn(dt, storm, breath, heat, fill);
    if (this.out < D.outS) return now;
    this.t = this.out = -1;
    this.show(false);
    return true;
  }
  private draw(heat: number): void {
    const u = clamp01(this.t / D.inS), q = clamp01((this.out - D.liftS) / (D.outS - D.liftS)), go = inCubic(q), up = D.lift * bell(this.out / (2 * D.liftS)), { body, lights, fire } = this;
    const k = this.fit * lerp(D.from, 1, inCubic(u)) * (this.mood + this.k) * lerp(1, D.away, go) * (1 + up);
    // it crouches back and up a little before it dives
    const x = lerp(this.x, this.toX, go) + this.leanX * D.lean * D.ring, y = lerp(this.y, this.toY, go) - L.dive.bow * outCubic(this.out / D.liftS) * (1 - go) + this.leanY * D.lean * D.ring;
    body.position.set(x, y);
    body.scale.set(k);
    body.rotation = D.turnIn * (1 - outCubic(u)) + D.spinOut * go + D.crouch * outCubic(this.out / D.liftS) * (1 - go) + this.twist;
    body.alpha = clamp01(u * 12); // not-look: solid at once; it goes into the stone as solid
    lights.position.copyFrom(body.position);
    lights.scale.set(k);
    lights.alpha = body.alpha;
    fire.position.copyFrom(body.position);
    fire.scale.set(k);
    // drawn out along its way down
    if (q > 0) {
      const dx = this.toX - this.x, dy = this.toY - this.y, r = Math.hypot(dx, dy) || 1;
      smear(body, x, y, body.rotation, k, dx / r, dy / r, 1 + D.long * go, 1 - (D.long / 2) * go);
    }
    this.heart.scale.set(D.heart.k * (1 + this.fuel / 2));
    this.heart.alpha = Math.min(1, D.heart.a + D.heart.more * (heat + this.fuel));
  }
  private burn(dt: number, storm: boolean, breath: boolean, heat: number, fill: number): void {
    const { ring, flow } = this.fire, P = D.dots;
    this.fuel = approach(this.fuel, 0, F.damp, dt);
    this.power = approach(this.power, breath ? F.breath : storm ? (this.works.whole ? F.storm : F.flung) : lerp(F.power[0], F.power[1], heat), F.rate, dt);
    this.fill = approach(this.fill, storm || breath ? 1 : fill, F.rate * 2, dt);
    ring[0] = F.r + this.works.open;
    ring[2] = this.fill > 0.995 ? 1 : this.fill; // not-look: as good as closed
    ring[3] = this.power + this.fuel; // not-look: the fourth number, the power
    const fast = storm ? F.stormK : 1;
    flow[0] += lerp(F.climb[0], F.climb[1], heat) * fast * dt;
    // sucked back while it draws breath
    flow[1] += lerp(F.swirl[0], F.swirl[1], heat) * (breath ? -2 : fast) * dt / 4; // not-look: rounds of the ring
    flow[2] = clamp01(heat);
    flow[3] = this.body.alpha * clamp01(this.t / D.inS); // not-look: the fourth number, all of it
    for (let i = 0; i < FULL; i++) {
      const on = storm || i < Math.floor(fill * FULL + 0.001); // not-look: the rounding of a share
      if (on && !this.lit[i]) this.born[i] = 0;
      this.lit[i] = on ? 1 : 0;
      this.born[i] = Math.min(1, this.born[i] + dt / P.popS);
      const s = this.dots[i], a = -Math.PI / 2 + ((i + 0.5) / FULL) * TAU, r = P.r * D.ring + this.works.open;
      s.position.set(Math.cos(a) * r, Math.sin(a) * r);
      s.alpha = approach(s.alpha, on ? 1 : P.off, P.rate, dt);
      s.scale.set(P.k * (1 + P.pop * bell(this.born[i]) * (1 - this.born[i])));
    }
  }
}

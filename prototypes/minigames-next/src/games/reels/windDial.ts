// The clockwork of «Завод» as a whole: its works (windWorks.ts: every part a sprite of its own), fire round it. It is thrown up out of the console's stone, squeezed by every
// tap, draws breath, bursts and dives back into the stone. It stands straight: blows change its size, never its place. Every move is written here
// as a function of the time or a spring; nothing is made after the constructor.
import { Container } from "pixi.js";
import { windLook } from "../../design/parts/reelsWind";
import { worksLook } from "../../design/parts/reelsWorks";
import { approach, bell, clamp01, inCubic, lerp, outCubic, TAU } from "../../fx/curves";
import { spr } from "./parts";
import { WindFire } from "./windFire";
import { smear } from "./windPart";
import { type Mood, Works } from "./windWorks";

const L = windLook, D = L.dial, F = L.fire, BREATH = worksLook.breath, N = L.colors;
export type { Mood };

export class Dial {
  readonly body = new Container({ label: "windDial" });
  readonly works = new Works();
  /** what shines on it, for the layer of the lights */
  readonly lights = new Container({ label: "windDialLights" });
  readonly fire = new WindFire();
  private readonly heart = spr("rl_glow");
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
  /** the frame of the touch: it stands pressed in, no spring moves it yet */
  private held = false;
  /** it tips to the finger, turns round under it, each on its spring; how hard it trembles, strained */
  private leanX = 0;
  private leanY = 0;
  private leanVX = 0;
  private leanVY = 0;
  private roll = 0;
  private rollV = 0;
  private heat = 0;
  private strain = 0;
  /** the taps that came while it was thrown in */
  private early = 0;
  /** its size in this mood; the fire thrown on it */
  private mood: number = D.size;
  private fuel = 0;
  private power = 0;
  /** the stone's own light while its parts are out */
  private glow = 0;
  /** how hard its heart beats for the first tap, 0..1 */
  private asks = 0;
  private clock = 0;
  /** its size as it is drawn */
  private wide = 0;
  private struck = false;
  /** it draws breath: since when, how big it was then */
  private breathT = -1;
  private breathK = 1;

  constructor() {
    this.body.addChild(this.works);
    this.heart.tint = N.honey;
    for (const s of this.works.shine) s.tint = N.warm;
    this.lights.addChild(this.heart, ...this.works.shine);
    for (const s of this.lights.children) s.blendMode = "add";
    this.show(false);
  }
  private show(on: boolean): void {
    this.body.visible = this.lights.visible = this.fire.visible = on;
  }
  /** `side`: half of the screen; `roof`, `foot`: where the counter ends, where the console begins */
  place(x: number, y: number, fit: number, toX: number, toY: number, side: number, roof: number, foot: number): void {
    this.works.side = side / fit;
    this.works.roof = (y - roof) / fit;
    this.works.floor = (foot - y) / fit;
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
  /** where its lower edge is now */
  get foot(): number {
    return this.body.position.y + (D.ring / 2) * this.wide;
  }
  open(): void {
    if (this.on && this.out < 0) return;
    this.t = 0;
    this.out = -1;
    this.k = this.kv = this.fuel = this.power = this.glow = this.leanX = this.leanY = this.leanVX = this.leanVY = this.roll = this.rollV = this.heat = this.strain = this.early = this.asks = 0;
    this.mood = D.size;
    this.struck = this.held = false;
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
  /** a tap from (x, y): the dial is pressed in and tips to the finger, the key is turned, what lies under the finger jumps loose; `poke`: the glove's, which (-1: a finger) */
  hit(x: number, y: number, poke: number): void {
    const T = D.tip, V = D.roll.v, h = this.heat, dx = (x - this.x) / this.fit, dy = (y - this.y) / this.fit, r = Math.hypot(dx, dy) || 1, ux = dx / r, uy = dy / r;
    // it holds its breath: nothing moves it
    if (this.breathT >= 0) return;
    // pressed at once, in the frame of the touch; the next tap finds it where it is and presses it again
    const out = this.works.out, all = out ? D.apart : 1;
    this.k = Math.min(this.k, -lerp(D.press[0], D.press[1], h) * all);
    this.kv = 0;
    this.held = true;
    const m = Math.min(1, T.near + r / T.reach) * (1 + T.more * h) * all;
    this.leanX = ux * m;
    this.leanY = uy * m;
    this.leanVX = this.leanVY = 0;
    // the parts are out: it drives them home
    if (out) return this.works.drive(dx, dy);
    this.rollV = (ux > 0 ? 1 : -1) * lerp(V[0], V[1], h);
    this.fuel = Math.max(this.fuel, poke < 0 ? lerp(F.tap[0], F.tap[1], h) : L.glove.fire[poke % L.glove.fire.length]);
    this.works.knock(ux, uy, r, h);
    if (poke >= 0) this.works.poke(poke);
    else this.works.tap();
  }
  /** a tap while it is thrown in: the key is turned as soon as it stands */
  wait(): void {
    if (this.on && this.out < 0) this.early++;
  }
  stage(): void {
    this.fuel = F.stage;
  }
  /** it bursts out of its breath */
  burst(): void {
    this.breathT = -1;
    this.kv = D.storm.pop;
    this.fuel = F.storm;
    this.works.burst();
  }
  /** `heat`: how far it is wound, 0..1 (the taps it holds, of all). True in the frame it strikes its place, or the stone. */
  step(dt: number, mood: Mood, heat: number): boolean {
    if (!this.on) return false;
    this.t += dt;
    this.clock += dt;
    if (this.out >= 0) this.out += dt;
    const S = D.spring, storm = mood === "storm", breath = mood === "breath";
    const T = D.tip, Z = D.roll;
    if (!this.held) for (let left = Math.min(dt, 0.05); left > 0; left -= worksLook.step) { // not-look: a long frame does not throw the spring
      const h = Math.min(left, worksLook.step);
      this.kv += (-this.k * S.stiff - this.kv * S.damp) * h;
      this.k += this.kv * h;
      this.leanVX += (-this.leanX * T.stiff - this.leanVX * T.damp) * h;
      this.leanX += this.leanVX * h;
      this.leanVY += (-this.leanY * T.stiff - this.leanVY * T.damp) * h;
      this.leanY += this.leanVY * h;
      this.rollV += (-this.roll * Z.stiff - this.rollV * Z.damp) * h;
      this.roll += this.rollV * h;
    }
    this.held = false;
    this.heat = clamp01(heat);
    this.works.leanX = this.leanX;
    this.works.leanY = this.leanY;
    if (breath && this.breathT < 0) {
      this.breathT = this.k = this.kv = 0;
      this.breathK = this.mood;
    }
    if (breath) {
      // it jams, is drawn in quicker and quicker, and is still
      this.breathT += dt;
      this.mood = lerp(this.breathK, D.breath.k, inCubic((this.breathT - BREATH.jam - BREATH.hold) / worksLook.move.suck.s));
    } else this.mood = approach(this.mood, storm ? (this.works.whole ? D.storm.k : D.storm.out) : D.size + D.swell * heat, storm ? D.storm.rate : F.rate, dt);
    const now = !this.struck && this.t >= D.inS;
    if (now) {
      this.struck = true;
      this.kv += D.slam;
      if (this.early) this.works.tap(this.early);
    }
    this.works.step(dt, mood, heat * worksLook.taps.all, heat);
    // what its parts have struck it feels
    this.kv += this.works.feel;
    // the key is let go: it is thrown at the eye and all the fire with it
    if (this.works.locked) {
      this.kv += D.storm.peak;
      this.fuel = F.fuel;
      this.power = F.storm;
      this.mood = D.storm.k;
    }
    // drawn in, it can hardly hold itself
    const tight = breath ? BREATH.tremble * clamp01((this.breathT - BREATH.jam - BREATH.hold - worksLook.move.suck.s) / worksLook.move.suck.s) : 0;
    this.strain = breath ? tight : approach(this.strain, storm || this.out >= 0 ? 0 : D.tremble * heat * heat, F.rate, dt);
    this.draw(dt, heat);
    this.burn(dt, storm, breath, heat);
    if (this.out < D.outS) return now;
    this.t = this.out = -1;
    this.show(false);
    return true;
  }
  private draw(dt: number, heat: number): void {
    const u = clamp01(this.t / D.inS), low = 1 - Math.pow(u, D.rise), q = clamp01((this.out - D.liftS) / (D.outS - D.liftS)), go = inCubic(q), up = D.lift * bell(this.out / (2 * D.liftS)), { body, lights, fire } = this;
    this.asks = approach(this.asks, this.works.begs && this.out < 0 ? 1 : 0, D.beg.rate, dt);
    const beat = 1 + this.asks * D.beg.k * Math.max(0, Math.sin(this.t * D.beg.hz * TAU)), k = this.fit * lerp(1, D.from, low) * (this.mood + this.k) * lerp(1, D.away, go) * (1 + up) * beat;
    this.wide = k;
    // it crouches back and up a little before it dives
    const down = low + (1 - low) * go, x = lerp(this.x, this.toX, down) + this.leanX * D.tip.x, y = lerp(this.y, this.toY, down) - L.dive.bow * outCubic(this.out / D.liftS) * (1 - go) + this.leanY * D.tip.x + this.strain * Math.sin(this.clock * D.trembleHz);
    body.position.set(x, y);
    body.scale.set(k);
    body.rotation = D.turnIn * low + D.spinOut * go + D.crouch * outCubic(this.out / D.liftS) * (1 - go) + this.roll;
    body.alpha = clamp01(u * 12); // not-look: solid at once; it goes into the stone as solid
    lights.position.copyFrom(body.position);
    lights.scale.set(k);
    lights.alpha = body.alpha;
    fire.position.copyFrom(body.position);
    fire.scale.set(k);
    // drawn out along its way, up or down
    const far = q > 0 ? go : bell(u);
    if (far > 0) {
      const dx = this.toX - this.x, dy = this.toY - this.y, r = Math.hypot(dx, dy) || 1;
      smear(body, x, y, body.rotation, k, dx / r, dy / r, 1 + D.long * far, 1 - (D.long / 2) * far);
    }
    this.heart.scale.set(D.heart.k * (1 + this.fuel / 2));
    this.glow = approach(this.glow, this.works.out ? D.heart.out : 0, D.heart.rate, dt);
    this.heart.alpha = Math.min(1, D.heart.a + D.heart.more * (heat + this.fuel) + this.glow);
  }
  private burn(dt: number, storm: boolean, breath: boolean, heat: number): void {
    const { ring, flow } = this.fire;
    this.fuel = approach(this.fuel, 0, F.damp, dt);
    this.power = approach(this.power, breath ? F.breath : storm ? (this.works.whole ? F.storm : F.flung) : lerp(F.power[0], F.power[1], heat), F.rate, dt);
    // while the parts are out it burns round the plate, and goes out with the dial as it shuts
    ring[0] = this.works.out ? Math.min(F.core + this.works.open / 8, F.r + this.works.open) : F.r + this.works.open; // not-look: hardly at all
    ring[2] = this.power + this.fuel;
    this.works.blaze = ring[2];
    const fast = storm ? F.stormK : 1;
    flow[0] += lerp(F.climb[0], F.climb[1], heat) * fast * dt;
    // sucked back while it draws breath
    flow[1] += lerp(F.swirl[0], F.swirl[1], heat) * (breath ? -2 : fast) * dt / 4; // not-look: rounds of the ring
    flow[2] = clamp01(heat);
    // round the parts that are out there is none
    flow[3] = this.body.alpha * clamp01(this.t / D.inS) * clamp01((this.power + this.fuel) * F.show); // not-look: the fourth number, all of it
  }
}

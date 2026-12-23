// The clockwork of «Завод»: a white enamel dial with a jewelled gear in it, fire round it, a light for every pair of lamps. It is thrown in from the glass, every tap
// throws the gear a tooth further on its spring, it draws breath, runs wild in the storm and dives into the console's stone. Every move is written here
// as a function of the time or a spring; nothing is made after the constructor.
import { Container, type Sprite, type Texture } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { windLook } from "../../design/parts/reelsWind";
import { approach, bell, clamp01, inCubic, lerp, outCubic, TAU } from "../../fx/curves";
import { bake, middle, round, spr } from "./parts";
import { WindFire } from "./windFire";

const L = windLook, D = L.dial, F = L.fire, N = L.colors, FULL = reelsLook.wind.full;
export type Mood = "wind" | "breath" | "storm";

const pitTex = (): Texture => bake("rl:windPit", D.pit, D.pit, (c) => {
  const r = D.pit / 2, g = c.createRadialGradient(r, r, 0, r, r, r);
  for (const [o, color] of D.pitStops) g.addColorStop(o, color);
  round(c, r, r, r, g);
});

export class Dial {
  readonly body = new Container({ label: "windDial" });
  /** what shines on it, for the layer of the lights */
  readonly lights = new Container({ label: "windDialLights" });
  readonly fire = new WindFire();
  private readonly ring = spr("rl_wd_dial");
  private readonly gear = spr("rl_wd_gear");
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
  /** the gear: where it is to be thrown to, where it is, its speed */
  private goal = 0;
  private at = 0;
  private v = 0;
  /** the push of a blow, on a spring */
  private k = 0;
  private kv = 0;
  private leanX = 0;
  private leanY = 0;
  /** its size in this mood; the fire thrown on it */
  private mood = 1;
  private fuel = 0;
  private power = 0;
  private fill = 0;
  private clock = 0;
  private struck = false;

  constructor() {
    const pit = middle(pitTex());
    this.ring.scale.set(D.ring / this.ring.texture.width);
    this.gear.scale.set(D.gear / this.gear.texture.width);
    this.body.addChild(pit, this.ring, this.gear);
    this.heart.tint = N.honey;
    for (let i = 0; i < FULL; i++) {
      const a = -Math.PI / 2 + ((i + 0.5) / FULL) * TAU, s = spr("rl_glow", Math.cos(a) * D.dots.r * D.ring, Math.sin(a) * D.dots.r * D.ring);
      s.tint = N.warm;
      this.dots.push(s);
    }
    this.lights.addChild(this.heart, ...this.dots);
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
    this.goal = this.at = this.v = this.k = this.kv = this.fuel = this.power = this.fill = this.leanX = this.leanY = 0;
    this.mood = 1;
    this.lit.fill(0);
    this.struck = false;
    this.show(true);
  }
  /** it dives into the stone */
  close(): void {
    if (this.on && this.out < 0) this.out = 0;
  }
  /** a tap from (x, y): the gear is thrown a tooth further, the dial is pushed in and leans to the finger */
  hit(x: number, y: number): void {
    this.goal += D.bite;
    this.kv += D.push;
    this.fuel = Math.max(this.fuel, F.tap);
    const dx = x - this.x, dy = y - this.y, r = Math.hypot(dx, dy) || 1;
    this.leanX = dx / r;
    this.leanY = dy / r;
  }
  stage(): void {
    this.kv += D.stage;
    this.fuel = F.stage;
  }
  /** it bursts out of its breath */
  burst(): void {
    this.kv = D.storm.pop;
    this.fuel = F.storm;
  }
  /** `heat`: how far it is wound, 0..1; `fill`: how much of the ring is alight. True in the frame it strikes its place, or the stone. */
  step(dt: number, mood: Mood, heat: number, fill: number): boolean {
    if (!this.on) return false;
    this.t += dt;
    this.clock += dt;
    if (this.out >= 0) this.out += dt;
    const h = Math.min(dt, 0.033), S = D.spring, storm = mood === "storm", breath = mood === "breath"; // not-look: a long frame does not throw the spring
    this.goal += (storm ? D.storm.spin : breath ? D.breath.back : lerp(D.idle[0], D.idle[1], heat)) * dt;
    this.v += ((this.goal - this.at) * D.stiff - this.v * D.damp) * h;
    this.at += this.v * h;
    this.kv += (-this.k * S.stiff - this.kv * S.damp) * h;
    this.k += this.kv * h;
    this.leanX = approach(this.leanX, 0, S.damp / 2, dt);
    this.leanY = approach(this.leanY, 0, S.damp / 2, dt);
    this.mood = approach(this.mood, storm ? D.storm.k : breath ? D.breath.k : 1 + D.swell * heat, F.rate, dt);
    const now = !this.struck && this.t >= D.inS;
    if (now) {
      this.struck = true;
      this.kv += D.slam;
    }
    this.draw(storm, breath, heat);
    this.burn(dt, storm, breath, heat, fill);
    if (this.out < D.outS) return now;
    this.t = this.out = -1;
    this.show(false);
    return true;
  }
  private draw(storm: boolean, breath: boolean, heat: number): void {
    const u = clamp01(this.t / D.inS), q = clamp01(this.out / D.outS), go = inCubic(q), { body, lights, fire } = this;
    const beat = storm ? D.storm.beat * Math.sin(this.clock * D.storm.hz * TAU) : 0, k = this.fit * lerp(D.from, 1, inCubic(u)) * (this.mood + this.k + beat) * lerp(1, D.away, go);
    const shake = breath ? D.breath.shiver * Math.sin(this.clock * D.breath.hz) : 0;
    // it leaps up a little before it dives
    const x = lerp(this.x, this.toX, go) + shake + this.leanX * D.lean * D.ring, y = lerp(this.y, this.toY, go) - L.dive.bow * bell(q) * (1 - q) + this.leanY * D.lean * D.ring;
    body.position.set(x, y);
    body.scale.set(k);
    body.rotation = D.turnIn * (1 - outCubic(u)) + D.spinOut * go;
    body.alpha = clamp01(u * 2) * (1 - clamp01(q * 4 - 3)); // not-look: it is gone in the last quarter of its way
    lights.position.copyFrom(body.position);
    lights.scale.copyFrom(body.scale);
    lights.alpha = body.alpha;
    this.gear.rotation = this.at;
    this.ring.rotation = -this.at * D.ringTurn;
    fire.position.copyFrom(body.position);
    fire.scale.copyFrom(body.scale);
    this.heart.scale.set(D.heart.k * (1 + this.fuel / 2));
    this.heart.alpha = Math.min(1, D.heart.a + D.heart.more * (heat + this.fuel));
  }
  private burn(dt: number, storm: boolean, breath: boolean, heat: number, fill: number): void {
    const { ring, flow } = this.fire, P = D.dots;
    this.fuel = approach(this.fuel, 0, F.damp, dt);
    this.power = approach(this.power, breath ? F.breath : storm ? F.storm : lerp(F.power[0], F.power[1], heat), F.rate, dt);
    this.fill = approach(this.fill, storm || breath ? 1 : fill, F.rate * 2, dt);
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
      const s = this.dots[i];
      s.alpha = approach(s.alpha, on ? 1 : P.off, P.rate, dt);
      s.scale.set(P.k * (1 + P.pop * bell(this.born[i]) * (1 - this.born[i])));
    }
  }
}

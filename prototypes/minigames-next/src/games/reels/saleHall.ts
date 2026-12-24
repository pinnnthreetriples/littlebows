// The hall of the discount's stage (sale.ts): a honey wall with clockwork, a floor that shines, white silk drapes at the sides, and behind the chests a great
// fan of cards (saleFan.ts): it opens card by card as the velvet parts, feels every chest that falls and every purchase as a wave through its blades.
// The fan steps back into the shade once it stands, so that the chests are the brightest: behind each lies a warm light that leaps up as it lands.
// The drapes swing after the velvet and after the blows. The lights lie last: with the wheel of light of a purchase they are one draw call.
import { Container, Sprite, Texture } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { prizeLook } from "../../design/parts/reelsPrize";
import { clamp01, flash, mixTint, outBack, smooth } from "../../fx/curves";
import { spr } from "./parts";
import { Fan } from "./saleFan";

const C = reelsLook.sale, G = prizeLook.stage, H = prizeLook.hall, F = H.fan, D = H.drape, W = H.warm, STAGE = reelsLook.stage.w, MID = STAGE / 2;

/** when the last blade is in its place, s */
const READY = F.open.at + ((F.n - 1) / 2) * F.open.lag + F.open.s;

export class Hall {
  readonly body = new Container({ label: "far" });
  private readonly back = spr("rl_sc_back");
  private readonly floor = spr("rl_sc_floor");
  private readonly fan = new Fan(F, () => {});
  /** the left one, the right one; the same two mirrored at their outer edge: silk is there too when they swing inwards */
  private readonly drapes = [spr("rl_sl_drape"), spr("rl_sl_drape"), spr("rl_sl_drape"), spr("rl_sl_drape")] as const;
  /** The dark beside the stage: a wide screen would show the fan's ends there. It lies over the hall and its lights, with the podium's pictures (one draw call). */
  readonly wings = new Container({ label: "wings" });
  /** where the screen is wider than the stage, its sides sink into that dark */
  private readonly edges = [spr("rl_shade"), spr("rl_shade", STAGE)];
  readonly light = spr("rl_glow");
  /** a slow wheel of light behind the chests */
  private readonly rays = spr("rl_bw_rays");
  /** the light on the floor before the podium */
  private readonly pool = spr("rl_glow");
  /** the warm light behind each chest; how much of it there is, how much there is to be */
  private readonly warm: Sprite[] = [];
  private readonly heat = new Float32Array(C.n);
  private readonly want = new Float32Array(C.n);
  /** s since the fan began to open; below 0 it waits */
  private since = 0;
  /** 1: the hall is lit for a purchase, the fan in its full colours */
  glad = 0;
  private t = 0;
  private k = 1;
  private dark = 0;
  /** s since the blow of a purchase */
  private flare = Infinity;
  /** how the silk hangs: rad, rad a second */
  private readonly hang = { a: 0, v: 0 };
  constructor() {
    this.back.anchor.set(0);
    this.floor.anchor.set(0);
    this.drapes.forEach((s, i) => {
      s.anchor.set(1, 0);
      s.x = i % 2 ? STAGE + D.out : -D.out;
    });
    for (const s of this.edges) {
      s.tint = reelsLook.stage.back;
      s.alpha = H.edge.a;
    }
    // under the wings: only the half within the stage is seen
    this.wings.addChild(...this.edges);
    for (let i = 0; i < 2; i++) {
      const s = new Sprite(Texture.WHITE);
      s.tint = reelsLook.stage.back;
      s.x = i ? STAGE : -H.wing;
      this.wings.addChild(s);
    }
    this.light.tint = G.light.tint;
    this.pool.tint = G.pool.tint;
    this.rays.tint = G.rays.tint;
    for (let i = 0; i < C.n; i++) {
      const s = spr("rl_glow");
      s.tint = W.tint;
      this.warm.push(s);
    }
    for (const s of [this.light, this.rays, this.pool, ...this.warm]) s.blendMode = "add";
    this.body.addChild(this.back, this.floor, this.fan.body, ...this.drapes, this.light, this.rays, this.pool, ...this.warm);
  }
  /** 0: the hall in its own light, 1: it stands back in the shade behind a purchase */
  get dusk(): number {
    return this.dark;
  }
  set dusk(v: number) {
    if (v === this.dark) return;
    this.dark = v;
    this.fan.body.tint = mixTint(0xffffff, F.dusk, v); // not-look: no tint
    this.back.tint = mixTint(0xffffff, H.dusk, v); // not-look: no tint
    for (const s of this.drapes) s.tint = this.back.tint;
  }
  /** `top`: the arch's foot; `base`: the chests' feet; `low`: the foot of all; `k`: the stage's size of things; `wide`: the screen's width */
  place(top: number, base: number, low: number, k: number, wide: number): void {
    const B = C.back, wall = B.h * (STAGE / B.w), edge = base - C.horizon * k;
    this.k = k;
    // the wall stands on the floor's far edge: on a short phone its top goes up behind the arch
    this.back.setSize(STAGE, Math.max(wall, edge - top + B.over));
    this.back.y = edge - this.back.height;
    this.floor.position.set(0, edge - 1);
    this.floor.setSize(STAGE, low - edge + 1);
    const [w, h] = reelsLook.size.rl_sl_drape!, kx = STAGE / B.w, ky = this.back.height / h;
    this.drapes.forEach((s, i) => {
      s.y = this.back.y;
      s.scale.set(((i % 2 === i >> 1 ? -1 : 1) * kx * w) / s.texture.orig.width, (ky * h) / s.texture.orig.height);
    });
    // from the silk's own top on: beside the stage none of it is seen over the arch's foot either
    const from = Math.min(top, this.back.y);
    for (const s of this.wings.children as Sprite[]) {
      s.y = from;
      s.setSize(H.wing, low - from);
    }
    for (const s of this.edges) {
      s.visible = wide > STAGE + H.edge.w;
      s.y = (top + low) / 2;
      s.setSize(H.edge.w * 2, (low - top) * H.edge.h);
    }
    this.fan.body.position.set(MID, base - F.y * k);
    this.light.position.set(MID, base - G.light.y * k);
    this.light.scale.set(G.light.k * k, G.light.ky * k);
    this.rays.position.set(MID, base - G.rays.y * k);
    this.rays.scale.set(G.rays.k * k);
    this.pool.position.set(MID, base + G.pool.y * k);
    this.pool.scale.set(G.pool.kx * k, G.pool.ky * k);
    this.warm.forEach((s, i) => s.position.set(MID + (i - 1) * C.chest.dx * k, base - W.y * k));
  }
  /** the velvet begins to part: the fan is shut, the silk is drawn after the velvet */
  start(): void {
    this.fan.start();
    this.since = this.glad = 0;
    this.flare = Infinity;
    this.heat.fill(0);
    this.want.fill(0);
    this.hang.a = 0;
    this.hang.v = -D.wind;
  }
  /** the light behind the chest `i`: 0 none, 1 it stands there, more: it is open */
  heated(i: number, k: number): void {
    this.want[i] = k;
  }
  /** a chest has come down on the podium, `side` -1..1 from its middle */
  blow(side: number): void {
    this.heat[side + 1] = W.hit;
    this.want[side + 1] = 1; // not-look: its own light
    const B = H.blow;
    this.fan.strike(side * F.spread * 0.5, B.turn, B.long, B.wide); // not-look: the side chests stand before the half of the fan
    this.hang.v += D.blow;
  }
  /** a purchase: the whole fan leaps outwards, `k`: how hard */
  joy(k = 1): void {
    this.fan.strike(0, H.joy.turn * k, H.joy.long * k, H.joy.wide);
    this.hang.v -= D.blow * 2;
  }
  /** the blow of a purchase: the fan fires its blades outwards, all the lights of the hall flare */
  fire(): void {
    this.fan.fire();
    this.flare = 0;
    this.hang.v -= D.wind;
  }
  /** `lit`: how much light the stage has; `rays`: the slow wheel of light is there */
  step(dt: number, lit: number, rays: boolean): void {
    this.t += dt;
    this.since += dt;
    const { t, fan, hang } = this, N = F.born, u = clamp01(this.since / N.s);
    fan.body.scale.set(F.k * this.k * (N.from + (1 - N.from) * outBack(u)));
    // it opens in its full light, then steps back behind the chests
    fan.glow = Math.max(this.glad, 1 - smooth(READY + F.calm.at, READY + F.calm.at + F.calm.s, this.since));
    fan.step(this.since, dt, -1);
    hang.v += (-D.spring[0] * hang.a - D.spring[1] * hang.v) * dt;
    hang.a = Math.max(-D.most, Math.min(D.most, hang.a + hang.v * dt));
    for (let i = 0; i < 4; i++) this.drapes[i].skew.x = (i % 2 ? 1 : -1) * (hang.a + D.breath * Math.sin(t * D.hz + (i % 2)));
    const Q = H.fire, more = (this.flare += dt) < Q.s ? Q.more * (1 - this.flare / Q.s) ** 2 : 0;
    this.light.alpha = (G.light.a + more) * lit * (1 - C.light.breath * clamp01(flash(t * C.light.w0, 1)));
    this.pool.alpha = (G.pool.a + more) * lit * (1 - C.light.breath * 0.5 * (1 + Math.sin(t * C.light.w0))); // not-look: a slow wave
    for (let i = 0; i < C.n; i++) {
      const s = this.warm[i], k = (this.heat[i] += (this.want[i] - this.heat[i]) * Math.min(1, dt * W.ease));
      s.visible = k > W.few;
      s.alpha = Math.min(1, W.a * k * lit * (1 + W.breath * Math.sin(t * W.hz + i * 2))); // not-look: each in its own time
      s.scale.set(W.k * this.k * (i === 1 ? 1 : W.side) * (0.8 + 0.2 * k), W.k * W.flat * this.k * (0.8 + 0.2 * k)); // not-look: a fifth of it grows with its light
    }
    this.rays.rotation = t * G.rays.turn;
    this.rays.alpha = G.rays.a * lit;
    this.rays.visible = rays;
  }
}

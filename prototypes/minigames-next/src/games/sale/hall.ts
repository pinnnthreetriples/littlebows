// The hall of the discount's stage (sale.ts): the home screen's dark-blue cloth in the light from above, a floor, side curtains tied back with rubies, swags
// with golden fringe in the upper corners, and behind the chests a great fan of cards (fan.ts): it opens card by card as the velvet parts, feels every chest that falls and every purchase as a wave through its blades.
// The fan steps back into the shade once it stands, so that the chests are the brightest: behind each lies a warm light that leaps up as it lands.
// The cloth ripples, the curtains swing after the velvet and after the blows, their tassels after them. The lights lie last: with the wheel of light of a purchase they are one draw call.
import { Container, Sprite, Texture } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { marqueeLook as M } from "../../design/parts/reelsMarquee";
import { prizeLook } from "../../design/parts/reelsPrize";
import { topLook } from "../../design/parts/reelsTop";
import { clamp01, flash, mixTint, outBack, smooth } from "../../fx/curves";
import { Cloth } from "./cloth";
import { spr } from "../reels/parts";
import { Fan } from "./fan";
import { pillared, Wings } from "../reels/wings";

const C = reelsLook.sale, G = prizeLook.stage, H = prizeLook.hall, F = H.fan, D = H.drape, W = H.warm, STAGE = reelsLook.stage.w, MID = STAGE / 2;

/** when the last blade is in its place, s */
const READY = F.open.at + ((F.n - 1) / 2) * F.open.lag + F.open.s;

export class Hall {
  readonly body = new Container({ label: "far" });
  private readonly back = new Cloth("rl_sc_back");
  private readonly floor = spr("rl_sc_floor");
  private readonly fan = new Fan(F, () => {});
  /** the left one, the right one */
  private readonly drapes = [spr("rl_sl_drape"), spr("rl_sl_drape")] as const;
  /** what ties them back, the tassels of that; the swags over all of it */
  private readonly ties = [spr("rl_sc_tie"), spr("rl_sc_tie")] as const;
  private readonly tassels = [spr("rl_sc_tassel"), spr("rl_sc_tassel")] as const;
  private readonly swags = [spr("rl_sc_swag"), spr("rl_sc_swag")] as const;
  /** how the tassels hang: rad, rad a second */
  private readonly late = { a: 0, v: 0 };
  /** The dark beside the stage: a wide screen would show the fan's ends there. It lies over the hall and its lights, with the podium's pictures (one draw call). */
  readonly wings = new Container({ label: "wings" });
  private readonly darks: Sprite[] = [];
  /** beside the pillars of a wide screen the theatre's own cloth hangs over that dark, in the light it has while the sign stands there (sky.ts) */
  private readonly cloth = new Wings();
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
  /** where the curtains are tied, from their top */
  private knotY = 0;
  /** they may swing in only so far, rad: their outer edges stay out of sight */
  private inward = 0;
  /** how much farther in they stand */
  private inset = 0;
  private dark = 0;
  /** s since the blow of a purchase */
  private flare = Infinity;
  /** how the silk hangs: rad, rad a second */
  private readonly hang = { a: 0, v: 0 };
  constructor() {
    this.floor.anchor.set(0);
    for (const s of this.drapes) s.anchor.set(0);
    for (const s of [...this.tassels, ...this.swags]) s.anchor.y = 0;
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
      this.darks.push(s);
      this.wings.addChild(s);
    }
    this.cloth.tint = topLook.honey.tint;
    this.wings.addChild(this.cloth, ...this.swags);
    this.light.tint = G.light.tint;
    this.pool.tint = G.pool.tint;
    this.rays.tint = G.rays.tint;
    for (let i = 0; i < C.n; i++) {
      const s = spr("rl_glow");
      s.tint = W.tint;
      this.warm.push(s);
    }
    for (const s of [this.light, this.rays, this.pool, ...this.warm]) s.blendMode = "add";
    this.body.addChild(this.back, this.floor, this.fan.body, ...this.drapes, ...this.ties, ...this.tassels, this.light, this.rays, this.pool, ...this.warm);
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
    for (const s of this.cloths) s.tint = this.back.tint;
  }
  private readonly cloths = [...this.drapes, ...this.ties, ...this.tassels, ...this.swags];
  /** `top`: the screen's; `base`: the chests' feet; `low`: the foot of all; `k`: the stage's size of things; `wide`: the screen's width */
  place(top: number, base: number, low: number, k: number, wide: number): void {
    const edge = base - C.horizon * k, Q = M.drape, S = M.swag, [w, h] = reelsLook.size.rl_sl_drape;
    this.k = k;
    // the cloth hangs from the screen's top down to the floor's far edge
    this.back.y = top;
    this.back.fit(STAGE, edge - top);
    this.floor.position.set(0, edge - 1);
    this.floor.setSize(STAGE, low - edge + 1);
    const tall = edge + Q.low * k - top;
    this.knotY = tall * Q.knot;
    this.inward = (Q.off - Q.spare) / tall;
    // beside the pillars of a wide screen all of it stands farther in, the swags hang over the pillars' heads
    const beside = pillared(wide);
    this.cloth.place(top, low, wide);
    this.inset = beside ? Q.beside : 0;
    for (let i = 0; i < 2; i++) {
      const d = i ? -1 : 1, side = i * STAGE;
      this.drapes[i].position.set(side + d * (this.inset - Q.off), top);
      this.drapes[i].scale.set((d * Q.w) / w, tall / h);
      this.ties[i].position.set(side + d * (this.inset + Q.tie.x), top + this.knotY);
      this.ties[i].scale.set(d * Q.tie.k, Q.tie.k);
      this.tassels[i].position.set(side + d * (this.inset + Q.tassel.x), top + this.knotY + Q.tassel.dy);
      this.tassels[i].scale.set(d * Q.tassel.k, Q.tassel.k);
      this.swags[i].position.set(side + d * (beside ? 0 : S.x), top - S.up);
      this.swags[i].scale.set(d * S.k * k, S.k * k);
    }
    for (const s of this.darks) {
      s.visible = !beside;
      s.y = top;
      s.setSize(H.wing, low - top);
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
    this.hang.a = this.late.a = this.late.v = 0;
    this.hang.v = -D.wind;
    this.back.stir();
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
    this.back.stir(0.5);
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
    this.back.stir();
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
    const { late } = this, L = M.late.tassel;
    late.v += (hang.a * D.spring[0] - late.a * L.w * L.w - late.v * L.damp) * dt;
    late.a = Math.max(-L.most, Math.min(L.most, late.a + late.v * dt));
    this.back.step(dt, t);
    for (let i = 0; i < 2; i++) {
      const d = i ? -1 : 1, a = d * Math.min(this.inward, hang.a + D.breath * Math.sin(t * D.hz + i)), by = Math.sin(a) * this.knotY, Q = M.drape, S = M.swag;
      this.drapes[i].skew.x = a;
      this.ties[i].x = i * STAGE + d * (this.inset + Q.tie.x) + by;
      this.ties[i].rotation = -a;
      this.tassels[i].x = i * STAGE + d * (this.inset + Q.tassel.x) + by;
      this.tassels[i].rotation = d * late.a + L.idle * Math.sin(t * L.hz + i * 2); // not-look: not both at once
      this.swags[i].rotation = d * (hang.a / 4 + S.turn * Math.sin(t * S.hz + i)); // not-look: heavy, it feels a little of it
    }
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

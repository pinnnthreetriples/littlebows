// The star tunnel between the home and the secret room, a whirlpool: a deep dark heart with one light, clouds of
// glowing fog spiralling out of it, star streaks and stars flying past. `speed` drives the rush (the dive speeds it
// up, the arrival slows it down) and swells in surges; `swirl` wheels it all round the heart; `warm` is the way back
// (sunset colours). Everything in it is a pool updated from the loop, no tween per piece.
import { Container, Sprite, Texture } from "pixi.js";
import { onFrame } from "../core/loop";
import { palette } from "../design/tokens";
import { portalLook } from "../design/parts/portal";
import { tex } from "../core/assets";
import { glow } from "./textures";
import { D2R, TAU } from "./curves";

const T = portalLook.tunnel;
/** fades in over the first share of a life and out over the last */
const life = (u: number, a: number, b: number): number => (u < a ? u / a : u > b ? (1 - u) / (1 - b) : 1);

/** one piece flying out of the heart: `u` its way out (0 heart … 1 past us), `a` its angle, `k` its own size,
 *  `g` the light round it (a star's) */
interface Flyer { s: Sprite; u: number; turn: number; a: number; per: number; k: number; g?: Sprite }

export class Tunnel extends Container {
  /** the opaque deep colour under everything (its alpha opens the tunnel onto what is behind) */
  base = new Sprite(Texture.WHITE);
  private far = new Container({ label: "tunnelFar" });
  private core = new Sprite(glow());
  private halo = new Sprite(glow());
  private nebula: Flyer[] = [];
  private streaks: Flyer[] = [];
  private stars: Flyer[] = [];
  private arms: Flyer[] = [];
  private hole = new Sprite(glow());
  private stop: () => void;
  /** how fast it rushes, 0 = still */
  speed: number = T.speed.idle;
  /** the light and the rush together fade by this (the arrival) */
  rest = 1;
  /** how fast everything turns round the heart (radians a second): the pull of the black hole */
  swirl = 0;
  /** the black hole at the heart, 0 none … 1 full */
  holeIn = 0;
  private spun = 0;
  private reach = 1;
  private clock = 0;

  constructor(W: number, H: number, warm: boolean, lite: boolean) {
    super({ label: "tunnel" });
    this.eventMode = "none";
    const C = warm ? T.warm : T.cold;
    this.base.tint = palette[C.base];
    const n = lite ? T.lite : T.full;
    const flyer = (art: Parameters<typeof tex>[0], tint: number, i: number, of: number, per: number, a: number, turn = 0, k = 1): Flyer => {
      const s = new Sprite(tex(art));
      s.anchor.set(0.5);
      s.blendMode = "add";
      s.tint = tint;
      return { s, u: (i / of + (i * T.streaks.spread) % 1) % 1, turn, a, per, k };
    };
    for (let i = 0; i < n.nebula; i++) {
      this.nebula.push(flyer("pt_nebula", palette[C.nebula[i % C.nebula.length]], i, n.nebula, T.nebula.period, i * T.nebula.step * D2R, (i % 2 ? 1 : -1) * T.nebula.turn));
    }
    const A = T.arms, armsN = Math.ceil(n.arms / A.perArm);
    for (let i = 0; i < n.arms; i++) {
      const arm = Math.floor(i / A.perArm);
      const f = flyer(i % 2 ? "pt_mist" : "pt_nebula", palette[C.nebula[arm % C.nebula.length]], i, n.arms, A.period, (arm / armsN) * TAU);
      // the pieces of one arm follow one another along it
      f.u = (i % A.perArm) / A.perArm;
      this.arms.push(f);
    }
    for (let i = 0; i < n.streaks; i++) {
      const f = flyer("pt_streak", palette[C.streak[i % C.streak.length]], i, n.streaks, T.streaks.period * (1 + (i % 3) * T.streaks.vary), i * T.streaks.golden * D2R);
      f.s.anchor.set(1, 0.5);
      this.streaks.push(f);
    }
    const St = T.stars, sc = warm ? St.warm : St.cold;
    for (let i = 0; i < n.stars; i++) {
      const k = St.size[0] + Math.random() * (St.size[1] - St.size[0]);
      const f = flyer(St.art[i % St.art.length], palette[sc[i % sc.length]], i, n.stars, St.period * (1 + (i % 4) * St.vary), i * T.streaks.golden * D2R, 0, k);
      f.g = new Sprite(glow());
      f.g.anchor.set(0.5);
      f.g.blendMode = "add";
      f.g.tint = f.s.tint;
      this.stars.push(f);
    }
    this.hole.anchor.set(0.5);
    this.hole.tint = palette[T.hole.color];
    for (const g of [this.halo, this.core]) {
      g.anchor.set(0.5);
      g.blendMode = "add";
    }
    this.halo.tint = palette[C.halo];
    this.core.tint = palette[C.core];
    const sp = (fs: Flyer[]) => fs.map((f) => f.s);
    this.far.addChild(...sp(this.nebula), ...sp(this.arms), this.halo, ...sp(this.streaks), ...this.stars.map((f) => f.g!), ...sp(this.stars), this.core, this.hole);
    this.addChild(this.base, this.far);
    this.size(W, H);
    this.stop = onFrame((dt) => this.tick(dt / 1000));
  }

  /** the heart of the tunnel (its vanishing point) */
  at(x: number, y: number): void {
    this.far.position.set(x, y);
  }
  get heart(): { x: number; y: number } {
    return { x: this.far.x, y: this.far.y };
  }

  size(W: number, H: number): void {
    this.reach = Math.hypot(W, H) / 2;
    // the deep colour reaches past the corners (the tunnel may be turned round the screen's middle)
    this.pivot.set(W / 2, H / 2);
    this.position.set(W / 2, H / 2);
    this.base.position.set(W / 2 - this.reach, H / 2 - this.reach);
    this.base.width = this.base.height = this.reach * 2;
    this.halo.width = this.halo.height = T.halo.size;
  }

  private tick(dt: number): void {
    if (!this.visible || this.destroyed) return;
    this.clock += dt;
    this.spun += this.swirl * dt;
    const R = this.reach;
    // the rush swells and eases in surges
    const swell = Math.sin(this.clock * TAU * T.surge.rate) ** 2;
    const sp = this.speed * (1 + T.surge.amp * swell);
    const step = (f: Flyer): number => (f.u = (f.u + (dt * sp) / f.per) % 1);
    // the spiral: things near the heart are turned further round (they have fallen further); its shape stays put,
    // the swirl only turns it
    const tw = T.twist, atw = T.armTwist;
    for (const f of this.nebula) {
      const u = step(f);
      const k = T.nebula.from + (T.nebula.to - T.nebula.from) * u * u;
      f.s.scale.set((k * R) / f.s.texture.width);
      f.s.rotation = f.a + f.turn * this.clock + this.spun;
      f.s.alpha = life(u, T.nebula.fadeIn, T.nebula.fadeOut) * T.nebula.alpha * this.rest;
    }
    const A = T.arms;
    for (const f of this.arms) {
      const u = step(f), e = u * u;
      const d = (A.near + e * A.far) * R;
      const an = f.a + this.spun + atw * (1 - e);
      f.s.position.set(Math.cos(an) * d, Math.sin(an) * d);
      // lying across the way out, along the arm
      f.s.rotation = an + Math.PI / 2;
      f.s.scale.set((A.size * d * 2) / f.s.texture.width);
      f.s.alpha = life(u, A.fadeIn, A.fadeOut) * A.alpha * this.rest;
    }
    for (const f of this.streaks) {
      const u = step(f), e = u * u;
      const d = (T.streaks.near + e * T.streaks.far) * R;
      const an = f.a + this.spun + tw * (1 - e);
      f.s.position.set(Math.cos(an) * d, Math.sin(an) * d);
      f.s.rotation = an;
      // a streak gets longer the faster it goes and the nearer it is
      f.s.scale.set((T.streaks.len * (T.streaks.lenBase + e) * Math.max(sp, T.streaks.minStretch)) / f.s.texture.width, T.streaks.thick / f.s.texture.height);
      f.s.alpha = life(u, T.streaks.fadeIn, T.streaks.fadeOut) * T.streaks.alpha * this.rest;
    }
    for (const f of this.stars) {
      const u = step(f), e = u * u;
      const d = (T.stars.near + e * T.stars.far) * R;
      const an = f.a + this.spun + tw * (1 - e);
      f.s.position.set(Math.cos(an) * d, Math.sin(an) * d);
      f.s.rotation = an;
      // nearer is bigger
      const size = f.k * (T.stars.near + e * T.stars.far) * T.stars.grow;
      f.s.scale.set(size / f.s.texture.width);
      f.s.alpha = life(u, T.stars.fadeIn, T.stars.fadeOut) * this.rest;
      f.g!.position.copyFrom(f.s.position);
      f.g!.width = f.g!.height = size * T.stars.glow;
      f.g!.alpha = f.s.alpha * T.stars.glowAlpha;
    }
    const H = T.hole, hk = this.holeIn * this.rest;
    this.hole.visible = hk > 0;
    this.hole.width = this.hole.height = H.size * hk;
    this.hole.alpha = H.alpha * hk;
    // the heart beats, and flashes with each swell of the rush
    const pulse = 1 + T.core.pulse * Math.sin(this.clock * TAU * T.core.rate) + T.surge.flash * swell;
    this.core.scale.set((T.core.size / this.core.texture.width) * pulse);
    this.core.alpha = this.rest;
    this.halo.alpha = T.halo.alpha * this.rest * (1 + T.surge.flash * swell);
  }

  dispose(): void {
    this.stop();
    this.destroy({ children: true, context: true });
  }
}

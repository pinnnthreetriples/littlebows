// The won coupon itself (coupon.ts): the app's voucher, «−20 %» stamped on it sign by sign, its seal. It is made of two halves that meet in its middle, so that it can be folded:
// the upper one comes down over the lower one and shows its back, the seal holds it shut. Everything is made ahead; a frame writes places and sizes.
import { Container, Mesh, MeshGeometry, Rectangle, Sprite, Texture } from "pixi.js";
import type { ArtName } from "../../design/art";
import { reelsLook } from "../../design/parts/reels";
import { couponLook } from "../../design/parts/reelsCoupon";
import { bell, clamp01, lerp, mixTint, smooth } from "../../fx/curves";
import { part, spr } from "./parts";

const L = couponLook, S = L.sum, Z = L.seal, G = L.gleam, F = L.fold, { w: W, h: H } = L, MOST = 4, SIX = 6; // not-look: signs; two triangles
const WHITE = 0xffffff; // not-look: no tint

/** A light of the voucher's own shape that crosses it: strips of its picture one in another, laid over it. */
class Gleam extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  private readonly uv: Float32Array;
  constructor() {
    const n = G.strips, idx = new Uint32Array(n * SIX), geometry = new MeshGeometry({ positions: new Float32Array(n * 8), uvs: new Float32Array(n * 8), indices: idx.map((_, i) => ((i / SIX) | 0) * 4 + [0, 1, 2, 2, 1, 3][i % SIX]) }); // not-look: four corners of a strip
    geometry.batchMode = "batch";
    super({ geometry, texture: part("rl_cu_body"), label: "couponGleam" });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.uv = geometry.getBuffer("aUV").data as Float32Array;
    this.blendMode = "add";
    this.tint = G.tint;
    this.alpha = G.a;
  }
  /** `u`: how far across it has run, 0..1 */
  run(u: number): void {
    const { pos, uv } = this, c = (W / 2 + G.half + (G.lean * H) / 2) * (2 * u - 1);
    let k = 0;
    for (let s = 1; s <= G.strips; s++)
      for (let i = 0; i < 4; i++) { // not-look: its corners
        const low = i > 1 ? 1 : 0, y = low - 0.5, x = Math.max(-W / 2, Math.min(W / 2, c - G.lean * y * H + ((i % 2) * 2 - 1) * ((G.half * s) / G.strips)));
        uv[k] = x / W + 0.5;
        pos[k++] = x;
        uv[k] = low;
        pos[k++] = y * H;
      }
    this.geometry.getBuffer("aPosition").update();
    this.geometry.getBuffer("aUV").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy();
    g.destroy(true);
  }
}

export class Card extends Container {
  /** the light over it, for the layer of the lights: it goes with it */
  readonly shine = new Container({ label: "couponShine" });
  /** the upper and the lower half: the voucher's and each sign's */
  private readonly halves = [new Container(), new Container()] as const;
  private readonly signs: Sprite[][] = [];
  private readonly hot: Sprite[] = [];
  private readonly at: number[] = [];
  private readonly cuts = new Map<string, Texture>();
  private readonly back = spr("rl_cu_back");
  private readonly shade = spr("rl_shade", Z.x, Z.y);
  private readonly seal = spr("rl_cu_seal", Z.x, Z.y, Z.k);
  private readonly gleam = new Gleam();
  /** the lights that run round its rim */
  private readonly rims = [spr("rl_glow"), spr("rl_glow")] as const;
  /** how many signs there are; how big they are */
  used = 0;
  private k = 1;
  constructor() {
    super({ label: "coupon" });
    this.halves.forEach((c, low) => {
      c.addChild(this.half("rl_cu_body", low));
      this.signs.push(Array.from({ length: MOST }, () => c.addChild(this.half("rl_tag_minus", low))));
    });
    for (let i = 0; i < MOST; i++) {
      const g = spr("rl_tag_minus");
      this.hot.push(g);
      this.at.push(0);
    }
    this.back.anchor.y = 0;
    this.seal.anchor.y = Z.pin;
    this.shade.tint = L.behind.dusk.tint;
    this.addChild(this.halves[1], this.halves[0], this.back, this.shade, this.seal);
    this.shine.addChild(this.gleam, ...this.rims, ...this.hot);
    for (const s of [...this.hot, ...this.rims]) s.blendMode = "add";
    for (const s of this.rims) {
      s.tint = L.rim.tint;
      s.scale.set(L.rim.k);
    }
  }
  /** the upper or the lower half of a picture; its edge at the fold stands at 0 */
  private half(name: ArtName, low: number): Sprite {
    const s = new Sprite(this.cut(name, low));
    s.anchor.set(0.5, 1 - low);
    return s;
  }
  private cut(name: ArtName, low: number): Texture {
    const key = `${name}${low}`;
    let t = this.cuts.get(key);
    if (t) return t;
    const { source, frame: f, orig } = part(name), h = f.height / 2;
    t = new Texture({ source, frame: new Rectangle(f.x, f.y + low * h, f.width, h), orig: new Rectangle(0, 0, orig.width, orig.height / 2) });
    this.cuts.set(key, t);
    return t;
  }
  /** `percent`: what is stamped on it, none of it yet */
  write(percent: number): void {
    const digits = String(percent), M = S.w, WIDE = reelsLook.digit.wide;
    let all = M.minus + M.gap / 2 + M.pct;
    for (const d of digits) all += WIDE[+d] + M.gap;
    let x = -all / 2;
    this.k = Math.min(S.k, S.room / all);
    this.used = digits.length + 2;
    const put = (i: number, art: ArtName, wide: number): void => {
      this.signs.forEach((of, low) => (of[i].texture = this.cut(art, low)));
      this.hot[i].texture = part(art);
      this.at[i] = S.x + (x + wide / 2) * this.k;
      x += wide;
    };
    put(0, "rl_tag_minus", M.minus);
    x += M.gap / 2;
    for (let i = 0; i < digits.length; i++) put(i + 1, `rl_tag_d${digits[i]}` as ArtName, WIDE[+digits[i]] + M.gap);
    put(this.used - 1, "rl_tag_pct", M.pct);
    this.fold(0);
    this.stamp(0);
    this.press(-1);
    this.gleam.visible = this.rims[0].visible = this.rims[1].visible = false;
  }
  /** where the sign `i` stands on it */
  signX(i: number): number {
    return this.at[i];
  }
  /** the signs come down one after another: `t` s after the first one set off */
  stamp(t: number): void {
    for (let i = 0; i < MOST; i++) {
      const v = t - i * S.lag, on = i < this.used && v > 0, g = this.hot[i];
      for (const of of this.signs) of[i].visible = on;
      g.visible = on && v < S.s + S.hot;
      if (!on) continue;
      const q = clamp01(v / S.s), after = clamp01((v - S.s) / S.overS), k = this.k * lerp(S.from, 1, q * q) * (1 - S.over * Math.sin(Math.PI * after) * (1 - after)), a = smooth(0, S.inU, q);
      for (const of of this.signs) {
        const s = of[i];
        s.position.set(this.at[i], 0);
        s.scale.set(k);
        s.alpha = a;
      }
      g.position.set(this.at[i], 0);
      g.scale.set(k);
      g.alpha = (q < 1 ? q : 1 - clamp01((v - S.s) / S.hot)) ** 2;
    }
  }
  /** The seal: `t` s after it was let go (below 0: it is not there), `sway`: how it hangs on. It stands high, small light under it, then it is down and gives. */
  press(t: number, sway = 0): void {
    const { seal, shade } = this, u = clamp01(t / Z.s), r = clamp01((t - Z.s) / Z.squashS), give = t > Z.s ? Z.squash * Math.sin(r * Math.PI * 2) * (1 - r) : 0; // not-look: once flat, once tall
    seal.visible = shade.visible = t > 0;
    if (t <= 0) return;
    const k = Z.k * lerp(Z.from, 1, u ** 3);
    seal.scale.set(k * (1 + give), k * (1 - give));
    seal.rotation = Z.turn + sway + Z.spin * (1 - u) ** 2;
    seal.alpha = smooth(0, 0.3, u); // not-look: it is there at once
    shade.alpha = u;
    shade.scale.set(lerp(Z.from * 2, 2, u)); // not-look: as wide as the seal once it is down
  }
  /** how far it is folded, 0..1; from the half of it on the upper half shows its back */
  fold(u: number): void {
    const c = Math.cos(Math.PI * u), near = 1 + 0.07 * Math.sin(Math.PI * u), up = this.halves[0]; // not-look: it comes a little nearer to the eye
    up.visible = c > 0;
    this.back.visible = c <= 0;
    up.scale.set(near, Math.max(0, c));
    up.tint = mixTint(WHITE, F.shade, 1 - Math.max(0, c));
    this.back.scale.set(near, Math.max(0, -c));
    this.back.tint = mixTint(F.shade, WHITE, Math.max(0, -c));
  }
  /** the lights that live on it, `t` s since all of it is there; `on`: none of them once it goes */
  live(t: number, on: boolean): void {
    const R = L.rim, r = t - R.first, u = r > 0 ? (r % R.every) / R.s : 2, g = t - G.first, v = g > 0 ? (g % G.every) / G.s : 2;
    if (on && g > 0) this.beat(g % G.every);
    this.gleam.visible = on && v < 1;
    if (this.gleam.visible) this.gleam.run(v);
    for (let i = 0; i < 2; i++) {
      const s = this.rims[i];
      s.visible = on && u < 1;
      if (!s.visible) continue;
      this.along(s, (u + i) / 2);
      s.alpha = R.a * Math.sin(Math.PI * u);
    }
  }
  /** `t` s since the sheet of light has set off: each sign leaps as it passes, then the seal */
  private beat(t: number): void {
    const Q = L.beat, w = Q.seal, z = 1 + w.k * bell((t - w.at) / w.s);
    for (let i = 0; i < this.used; i++) {
      const at = 0.5 + this.at[i] / W, k = 1 + Q.k * bell((t / G.s - at) / Q.wide + 0.5); // not-look: the middle of the leap is as the light is over it
      for (const of of this.signs) of[i].scale.set(of[i].scale.x * k, of[i].scale.y * k);
    }
    this.seal.scale.set(this.seal.scale.x * z, this.seal.scale.y * z);
  }
  /** a place on the rim: `u` of the way round it, 0..1, from its left upper corner */
  private along(s: Sprite, u: number): void {
    const w = W - 2 * L.rim.in, h = H - 2 * L.rim.in, d = u * 2 * (w + h), side = d < w ? 0 : d < w + h ? 1 : d < 2 * w + h ? 2 : 3;
    s.position.set(side === 0 ? d - w / 2 : side === 1 ? w / 2 : side === 2 ? w / 2 - (d - w - h) : -w / 2, side === 0 ? -h / 2 : side === 1 ? d - w - h / 2 : side === 2 ? h / 2 : h / 2 - (d - 2 * w - h));
  }
  /** its light goes with it */
  follow(): void {
    this.shine.position.copyFrom(this.position);
    this.shine.scale.copyFrom(this.scale);
    this.shine.rotation = this.rotation;
  }
  override destroy(): void {
    super.destroy({ children: true });
    for (const t of this.cuts.values()) t.destroy(false);
  }
}

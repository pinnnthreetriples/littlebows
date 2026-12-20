// The night sky of the home's second slide. It is the room's own picture laid over the day's backdrop, and it comes in with
// DEPTH, not with a wipe (owner 2026-12-19: «светящаяся полоса не нравится»): it dissolves in while it drifts to its place
// from the side the night comes from and settles from a touch closer (the far layer moves less than the wheels), a soft
// bloom of light swells between the two wheels at the middle of the way, and a few far stars drift against the move.
import { Color, Container, Sprite } from "pixi.js";
import { tex } from "../core/assets";
import { palette } from "../design/tokens";
import { slideLook } from "../design/parts/slide";
import { glow as glowTex } from "../fx/textures";
import { clamp01, lerp, smooth } from "../fx/curves";
import type { Emitter } from "../fx/particles";
import { skipWhenClear } from "../ui/pixi/clear";

const S = slideLook.sky;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** What the sky needs of the screen: its size, the wheel's heart (where the picture's `row` stands) and the wheel's scale. */
export interface SkyFrame { W: number; H: number; wy: number; wheelK: number; rtl: boolean }

export class Sky extends Container {
  private pic = new Sprite(tex("nb_bg"));
  private bloom = new Sprite(glowTex());
  private f: SkyFrame = { W: 0, H: 0, wy: 0, wheelK: 0, rtl: false };
  /** the picture's scale at rest and the screen place of its `row` line */
  private k = 1;
  private rowY = 0;
  private last = NaN;
  private owe = 0;
  private from = new Color(palette[S.bloom.from]).toArray();
  private to = new Color(palette[S.bloom.to]).toArray();

  constructor() {
    super({ label: "nightSky" });
    this.pic.anchor.set(0.5, S.row);
    this.bloom.anchor.set(0.5);
    this.bloom.blendMode = "add";
    skipWhenClear(this.bloom);
    this.addChild(this.pic, this.bloom);
    this.visible = false;
  }

  layout(f: SkyFrame): void {
    this.f = f;
    const t = this.pic.texture;
    // the room's laying: the picture's scale follows the wheel's, never less than covers the screen with its drift
    this.k = Math.max(S.perWheel * f.wheelK, (f.W * (1 + 2 * S.shift)) / t.width, f.H / t.height) * S.cover;
    const h = t.height * this.k;
    // the picture's `row` at the wheel's heart, kept inside the screen's top and bottom
    this.rowY = Math.min(0, Math.max(f.H - h, f.wy - S.row * h)) + S.row * h;
    this.bloom.width = this.bloom.height = f.W * S.bloom.size;
  }

  /** The sky at progress `p` (0 the day, 1 the night); `fx` takes the far stars. `warm` (an alpha, 0 = no): at p = 0 the
   *  picture is drawn at that alpha, so it is on the GPU before it is needed. */
  set(p: number, fx: Emitter, warm = 0): void {
    const { W, H } = this.f, dir = this.f.rtl ? -1 : 1;
    const pc = clamp01(p), warming = pc <= 0 && warm > 0;
    this.visible = pc > 0 || warming;
    if (!this.visible) {
      this.last = NaN;
      return;
    }
    // it dissolves in, drifting to its place and settling from a touch closer
    const e = smooth(S.fade[0], S.fade[1], pc), rest = 1 - smooth(0, 1, pc);
    this.pic.alpha = warming ? warm : e;
    this.pic.position.set(W / 2 + dir * rest * S.shift * W, this.rowY);
    this.pic.scale.set(this.k * (1 + S.zoom * rest));
    // the bloom between the wheels: strongest half way, gold turning to the night's blue
    const mid = Math.sin(pc * Math.PI);
    this.bloom.visible = mid > 0;
    this.bloom.alpha = S.bloom.alpha * mid * mid;
    this.bloom.position.set(W / 2 + dir * (0.5 - pc) * W * S.bloom.travel, this.f.wy);
    this.bloom.tint = new Color([lerp(this.from[0], this.to[0], pc), lerp(this.from[1], this.to[1], pc), lerp(this.from[2], this.to[2], pc)]).toNumber();
    // far stars, thrown in proportion to the way gone, drifting against the move
    if (!Number.isNaN(this.last) && mid > 0) {
      const d = p - this.last;
      this.owe += Math.abs(d) * S.stars.per * mid;
      while (this.owe >= 1) {
        this.owe -= 1;
        fx.add({
          art: S.stars.art[Math.floor(Math.random() * S.stars.art.length)], x: rnd(0, W), y: rnd(0, Math.min(H, this.f.wy * S.stars.down)),
          size: rnd(S.stars.size[0], S.stars.size[1]), life: rnd(S.stars.life[0], S.stars.life[1]),
          vx: -dir * Math.sign(d) * S.stars.drift * rnd(S.stars.slow, 1), vy: 0, g: 0,
          tint: palette[S.stars.tint[Math.floor(Math.random() * S.stars.tint.length)]],
        });
      }
    } else this.owe = 0;
    this.last = p;
  }
}

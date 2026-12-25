// What the reels go behind while the gears fly: the theatre's one velvet (curtain.ts), shut on a snap of the glove; on it the light behind the dial, which breathes,
// goes over to ruby in the last second and beats with its heart, and slow rays; dust that flies out of the dial.
import { Container, type Sprite } from "pixi.js";
import { settings } from "../../../core/quality";
import { reelsLook } from "../../../design/parts/reels";
import { gearsLook } from "../../../design/parts/reelsGears";
import { approach, clamp01, inQuad, lerp, mixTint, outCubic, smooth } from "../../../fx/curves";
import type { Emitter } from "../../../fx/particles";
import { Curtain } from "../curtain";
import { middle, spr, whiteLight } from "../parts";

const H = gearsLook.hall, R = H.rays, D = H.dust, G = H.glow, W = reelsLook.stage.w;

export class Hall {
  /** the cloth and the light on it */
  readonly body = new Container({ label: "gearsHall" });
  private readonly curtain = new Curtain();
  private readonly pool = spr("rl_shade");
  private readonly hush = spr("rl_shade");
  private quiet = 0;
  /** words or a sum stand on the braid */
  words = true;
  private readonly glow = middle(whiteLight());
  private readonly fans: Sprite[];
  private lit = 0;
  private owed = 0;
  /** s since the velvet was let go, since it began to part (under 0: it has not) */
  private t = 0;
  private gone = -1;
  /** the halves have struck each other */
  private met = false;
  /** s since a heartbeat, how hard it was */
  private struck = 1;
  private power: number = G.beat;
  /** how hot the cloth is, 0..1; how many of the gears are caught, a share: the stage is the brighter */
  private heat = 0;
  won = 0;
  private top = 0;
  private tall = 1;
  constructor(private readonly sparks: Emitter) {
    this.fans = R.k.map((k) => {
      const s = spr("rl_bw_rays", 0, 0, k);
      s.tint = R.tint;
      return s;
    });
    for (const s of [this.glow, ...this.fans]) s.blendMode = "add";
    this.pool.tint = H.pool.tint;
    this.pool.setSize(H.pool.w, H.pool.h);
    this.hush.tint = H.pool.tint;
    this.hush.setSize(H.hush.w, H.hush.h);
    this.body.addChild(this.curtain, this.pool, this.hush, this.glow, ...this.fans);
    this.body.hitArea = { contains: (x, y) => x >= 0 && x <= W && y >= this.top && y <= this.top + this.tall };
  }
  /** `top` and `low`: from where to where it hangs; `y`: where its light comes from */
  place(top: number, low: number, y: number): void {
    this.top = top;
    this.tall = low - top;
    this.curtain.fit(top, low);
    this.glow.position.set(W / 2, y);
    this.pool.position.set(W / 2, y);
    this.hush.position.set(W / 2, y + H.hush.y);
    for (const s of this.fans) s.position.set(W / 2, y);
  }
  open(): void {
    const { curtain } = this;
    this.lit = this.owed = this.t = this.quiet = this.heat = this.won = 0;
    this.gone = -1;
    this.met = false;
    this.struck = 1;
    curtain.shut = 0;
    curtain.settle();
    curtain.visible = false;
    // nothing under it can be touched
    this.body.eventMode = "static";
    this.light(0, 0, 0);
  }
  /** it is to part */
  part(): void {
    if (this.gone < 0) this.gone = 0;
    this.body.eventMode = "none";
  }
  get shut(): boolean {
    return this.met && this.gone < 0;
  }
  get parting(): boolean {
    return this.gone >= 0;
  }
  /** something of the velvet is still on the stage */
  get hangs(): boolean {
    return this.curtain.visible;
  }
  /** a heartbeat; a catch, `u` 0 to 1: how late a one */
  beat(u = -1): void {
    this.power = u < 0 ? G.beat : lerp(G.hits[0], G.hits[1], u);
    this.struck = 0;
  }
  /** `rays`: how bright they are to be; `hot`: how near the end. True in the frame the halves have met. */
  step(dt: number, rays: number, hot: number): boolean {
    const { curtain } = this;
    this.t += dt;
    this.struck += dt;
    if (this.gone >= 0) this.gone += dt;
    curtain.shut = this.gone < 0 ? inQuad(this.t / H.inS) : 1 - outCubic(this.gone / H.outS);
    curtain.step(dt);
    this.light(dt, rays, hot);
    if (this.met || this.gone >= 0 || curtain.gap > 0) return false;
    return (this.met = true);
  }
  private light(dt: number, rays: number, hot: number): void {
    const here = smooth(H.inS, H.inS + H.litS, this.t) * (this.gone < 0 ? 1 : 1 - clamp01(this.gone / H.darkS)), beat = Math.exp(-this.struck * G.calm);
    this.lit = approach(this.lit, rays, R.rate, dt);
    this.heat = approach(this.heat, hot, hot > this.heat ? H.dye.up : H.dye.down, dt);
    const { heat } = this;
    this.pool.alpha = lerp(H.pool.game, H.pool.a, this.quiet) * here * (1 - G.clear * heat);
    this.curtain.tint = mixTint(0xffffff, H.dye.tint, heat); // not-look: its own colours
    this.pool.visible = here > 0;
    this.curtain.gloom = lerp(H.dusk[1], H.dusk[0], this.quiet);
    this.quiet = approach(this.quiet, this.words ? 1 : 0, H.hush.rate, dt);
    this.hush.alpha = H.hush.a * this.quiet * here;
    this.hush.visible = this.hush.alpha > 0.002; // not-look: under half a step of a colour
    this.glow.visible = here > 0;
    this.glow.tint = mixTint(G.tint, G.hot, heat);
    this.glow.scale.set(G.k * (1 + G.swell * beat + G.wide * heat));
    this.glow.alpha = here * (lerp(G.a + G.won * this.won, G.hotA + G.won * this.won, heat) + G.breath * Math.sin(this.t * G.hz) + this.power * beat);
    for (let i = 0; i < this.fans.length; i++) {
      const s = this.fans[i];
      s.alpha = this.lit * here;
      s.visible = i < settings().rays && s.alpha > 0;
      s.rotation += dt * R.turn[i];
    }
  }
  /** gold dust springs off the seam where the halves have met */
  seam(put: (x: number, y: number) => void): void {
    const n = H.seam.rows;
    for (let i = 0; i < n; i++) put(W / 2, this.top + this.tall * ((i + 0.5) / n)); // not-look: the middle of each part
  }
  /** dust out of the dial at `y`, `hot`: how near the end */
  dust(dt: number, y: number, hot: number): void {
    this.owed += dt * (1 + hot) * settings().particles;
    if (this.owed < D.every) return;
    this.owed = 0;
    const a = Math.random() * Math.PI * 2, v = lerp(D.v, D.vMax, Math.random()), c = Math.cos(a), s = Math.sin(a);
    this.sparks.add({ art: "rl_fm_streak", x: W / 2 + c * D.from, y: y + s * D.from, vx: c * v, vy: s * v, g: 0, size: lerp(D.size, D.sizeMax, Math.random()), life: D.life, fade: D.fade, alpha: D.a, grow: 1, align: true });
  }
}

// What the reels go behind while the gears fly: honey cloth, the dark at its edges, slow rays and a glow out of the dial, dust that flies at the player.
import { Container, type Sprite, type Texture } from "pixi.js";
import { settings } from "../../../core/quality";
import { reelsLook } from "../../../design/parts/reels";
import { bigLook } from "../../../design/parts/reelsBig";
import { gearsLook } from "../../../design/parts/reelsGears";
import { approach, inCubic, lerp, outBack, smooth } from "../../../fx/curves";
import type { Emitter } from "../../../fx/particles";
import { shade } from "../big/light";
import { bake, middle, spr, whiteLight } from "../parts";

const H = gearsLook.hall, R = H.rays, D = H.dust, V = bigLook.velvet, Q = bigLook.shade, M = H.hem, W = reelsLook.stage.w;

/** the braid on a curtain's inner edge, its shadow beside it: a strip that is drawn out over the height */
const hem = (): Texture => bake("rl:gearHem", M.braid + M.shadow, M.shadow, (c) => {
  const gold = c.createLinearGradient(0, 0, M.braid, 0), dark = c.createLinearGradient(M.braid, 0, M.braid + M.shadow, 0);
  for (const [at, color] of M.gold) gold.addColorStop(at, color);
  for (const [at, color] of M.dark) dark.addColorStop(at, color);
  c.fillStyle = dark;
  c.fillRect(M.braid, 0, M.shadow, M.shadow);
  c.fillStyle = gold;
  c.fillRect(0, 0, M.braid, M.shadow);
}, 1); // not-look: a unit off its edges, it is drawn out

export class Hall {
  /** the cloth and the light on it */
  readonly body = new Container({ label: "gearsHall" });
  private readonly folds = [spr("rl_bw_cloth"), spr("rl_bw_cloth")];
  private readonly hems = [middle(hem()), middle(hem())];
  private readonly edge = middle(shade());
  private readonly glow = middle(whiteLight());
  private readonly fans: Sprite[];
  /** as wide as each half hangs when it is drawn */
  private full = 1;
  private lit = 0;
  private owed = 0;
  constructor(private readonly sparks: Emitter) {
    this.fans = R.k.map((k) => {
      const s = spr("rl_bw_rays", 0, 0, k);
      s.tint = gearsLook.colors.warm;
      return s;
    });
    for (const s of this.folds) s.tint = H.tint;
    this.glow.tint = H.glow.tint;
    this.glow.scale.set(H.glow.k);
    for (const s of [this.glow, ...this.fans]) s.blendMode = "add";
    this.body.addChild(...this.folds, ...this.hems, this.edge, this.glow, ...this.fans);
    // nothing under it can be touched
    this.body.eventMode = "static";
    this.body.hitArea = { contains: (x, y) => x >= 0 && x <= W && Math.abs(y - this.folds[0].y) <= this.folds[0].height / 2 };
  }
  /** `top` and `low`: from where to where it hangs; `y`: where its light comes from */
  place(top: number, low: number, y: number): void {
    const h = low - top + 2 * V.over;
    this.folds.forEach((s) => {
      s.setSize(V.w, h);
      s.y = (top + low) / 2;
    });
    for (const s of this.hems) {
      s.anchor.x = 0;
      s.y = (top + low) / 2;
      s.height = h;
    }
    this.full = Math.abs(this.folds[0].scale.x);
    this.draw(1);
    this.edge.setSize(W * Q.wide, h * Q.tall);
    this.edge.position.set(W / 2, (top + low) / 2);
    this.glow.position.set(W / 2, y);
    for (const s of this.fans) s.position.set(W / 2, y);
  }
  /** the two halves are drawn from the sides to the middle, `u`: how far */
  private draw(u: number): void {
    const k = lerp(H.bunch, 1, u);
    for (let i = 0; i < 2; i++) {
      const s = this.folds[i], side = i ? 1 : -1;
      s.scale.x = side * this.full * k;
      s.x = W / 2 + side * (V.x + V.w - (V.w * k) / 2);
      const m = this.hems[i];
      m.visible = u < 1 && V.x + V.w * (1 - k) > -M.braid; // the two lie under one another once they have met
      m.scale.x = -side;
      m.x = W / 2 + side * (V.x + V.w * (1 - k) + M.braid);
    }
  }
  open(): void {
    this.lit = this.owed = 0;
    this.step(0, 0, 0, 0);
  }
  /** `t`: s since it came, `out`: how far it has gone; `rays`: how bright they are to be */
  step(dt: number, t: number, out: number, rays: number): void {
    const here = smooth(0, H.inS, t) * (1 - out);
    this.draw(out > 0 ? 1 - inCubic(out) : outBack(t / H.inS, H.over));
    for (const s of this.folds) s.alpha = Math.min(1, here * 8); // not-look: the cloth is seen at once, its light later
    this.edge.alpha = here;
    this.lit = approach(this.lit, rays, R.rate, dt);
    this.glow.alpha = ((H.glow.a * this.lit) / R.a) * here;
    for (let i = 0; i < this.fans.length; i++) {
      const s = this.fans[i];
      s.alpha = this.lit * here;
      s.visible = i < settings().rays;
      s.rotation += dt * R.turn[i];
    }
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

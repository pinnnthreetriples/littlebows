// The field's frame: the game's gold panel with dark velvet on its glass and lamps all round it. The lamps run in a wave when the
// game is won and go low before the bomb.
import { CanvasSource, Container, Sprite, Texture } from "pixi.js";
import { panel } from "../../ui/pixi/frames";
import { glow } from "../../fx/textures";
import { clamp01, outQuad } from "../../fx/curves";
import { ease, palette, rgba } from "../../design/tokens";
import { sapperLook } from "../../design/parts/sapper";
import { light, type Part } from "./parts";

const F = sapperLook.frame, V = F.velvet, Q = F.lamps, WAVE = sapperLook.win.lamps;

/** The velvet, drawn once: the light in its middle, its dots, a violet line and a shade along its edge. */
function velvet(w: number, h: number): Texture {
  const cv = document.createElement("canvas");
  cv.width = Math.round(w * V.res);
  cv.height = Math.round(h * V.res);
  const c = cv.getContext("2d")!;
  c.scale(V.res, V.res);
  c.beginPath();
  c.roundRect(0, 0, w, h, V.radius);
  c.clip();
  const g = c.createRadialGradient(w * V.glow.x, h * V.glow.y, 0, w * V.glow.x, h * V.glow.y, h * V.glow.r);
  for (const [at, color] of V.glow.stops) g.addColorStop(at, rgba(color));
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  c.fillStyle = rgba(V.dots.color, V.dots.alpha);
  for (let y = V.dots.step / 2; y < h; y += V.dots.step) for (let x = V.dots.step / 2; x < w; x += V.dots.step) {
    c.beginPath();
    c.arc(x, y, V.dots.r, 0, Math.PI * 2);
    c.fill();
  }
  // the shade: one soft stroke along the edge, its outer half cut off by the corners
  c.shadowColor = rgba(V.shade.color, 1);
  c.shadowBlur = V.shade.w;
  c.strokeStyle = rgba(V.shade.color, V.shade.alpha);
  c.lineWidth = V.shade.w / 2;
  c.beginPath();
  c.roundRect(0, 0, w, h, V.radius);
  c.stroke();
  c.shadowBlur = 0;
  c.strokeStyle = rgba(V.line.color, V.line.alpha);
  c.lineWidth = V.line.w * 2;
  c.stroke();
  return new Texture({ source: new CanvasSource({ resource: cv, resolution: V.res }) });
}

export class Frame extends Container {
  private lamps: Part[] = [];
  private cloth: Texture;
  constructor() {
    super({ label: "frame" });
    const p = panel(F.w, F.h, F.border), w = F.w - V.inset * 2, h = F.h - V.inset * 2;
    p.position.set(F.x, F.y);
    this.cloth = velvet(w, h);
    const s = new Sprite(this.cloth);
    s.position.set(F.x + V.inset, F.y + V.inset);
    this.addChild(p, s);
    const lw = F.w - Q.inset * 2, lh = F.h - Q.inset * 2, step = (2 * (lw + lh)) / Q.n;
    for (let i = 0; i < Q.n; i++) {
      const d = i * step, l = light(glow(), Q.size, Q.size, palette[Q.color]);
      const [x, y] = d < lw ? [d, 0] : d < lw + lh ? [lw, d - lw] : d < 2 * lw + lh ? [2 * lw + lh - d, lh] : [0, 2 * (lw + lh) - d];
      l.stand(F.x + Q.inset + x, F.y + Q.inset + y);
      l.alpha = Q.rest;
      this.lamps.push(l);
    }
    this.addChild(...this.lamps);
  }
  /** all the lamps at once */
  get power(): number {
    return this.lamps[0].alpha;
  }
  set power(v: number) {
    for (const l of this.lamps) l.alpha = v;
  }
  /** The lamps light up one after another, round the frame, twice. One clock for all of them. */
  wave(tl: gsap.core.Timeline, at: number): void {
    const end = WAVE.again + Q.n * WAVE.againStep + WAVE.in + WAVE.out, run = { t: 0 };
    const bump = (t: number) => (t < 0 ? 0 : t < WAVE.in ? outQuad(t / WAVE.in) : 1 - clamp01((t - WAVE.in) / WAVE.out));
    tl.to(run, {
      t: end, duration: end, ease: ease.linear,
      onUpdate: () => this.lamps.forEach((l, i) => {
        const b = Math.max(bump(run.t - i * WAVE.step), bump(run.t - WAVE.again - i * WAVE.againStep));
        l.k = 1 + (WAVE.k - 1) * b;
        l.alpha = WAVE.rest + (1 - WAVE.rest) * b;
      }),
    }, at);
  }
  override destroy(options?: Parameters<Container["destroy"]>[0]): void {
    super.destroy(options);
    this.cloth.destroy(true);
  }
}

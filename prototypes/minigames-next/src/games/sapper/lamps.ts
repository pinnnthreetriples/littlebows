// The field's frame: the game's gold panel with dark velvet on its glass and lamps all round it. The lamps run in a wave when the
// game is won and go low before the bomb.
import { Container, Graphics, Sprite, Texture } from "pixi.js";
import { panel } from "../../ui/pixi/frames";
import { glow, sheen } from "../../fx/textures";
import { clamp01, outQuad, TAU } from "../../fx/curves";
import { ease, palette, rgba } from "../../design/tokens";
import { sapperLook, type FrameLook } from "../../design/parts/sapper";
import { sapperLife } from "../../design/parts/sapperLife";
import { light, type Part } from "./parts";
import { canvasSource } from "../../ui/pixi/canvasSource";

const WAVE = sapperLook.win.lamps;

/** The velvet, drawn once: the light in its middle, its dots, a violet line and a shade along its edge. */
function velvet(w: number, h: number, V: FrameLook["velvet"]): Texture {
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
  return new Texture({ source: canvasSource(cv, V.res) });
}

export class Frame extends Container {
  private lamps: Part[] = [];
  private cloth: Texture | null = null;
  /** `look`: the room's look (design/parts/sapper.ts `bgs`); none: the gold frame */
  constructor(look: FrameLook = sapperLook.frame) {
    super({ label: "frame" });
    const F = look, V = F.velvet, Q = F.lamps, G = sapperLook.grid;
    if (F.floor) {
      // the open stage: a soft floor under the three rows and a spotlight over each column
      const o = F.floor, fl = new Sprite(glow());
      fl.anchor.set(0.5);
      fl.tint = palette[o.color];
      fl.alpha = o.alpha;
      fl.width = o.w;
      fl.height = o.h;
      fl.position.set(o.x, o.y);
      this.addChild(fl);
    }
    if (F.beams) {
      const o = F.beams;
      for (let c = 0; c < G.cols; c++) {
        const b = new Sprite(sheen());
        b.anchor.set(0.5, 0);
        b.blendMode = "add";
        b.tint = palette[o.color];
        b.alpha = o.alpha;
        b.width = o.w;
        b.height = o.h;
        b.position.set(G.x + (c + 0.5) * G.w, o.y);
        this.addChild(b);
      }
    }
    if (F.glass) {
      // one Graphics (the pane is bigger than the atlas takes), drawn once
      const g = F.glass, e = g.rimW / 2, pane = new Graphics();
      pane.roundRect(F.x, F.y, F.w, F.h, g.r).fill({ color: palette[g.fill], alpha: g.alpha });
      pane.roundRect(F.x + e, F.y + e, F.w - g.rimW, F.h - g.rimW, Math.max(0, g.r - e)).stroke({ width: g.rimW, color: palette[g.rim], alpha: g.rimAlpha });
      this.addChild(pane);
    }
    if (F.panel !== false) {
      const p = panel(F.w, F.h, F.border);
      p.position.set(F.x, F.y);
      this.addChild(p);
      if (V.alpha > 0) {
        this.cloth = velvet(F.w - V.inset * 2, F.h - V.inset * 2, V);
        const s = new Sprite(this.cloth);
        s.alpha = V.alpha;
        s.position.set(F.x + V.inset, F.y + V.inset);
        this.addChild(s);
      }
    }
    const spots: [number, number][] = [];
    if (Q.rows) {
      for (const r of Q.rows) for (let i = 0; i < r.n; i++) spots.push([r.from + ((r.to - r.from) * i) / Math.max(1, r.n - 1), r.y]);
    } else {
      const lw = F.w - Q.inset * 2, lh = F.h - Q.inset * 2, step = (2 * (lw + lh)) / Q.n;
      for (let i = 0; i < Q.n; i++) {
        const d = i * step;
        const [x, y] = d < lw ? [d, 0] : d < lw + lh ? [lw, d - lw] : d < 2 * lw + lh ? [2 * lw + lh - d, lh] : [0, 2 * (lw + lh) - d];
        spots.push([F.x + Q.inset + x, F.y + Q.inset + y]);
      }
    }
    for (const [x, y] of spots) {
      const l = light(glow(), Q.size, Q.size, palette[Q.color]);
      l.stand(x, y);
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
  /** The lights run along the lamps while the field lives (life.ts), `k` of it (0: they burn as at rest, and the game has them); `flash`: all at once. */
  private chasing = false;
  chase(t: number, k: number, flash: number): void {
    if (!k && !this.chasing) return;
    this.chasing = k > 0;
    const C = sapperLife.lamps, rest = sapperLook.frame.lamps.rest;
    for (let i = 0; i < this.lamps.length; i++) {
      const b = Math.max(flash, (0.5 + 0.5 * Math.cos(TAU * (t / C.period - i / C.wave))) ** C.sharp) * k;
      this.lamps[i].alpha = rest + (1 - rest) * b;
      this.lamps[i].k = 1 + (C.k - 1) * b;
    }
  }
  /** The lamps light up one after another, round the frame, twice. One clock for all of them. */
  wave(tl: gsap.core.Timeline, at: number): void {
    const end = WAVE.again + this.lamps.length * WAVE.againStep + WAVE.in + WAVE.out, run = { t: 0 };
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
    this.cloth?.destroy(true);
  }
}

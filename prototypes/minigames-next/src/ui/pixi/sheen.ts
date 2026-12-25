// THE RUNNING LIGHT: one soft slanted band that crosses a plate, a button, a ticket or a word, once in a while (its look:
// design/parts/sheen.ts). It lies over the whole thing, so the plate, its frame and its words light up together, and it is cut
// to the thing's shape inside its own small shader: no mask, no baked picture, nothing past the edge. The shape is a box with
// round ends (`box`), the solid part of pictures (`pics`: a ticket, the letters of a word), or both as one. A frame only moves
// one number; while the band is off the thing nothing is drawn.
import { GlProgram, Mesh, MeshGeometry, Shader, Texture, UniformGroup, type Sprite, type WebGLRenderer } from "pixi.js";
import { app } from "../../core/app";
import { palette } from "../../design/tokens";
import { sheenLook as L } from "../../design/parts/sheen";
import type { Sticker } from "./sticker";

const VERT = `
in vec2 aPosition;
in vec2 aUV;
out highp vec2 vAt;
out highp vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  vAt = aPosition;
  vUV = aUV;
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
}`;
// highp: the places are px of a plate up to 400 px wide, a phone's mediump would step
const FRAG = `
precision highp float;
in highp vec2 vAt;
in highp vec2 vUV;
out vec4 finalColor;
uniform vec4 uColor;
uniform vec4 uWorldColorAlpha;
uniform sampler2D uTexture;
uniform vec4 uBox;
uniform vec2 uEnd;
uniform vec4 uFrame;
uniform vec4 uBand;
uniform vec2 uCut;
uniform vec2 uGold;
void main() {
  float d = (vAt.x - uBand.x + (vAt.y - uBand.y) * uBand.z) / uBand.w;
  float k = max(0.0, 1.0 - d * d);
  vec2 q = abs(vAt - uBox.xy) - uBox.zw;
  vec2 c = max(q + uEnd, 0.0) / uEnd;
  float box = clamp(max(1.0 - length(c), 0.0) * min(uEnd.x, uEnd.y) / uCut.x, 0.0, 1.0);
  vec2 inside = step(uFrame.xy, vUV) * step(vUV, uFrame.zw);
  vec4 own = texture(uTexture, vUV);
  float pic = smoothstep(uCut.y, 1.0, own.a) * smoothstep(uGold.x, uGold.y, own.g) * inside.x * inside.y;
  finalColor = uColor * uWorldColorAlpha * (k * k * max(box, pic));
}`;
/** a box this small on both sides is no box: nothing of it is lit */
const NONE = -1;
const QUAD = [0, 1, 2, 0, 2, 3];
let program: GlProgram | null = null;
/** the first light is drawn (with nothing lit) in the home's first frames: its program is built under the loading screen, not
 *  in the frame a light first runs in */
let warmFrames = 2;

export class Sheen extends Mesh<MeshGeometry, Shader> {
  private look: { uBox: Float32Array; uEnd: Float32Array; uFrame: Float32Array; uBand: Float32Array; uGold: Float32Array };
  /** the shape has a size */
  private ready = false;
  private from = 0;
  private len = 0;

  /** `delay`: the second (of the clock given to `tick`) its first run starts at */
  constructor(public delay = 0) {
    const values = {
      uBox: { value: new Float32Array([0, 0, NONE, NONE]), type: "vec4<f32>" }, uEnd: { value: new Float32Array([1, 1]), type: "vec2<f32>" },
      uFrame: { value: new Float32Array([1, 1, 0, 0]), type: "vec4<f32>" }, uBand: { value: new Float32Array([0, 0, L.slant, 1]), type: "vec4<f32>" },
      uCut: { value: new Float32Array([L.soft, L.solid]), type: "vec2<f32>" },
      // a whole picture takes the light, whatever its colours (`word` lets only the gold of the letters take it)
      uGold: { value: new Float32Array([NONE, 0]), type: "vec2<f32>" },
    } as const;
    const light = new UniformGroup(values);
    program ??= GlProgram.from({ vertex: VERT, fragment: FRAG, name: "sheen" });
    super({
      geometry: new MeshGeometry({ positions: new Float32Array(QUAD.length + 2), uvs: new Float32Array(QUAD.length + 2), indices: new Uint32Array(QUAD) }),
      shader: new Shader({ glProgram: program, resources: { uTexture: Texture.WHITE.source, light } }),
    });
    this.look = light.uniforms;
    this.label = "sheen";
    this.blendMode = "add";
    this.tint = palette[L.color];
    this.alpha = L.alpha;
    this.eventMode = "none";
    this.renderable = false;
  }

  /** The shape is a box; `rx`, `ry`: its corners' radii (a capsule unless given). */
  box(x: number, y: number, w: number, h: number, rx = h / 2, ry = rx): this {
    this.put([[x, y, w, h, 0, 0, 0, 0]]);
    this.setBox(x, y, w, h, rx, ry);
    this.run(x, y, w, h);
    return this;
  }

  /** The shape is the picture of a sprite that stands unturned in this light's space and, if given, a capsule over it (the
   *  tag on the ticket): one shape, lit once where they lie over each other. */
  pic(s: Sprite, tag?: { x: number; y: number; w: number; h: number }): this {
    const b = s.visualBounds, x = s.x + b.minX * s.scale.x, y = s.y + b.minY * s.scale.y, w = (b.maxX - b.minX) * s.scale.x, h = (b.maxY - b.minY) * s.scale.y;
    const u = s.texture.uvs, x0 = tag ? Math.min(x, tag.x) : x, y0 = tag ? Math.min(y, tag.y) : y;
    const x1 = tag ? Math.max(x + w, tag.x + tag.w) : x + w, y1 = tag ? Math.max(y + h, tag.y + tag.h) : y + h;
    // the quad covers both; the picture's own frame ends where it ends (uFrame)
    const ku = (u.x2 - u.x0) / w, kv = (u.y2 - u.y0) / h;
    this.put([[x0, y0, x1 - x0, y1 - y0, u.x0 + (x0 - x) * ku, u.y0 + (y0 - y) * kv, u.x0 + (x1 - x) * ku, u.y0 + (y1 - y) * kv]]);
    this.shader!.resources.uTexture = s.texture.source;
    this.look.uFrame.set([u.x0, u.y0, u.x2, u.y2]);
    if (tag) this.setBox(tag.x, tag.y, tag.w, tag.h, tag.h / 2, tag.h / 2);
    this.run(x0, y0, x1 - x0, y1 - y0);
    return this;
  }

  /** The shape is a word's letters (a word with no plate of its own), as they stand now: the light is put into its `face` and goes with
   *  the letters when the word changes. */
  word(s: Sticker): this {
    const quads = s.parts.map((p) => {
      const b = p.visualBounds, u = p.texture.uvs;
      return [p.x + b.minX, p.y + b.minY, b.maxX - b.minX, b.maxY - b.minY, u.x0, u.y0, u.x2, u.y2];
    });
    if (!quads.length) return this;
    this.put(quads);
    this.shader!.resources.uTexture = s.parts[0].texture.source;
    this.look.uFrame.set([0, 0, 1, 1]);
    this.look.uGold.set(L.gold);
    // as high as a letter's picture, so the band is as wide on a word as on a plate of its height
    const l = s.letters, [, y, , h] = quads[0];
    this.run(l.x, y, l.width, h);
    s.face.addChild(this);
    s.light = this;
    return this;
  }

  /** Quads: x, y, w, h and the picture's corners in its page (u0, v0, u1, v1). */
  private put(quads: number[][]): void {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    quads.forEach(([x, y, w, h, u0, v0, u1, v1], i) => {
      pos.push(x, y, x + w, y, x + w, y + h, x, y + h);
      uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
      idx.push(...QUAD.map((k) => k + i * (QUAD.length - 2)));
    });
    const g = this.geometry;
    g.positions = new Float32Array(pos);
    g.uvs = new Float32Array(uv);
    if (g.indices.length !== idx.length) g.indices = new Uint32Array(idx);
  }
  private setBox(x: number, y: number, w: number, h: number, rx: number, ry: number): void {
    this.look.uBox.set([x + w / 2, y + h / 2, w / 2, h / 2]);
    this.look.uEnd.set([Math.max(1, Math.min(rx, w / 2)), Math.max(1, Math.min(ry, h / 2))]);
  }
  /** The band's way over the shape: from wholly before its left edge to wholly past its right one. */
  private run(x: number, y: number, w: number, h: number): void {
    this.ready = w > 0 && h > 0;
    const half = h * L.half, reach = half + (h * L.slant) / 2;
    this.look.uBand[1] = y + h / 2;
    this.look.uBand[3] = Math.max(1, half);
    this.from = x - reach;
    this.len = w + reach * 2;
    this.look.uBand[0] = this.from;
  }

  /** `t`: seconds of the clock */
  tick(t: number): void {
    if (this.destroyed) return;
    const at = (((t - this.delay) % L.period) + L.period) % L.period * L.speed;
    const run = this.ready && at < this.len;
    const on = (run || warmFrames > 0) && !!(app.renderer as WebGLRenderer).gl;
    if (warmFrames > 0) warmFrames--;
    if (this.renderable !== on) this.renderable = on;
    if (run) this.look.uBand[0] = this.from + at;
  }

  /** no light now: it costs a draw call of its own */
  rest(): void {
    if (this.renderable && warmFrames <= 0) this.renderable = false;
  }

  override destroy(options?: Parameters<Mesh["destroy"]>[0]): void {
    if (this.destroyed) return;
    const g = this.geometry, s = this.shader;
    super.destroy(options);
    g.destroy(true);
    s?.destroy();
  }
}

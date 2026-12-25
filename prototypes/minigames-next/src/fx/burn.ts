// Fire for words: `Burn` draws the letters of a sticker as they char and burn away from their feet up, a glowing edge running before the hole; `Flames`
// are the tongues behind them. Each is one mesh with a small shader of its own (one draw call, nothing baked, no mask); a frame moves two numbers.
// Look: design/parts/burn.ts. Without WebGL (Pixi on WebGPU) nothing of it is drawn, and the letters only fade.
import { GlProgram, Mesh, MeshGeometry, Shader, Texture, UniformGroup, type WebGLRenderer } from "pixi.js";
import { app } from "../core/app";
import { burnLook as B } from "../design/parts/burn";
import { palette, type ColorName } from "../design/tokens";
import type { Sticker } from "../ui/pixi/sticker";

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
const NOISE = `
precision highp float;
in highp vec2 vAt;
in highp vec2 vUV;
out vec4 finalColor;
uniform vec4 uColor;
uniform vec4 uWorldColorAlpha;
uniform vec4 uBox;
uniform vec2 uLive;
uniform vec3 uDeep;
uniform vec3 uWarm;
uniform vec3 uHot;
float hash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  return noise(p) * 0.55 + noise(p * 2.1 + 17.0) * 0.3 + noise(p * 4.3 + 5.0) * 0.15;
}`;
/** uLive: how far it has burnt 0..1, the clock */
const LETTERS = `${NOISE}
uniform sampler2D uTexture;
void main() {
  vec4 own = texture(uTexture, vUV);
  vec2 q = (vAt - uBox.xy) / uBox.w;
  float lit = smoothstep(0.0, 0.04, uLive.x);
  float d = fbm(q * 5.0 + vec2(0.0, uLive.y * 0.12)) * 0.62 + (1.0 - q.y) * 0.5 - uLive.x * 1.18;
  float there = smoothstep(0.0, 0.025, d);
  float coal = (1.0 - smoothstep(0.05, 0.3, d)) * lit;
  float edge = (1.0 - smoothstep(0.0, 0.1, d)) * lit;
  vec3 body = own.rgb * mix(1.0, 0.16, coal) + mix(uWarm, uHot, edge) * edge * edge * own.a * 1.25;
  finalColor = vec4(body, own.a) * there * uWorldColorAlpha * uColor;
}`;
/** uLive: how high they stand 0..1, the clock */
const TONGUES = `${NOISE}
void main() {
  vec2 q = (vAt - uBox.xy) / uBox.zw;
  float up = 1.0 - q.y, wide = uBox.z / uBox.w;
  float sway = (noise(vec2(up * 2.5, uLive.y * 1.3)) - 0.5) * 0.16 * up;
  vec2 p = vec2((q.x + sway) * wide, up);
  float n = fbm(vec2(p.x * 4.2, p.y * 1.9 - uLive.y * 1.5)) * 0.72 + noise(vec2(p.x * 9.0, p.y * 3.6 - uLive.y * 2.6)) * 0.28;
  float side = smoothstep(0.0, 0.26, q.x) * smoothstep(1.0, 0.74, q.x);
  float foot = smoothstep(0.0, 0.14, up);
  float v = clamp((n * 1.75 * side - 0.18) * foot - up * (1.55 - uLive.x * 0.75) + uLive.x * 0.16, 0.0, 1.0) * smoothstep(0.0, 0.25, uLive.x) * side;
  vec3 c = mix(uDeep, uWarm, smoothstep(0.02, 0.32, v));
  c = mix(c, uHot, smoothstep(0.34, 0.75, v));
  float a = smoothstep(0.0, 0.2, v);
  finalColor = vec4(c * a, a) * uWorldColorAlpha * uColor;
}`;
const QUAD = [0, 1, 2, 0, 2, 3];
const programs: Partial<Record<"letters" | "tongues", GlProgram>> = {};
const rgb = (c: ColorName): Float32Array => Float32Array.from([16, 8, 0], (s) => ((palette[c] >> s) & 255) / 255); // not-look: the bytes of a colour

class Fire extends Mesh<MeshGeometry, Shader> {
  private readonly live: Float32Array;
  protected readonly box: Float32Array;
  constructor(kind: "letters" | "tongues") {
    const values = {
      uBox: { value: new Float32Array([0, 0, 1, 1]), type: "vec4<f32>" }, uLive: { value: new Float32Array(2), type: "vec2<f32>" },
      uDeep: { value: rgb(B.deep), type: "vec3<f32>" }, uWarm: { value: rgb(B.warm), type: "vec3<f32>" }, uHot: { value: rgb(B.hot), type: "vec3<f32>" },
    } as const;
    const fire = new UniformGroup(values);
    const glProgram = (programs[kind] ??= GlProgram.from({ vertex: VERT, fragment: kind === "letters" ? LETTERS : TONGUES, name: kind }));
    super({
      geometry: new MeshGeometry({ positions: new Float32Array(QUAD.length + 2), uvs: new Float32Array(QUAD.length + 2), indices: new Uint32Array(QUAD) }),
      shader: new Shader({ glProgram, resources: { uTexture: Texture.WHITE.source, fire } }),
    });
    this.label = kind;
    this.eventMode = "none";
    this.live = fire.uniforms.uLive as Float32Array;
    this.box = fire.uniforms.uBox as Float32Array;
  }
  /** can it be drawn at all */
  static get able(): boolean {
    return !!(app.renderer as WebGLRenderer).gl;
  }
  /** 0..1: how far it has burnt, or how high the tongues stand */
  get k(): number {
    return this.live[0];
  }
  set k(v: number) {
    this.live[0] = v;
  }
  /** s of the clock */
  tick(t: number): void {
    this.live[1] = t;
  }
  protected put(quads: readonly (readonly number[])[]): void {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    quads.forEach(([x, y, w, h, u0, v0, u1, v1], i) => {
      pos.push(x, y, x + w, y, x + w, y + h, x, y + h);
      uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
      idx.push(...QUAD.map((k) => k + i * (QUAD.length - 2)));
    });
    this.geometry.positions = new Float32Array(pos);
    this.geometry.uvs = new Float32Array(uv);
    this.geometry.indices = new Uint32Array(idx);
  }
  override destroy(options?: Parameters<Mesh["destroy"]>[0]): void {
    if (this.destroyed) return;
    const g = this.geometry, s = this.shader;
    super.destroy(options);
    g.destroy(true);
    s?.destroy();
  }
}

/** The letters of `word` (one sprite a letter), as they stand now: it lies in the word's own place and is drawn instead of them. */
export class Burn extends Fire {
  constructor(word: Sticker) {
    super("letters");
    const quads = word.parts.map((p) => {
      const b = p.visualBounds, u = p.texture.uvs;
      return [p.x + b.minX * p.scale.x, p.y + b.minY * p.scale.y, (b.maxX - b.minX) * p.scale.x, (b.maxY - b.minY) * p.scale.y, u.x0, u.y0, u.x2, u.y2];
    });
    const x = Math.min(...quads.map((q) => q[0])), y = Math.min(...quads.map((q) => q[1]));
    this.put(quads);
    this.shader!.resources.uTexture = word.parts[0].texture.source;
    this.box.set([x, y, Math.max(...quads.map((q) => q[0] + q[2])) - x, Math.max(...quads.map((q) => q[1] + q[3])) - y]);
  }
}

/** The tongues of a fire `w` wide and `h` tall at its highest; origin: the middle of its foot. */
export class Flames extends Fire {
  constructor(w: number, h: number) {
    super("tongues");
    this.put([[-w / 2, -h, w, h, 0, 0, 1, 1]]);
    this.box.set([-w / 2, -h, w, h]);
    this.blendMode = "add";
  }
}

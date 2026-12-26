// Fire for words: `Burn` draws the letters of a sticker as they char and burn away from their feet up, a glowing edge running before the hole; `Flames`
// are the tongues behind them. Each is one mesh with a small shader of its own (one draw call, nothing baked, no mask); a frame moves two numbers.
// Look: design/parts/burn.ts. Without WebGL (Pixi on WebGPU) nothing of it is drawn, and the letters only fade.
import { GlProgram, Mesh, MeshGeometry, Shader, Texture, UniformGroup, type WebGLRenderer } from "pixi.js";
import { app } from "../core/app";
import { burnLook as B, LETTERS, TONGUES } from "../design/parts/burn";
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
  }
}

// The fire round the clockwork of «Завод»: a ring of triangles (nothing is drawn in its empty middle) with a small shader; a frame only moves numbers.
import { GlProgram, Mesh, MeshGeometry, Shader, UniformGroup } from "pixi.js";
import { windLook, windShader } from "../../design/parts/reelsWind";
import { TAU } from "../../fx/curves";

const F = windLook.fire;
const VERT = `
in vec2 aPosition;
out highp vec2 vAt;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  vAt = aPosition;
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
}`;
let made: GlProgram | null = null;
const program = (): GlProgram => (made ??= GlProgram.from({ vertex: VERT, fragment: windShader, name: "reelsWind" }));

function hoop(): MeshGeometry {
  const n = F.sides, at = new Float32Array(4 * n), tris: number[] = [], far = F.outer / Math.cos(Math.PI / n), near = F.r * F.inner;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, x = Math.cos(a), y = Math.sin(a), j = (i + 1) % n;
    at.set([x * far, y * far, x * near, y * near], 4 * i);
    tris.push(2 * i, 2 * j, 2 * i + 1, 2 * i + 1, 2 * j, 2 * j + 1);
  }
  return new MeshGeometry({ positions: at, uvs: new Float32Array(4 * n), indices: new Uint32Array(tris) });
}

export class WindFire extends Mesh<MeshGeometry, Shader> {
  /** the radius, the reach, how much is alight, the power */
  readonly ring: Float32Array;
  /** climbed, swirled, how hot, how much of it is seen */
  readonly flow: Float32Array;
  constructor() {
    const values = { uRing: { value: new Float32Array([F.r, F.reach, 0, 0]), type: "vec4<f32>" }, uFlow: { value: new Float32Array(4), type: "vec4<f32>" } } as const;
    const fire = new UniformGroup(values);
    super({ geometry: hoop(), shader: new Shader({ glProgram: program(), resources: { fire } }) });
    this.ring = fire.uniforms.uRing;
    this.flow = fire.uniforms.uFlow;
    this.label = "windFire";
    this.eventMode = "none";
  }
  /** its corners and its numbers leave the graphics card with it */
  override destroy(): void {
    const { geometry, shader } = this;
    super.destroy({ children: true });
    geometry.destroy(true);
    shader?.destroy();
  }
}

// Fire that lives on the edge of a box: tongues that lick away from the edge and climb, a white-hot thread, a crackling bolt round it, streams of
// light that run up the sides. A ring of four strips (nothing is drawn in the box's empty middle) with a small shader: a frame only moves numbers.
import { GlProgram, Mesh, MeshGeometry, Shader, UniformGroup } from "pixi.js";
import { spinLook } from "../../design/parts/reelsSpin";
import { fireShader } from "../../design/parts/reelsFire";

const F = spinLook.tense.fire;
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
const program = (): GlProgram => (made ??= GlProgram.from({ vertex: VERT, fragment: fireShader, name: "reelsFire" }));
let made: GlProgram | null = null;
/** two triangles for each side of the ring between the corners 0..3 (outer) and 4..7 (inner) */
const RING = [0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]; // not-look: the corners' numbers

export class Fire extends Mesh<MeshGeometry, Shader> {
  private readonly box: Float32Array;
  /** climbed, run, the bolt's seed, the power */
  readonly flow: Float32Array;
  /** half the frame's height, the way from lamp to lamp, the bar, how far the lamps' wave has run */
  readonly bar: Float32Array;
  constructor() {
    const values = { uBox: { value: new Float32Array([1, 1, 1, 1]), type: "vec4<f32>" }, uFlow: { value: new Float32Array([0, 0, 0, 0]), type: "vec4<f32>" }, uBar: { value: new Float32Array([1, 1, 1, 0]), type: "vec4<f32>" } } as const;
    const fire = new UniformGroup(values);
    super({
      geometry: new MeshGeometry({ positions: new Float32Array(2 * 8), uvs: new Float32Array(2 * 8), indices: new Uint32Array(RING) }), // not-look: eight corners
      shader: new Shader({ glProgram: program(), resources: { fire } }),
    });
    this.box = fire.uniforms.uBox;
    this.flow = fire.uniforms.uFlow;
    this.bar = fire.uniforms.uBar;
    this.label = "reelsFire";
    this.blendMode = "add";
    this.eventMode = "none";
  }
  /** The box it burns on, its middle at the mesh's own; the frame on it: its height, from lamp to lamp, how wide its bar is. */
  fit(w: number, h: number, tall: number, pitch: number, bar: number): void {
    const p = this.geometry.positions, x = w / 2, y = h / 2, P = F.pad;
    this.box.set([x, y, F.pad, F.reach]);
    this.bar.set([tall / 2, pitch, bar]);
    for (let i = 0; i < 2; i++) { // not-look: the outer corners, the inner ones
      const e = i ? -F.inner : P, X = Math.max(0, x + e), Y = Math.max(0, y + e);
      p.set([-X, -Y, X, -Y, X, Y, -X, Y], i * 8); // not-look: eight numbers a rectangle
    }
    this.geometry.getBuffer("aPosition").update();
  }
  /** its corners and its numbers leave the graphics card with it */
  override destroy(): void {
    const { geometry, shader } = this;
    super.destroy({ children: true });
    geometry.destroy(true);
    shader?.destroy();
  }
}

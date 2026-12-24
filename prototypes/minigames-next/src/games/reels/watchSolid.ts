// The watch of «Тапай, заводи» on the graphics card: one mesh with true depth. Whoever leads it moves the numbers of its pieces; nothing is made in a frame.
import { Buffer, BufferUsage, Geometry, GlProgram, Mesh, Shader, State, UniformGroup } from "pixi.js";
import { PIECES } from "../../design/watch/look";
import { watchPaint, watchVertex } from "../../design/watch/shader";
import { type Solid, watchSolid } from "../../design/watch/shape";

let made: GlProgram | null = null;
const program = (): GlProgram => (made ??= GlProgram.from({ vertex: watchVertex, fragment: watchPaint, name: "reelsWatch" }));
const NUMBERS = 16;

export class WatchSolid extends Mesh<Geometry, Shader> {
  /** a matrix for each piece, one after another */
  readonly pieces: Float32Array;
  /** scale x, y and place of the picture's middle, in shares of half of the target */
  readonly view: Float32Array;
  /** the strap: how far it is rolled (rad over its length), its whip, the whip's phase; how strong the perspective is */
  readonly strap: Float32Array;
  /** the shutter 0..1, the heat 0..1, the clock (s), how white it burns */
  readonly mood: Float32Array;
  /** the coloured light round it and how much of it */
  readonly glow: Float32Array;
  /** how many stones are alight; the flash of the last one */
  readonly lamps: Float32Array;
  constructor(solid: Solid = watchSolid()) {
    const values = {
      uPart: { value: new Float32Array(PIECES * NUMBERS), type: "mat4x4<f32>", size: PIECES }, uView: { value: new Float32Array([1, 1, 0, 0]), type: "vec4<f32>" }, uStrap: { value: new Float32Array([1, 0, 0, 0.2]), type: "vec4<f32>" }, // not-look: overwritten before it is drawn
      uMood: { value: new Float32Array(4), type: "vec4<f32>" }, uGlow: { value: new Float32Array(4), type: "vec4<f32>" }, uLamps: { value: new Float32Array(4), type: "vec4<f32>" },
    } as const;
    const watch = new UniformGroup(values), corners = (data: Float32Array): Buffer => new Buffer({ data, usage: BufferUsage.VERTEX });
    const geometry = new Geometry({
      attributes: { aPosition: { buffer: corners(solid.at), format: "float32x3" }, aNormal: { buffer: corners(solid.normal), format: "float32x3" }, aData: { buffer: corners(solid.data), format: "float32x4" } },
      indexBuffer: new Buffer({ data: solid.index, usage: BufferUsage.INDEX }),
    });
    const state = State.for2d();
    state.depthTest = true;
    state.depthMask = true;
    super({ geometry, shader: new Shader({ glProgram: program(), resources: { watch } }), state });
    const u = watch.uniforms;
    this.pieces = u.uPart as Float32Array;
    this.view = u.uView as Float32Array;
    this.strap = u.uStrap as Float32Array;
    this.mood = u.uMood as Float32Array;
    this.glow = u.uGlow as Float32Array;
    this.lamps = u.uLamps as Float32Array;
    this.label = "windWatch";
    this.eventMode = "none";
  }
  override destroy(): void {
    const { geometry, shader } = this;
    super.destroy({ children: true });
    geometry.destroy(true);
    shader?.destroy();
  }
}

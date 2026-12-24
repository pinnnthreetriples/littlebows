// The mouth of the watch of «Тапай, заводи»: a picture of the screen, taken once, is wound up and goes into the watch; then the ring that brings the reels back.
import { Container, GlProgram, Mesh, MeshGeometry, RenderTexture, Shader, UniformGroup } from "pixi.js";
import { app } from "../../core/app";
import { mawLook } from "../../design/watch/look";
import { mawPaint, mawVertex } from "../../design/watch/shader";

let made: GlProgram | null = null;
const program = (): GlProgram => (made ??= GlProgram.from({ vertex: mawVertex, fragment: mawPaint, name: "reelsMaw" }));

export class Maw {
  /** all of the screen, under the watch; its ribbons over it */
  readonly back: Mesh<MeshGeometry, Shader>;
  readonly front: Mesh<MeshGeometry, Shader>;
  /** the watch's middle, shares of the screen; the screen's width by its height; the watch's radius by it */
  readonly at: Float32Array;
  /** how far it has gone, the point of light, the ring, the clock */
  readonly pull: Float32Array;
  private readonly picture = RenderTexture.create({ width: 1, height: 1, resolution: mawLook.sharp }); // not-look: grows to the page in place()
  constructor() {
    const both = new UniformGroup({ uAt: { value: new Float32Array([0.5, 0.5, 0.5, 0.2]), type: "vec4<f32>" }, uPull: { value: new Float32Array(4), type: "vec4<f32>" } }); // not-look: overwritten before it is drawn
    const lay = (front: number): Mesh<MeshGeometry, Shader> => {
      const geometry = new MeshGeometry({ positions: new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), uvs: new Float32Array(8), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) }); // not-look: two numbers a corner
      const side = new UniformGroup({ uFront: { value: front, type: "f32" } });
      const shader = new Shader({ glProgram: program(), resources: { both, side, uScreen: this.picture.source, uSampler: this.picture.source.style } }), m = new Mesh({ geometry, shader });
      this.made.push({ geometry, shader });
      m.eventMode = "none";
      m.visible = false;
      m.label = "windMaw";
      return m;
    };
    this.back = lay(0);
    this.front = lay(1);
    this.at = both.uniforms.uAt as Float32Array;
    this.pull = both.uniforms.uPull as Float32Array;
  }
  /** the page has its size: the picture's room on the graphics card is taken, and the shader is made */
  place(stand: Container): void {
    const { width, height } = app.screen;
    if (this.picture.width !== width || this.picture.height !== height) this.picture.resize(width, height);
    this.at[2] = width / height;
    this.back.visible = true;
    app.renderer.render({ container: stand, target: this.picture });
    this.back.visible = false;
  }
  /** the screen as it is now, without what must not be on it */
  take(): void {
    app.renderer.render({ container: app.stage, target: this.picture });
  }
  private readonly made: { geometry: MeshGeometry; shader: Shader }[] = [];
  destroy(): void {
    for (const { geometry, shader } of this.made) {
      geometry.destroy(true);
      shader.destroy();
    }
    this.picture.destroy(true);
  }
}

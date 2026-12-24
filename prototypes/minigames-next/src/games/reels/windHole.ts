// The mouth of the watch of «Тапай, заводи»: a picture of the whole screen, taken once as the time stands, goes into the dial (the paint: design/parts/reelsHole.ts). While it does nothing of the page under
// it is drawn; the watch and what flies into it stand between its two quads. Then a ring of light gives the live page back.
import { Container, GlProgram, Mesh, MeshGeometry, RenderTexture, Shader, UniformGroup } from "pixi.js";
import { app } from "../../core/app";
import { holeLook as L, holePaint, holeVertex } from "../../design/parts/reelsHole";
import { part } from "./parts";

/** of a quad over the whole screen */
const CORNERS = [-1, -1, 1, -1, 1, 1, -1, 1] as const;
let made: GlProgram | null = null;
const program = (): GlProgram => (made ??= GlProgram.from({ vertex: holeVertex, fragment: holePaint, name: "windHole" }));
interface Home { readonly c: Container; readonly parent: Container; readonly at: number }

export class Hole {
  /** over all the page, under the arrow back */
  readonly root = new Container({ label: "windMouth" });
  /** how far the screen has gone in, how far the dial is open, the ring of the blow, how far the night has come in after it */
  readonly pull: Float32Array;
  /** the spiral: how far it has run in, its turn, how fast it runs (under 0: the size of the last point of light); the clock */
  readonly run: Float32Array;
  private readonly at: Float32Array;
  private readonly picture = RenderTexture.create({ width: 1, height: 1, resolution: L.sharp }); // not-look: grows to the page in place()
  private readonly back: Mesh<MeshGeometry, Shader>;
  private readonly front: Mesh<MeshGeometry, Shader>;
  /** what stands between the quads; the hands over the open dial, in the measure of the watch; what falls in, over all of it; where they were before */
  private readonly seat = new Container({ label: "windMouthSeat" });
  private readonly hold = new Container({ label: "windMouthHands" });
  private readonly over = new Container({ label: "windMouthOver" });
  private readonly homes: Home[] = [];
  private hides = false;

  constructor() {
    const dial = part("rl_wa_dial"), u = dial.uvs;
    const both = new UniformGroup({
      uFrame: { value: new Float32Array([(u.x0 + u.x2) / 2, (u.y0 + u.y2) / 2, (u.x2 - u.x0) / 2, (u.y2 - u.y0) / 2]), type: "vec4<f32>" }, uAt: { value: new Float32Array([0.5, 0.5, 0.5, 0.2]), type: "vec4<f32>" }, // not-look: overwritten before it is drawn
      uPull: { value: new Float32Array(4), type: "vec4<f32>" }, uRun: { value: new Float32Array(4), type: "vec4<f32>" }, // not-look: four numbers each
    });
    const lay = (front: number): Mesh<MeshGeometry, Shader> => {
      const side = new UniformGroup({ uFront: { value: front, type: "f32" } });
      const geometry = new MeshGeometry({ positions: new Float32Array(CORNERS), uvs: new Float32Array(8), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) }); // not-look: two numbers a corner
      return new Mesh({ geometry, shader: new Shader({ glProgram: program(), resources: { both, side, uScreen: this.picture.source, uDial: dial.source } }), label: "windHole" });
    };
    this.back = lay(0);
    this.front = lay(1);
    this.at = both.uniforms.uAt as Float32Array;
    this.pull = both.uniforms.uPull as Float32Array;
    this.run = both.uniforms.uRun as Float32Array;
    this.root.eventMode = "none";
    this.root.visible = false;
    this.root.addChild(this.back, this.seat, this.front, this.hold, this.over);
    this.root.once("destroyed", () => this.destroy());
  }
  /** the page has its size: the picture's room on the graphics card is taken and the paint is made now, not in the frame the screen goes in */
  place(): void {
    const { width, height } = app.screen, { back, root } = this;
    if (this.picture.width !== width || this.picture.height !== height) this.picture.resize(width, height);
    this.at[2] = width / height;
    if (this.on) return;
    const stand = new Container(), speck = RenderTexture.create({ width: 1, height: 1 }); // not-look: the paint may not read what it is laid on
    app.renderer.render({ container: stand, target: this.picture });
    stand.addChild(back);
    app.renderer.render({ container: stand, target: speck });
    root.addChildAt(back, 0);
    stand.destroy();
    speck.destroy(true);
  }
  get on(): boolean {
    return this.root.visible;
  }
  /** The screen is taken as it is, without `mid`, `hands` and `top`: they come up between the quads and over them. Of one parent the lower ones first. */
  take(mid: readonly Container[], hands: Container, top: Container): void {
    const { homes } = this;
    for (const c of mid) homes.push({ c, parent: c.parent!, at: c.parent!.getChildIndex(c) });
    for (const c of [top, hands]) homes.push({ c, parent: c.parent!, at: c.parent!.getChildIndex(c) });
    for (const { c } of homes) c.renderable = false;
    this.lids(false);
    app.renderer.render({ container: app.stage, target: this.picture });
    this.lids(true);
    for (const { c } of homes) c.renderable = true;
    this.seat.addChild(...mid);
    this.hold.addChild(hands);
    this.over.addChild(top);
    this.pull.fill(0);
    this.run.fill(0);
    this.root.visible = true;
    // this frame has drawn the page already: the front has nothing to show yet
    this.front.visible = false;
    this.cover(true);
  }
  /** the watch stands at (x, y) of the stage, `k` times its size; `r`: how wide its dial is, its own units */
  aim(x: number, y: number, k: number, r: number): void {
    this.front.visible = this.pull[1] > 0 && k > 0;
    const { a, d: e, tx, ty } = this.root.worldTransform, { width, height } = app.screen, { at } = this, far = Math.max(k * r * a, 0.5); // not-look: never nothing
    this.hold.position.set(x, y);
    this.hold.scale.set(k);
    at[0] = (x * a + tx) / width;
    at[1] = (y * e + ty) / height;
    at[3] = far / height;
    const p = this.front.geometry.getBuffer("aPosition"), d = p.data as Float32Array, w = (2 * far * L.front) / width, h = (2 * far * L.front) / height, cx = at[0] * 2 - 1, cy = 1 - at[1] * 2;
    for (let i = 0; i < CORNERS.length; i += 2) {
      d[i] = cx + CORNERS[i] * w;
      d[i + 1] = cy + CORNERS[i + 1] * h;
    }
    p.update();
  }
  /** the page is live again under the ring of the blow; the watch and the rest go back where they were */
  burst(): void {
    this.cover(false);
    this.front.visible = false;
    for (const { c, parent, at } of this.homes) parent.addChildAt(c, at);
    this.homes.length = 0;
  }
  /** nothing of it is left */
  off(): void {
    if (!this.on) return;
    this.burst();
    this.root.visible = false;
  }
  /** what lies over it (the arrow back) stays there and is not in the picture that goes in */
  private lids(on: boolean): void {
    const all = this.root.parent?.children ?? [];
    for (let i = all.indexOf(this.root) + 1; i < all.length; i++) all[i].renderable = on;
  }
  /** what lies under it need not be drawn */
  private cover(on: boolean): void {
    if (on === this.hides) return;
    this.hides = on;
    const all = this.root.parent?.children ?? [];
    for (let i = 0, n = all.indexOf(this.root); i < n; i++) all[i].renderable = !on;
  }
  private destroy(): void {
    for (const m of [this.back, this.front]) m.shader?.destroy();
    this.picture.destroy(true);
  }
}

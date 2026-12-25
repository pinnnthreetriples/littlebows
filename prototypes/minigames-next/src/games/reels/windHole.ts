// The mouth of the watch of «Тапай, заводи»: a picture of the whole screen, taken once as the time stands, goes into the dial (the paint: design/parts/reelsHole.ts). While it does nothing of the page under
// it is drawn; the watch and what flies into it stand between its two quads. As we fly through the clockwork the page is taken again, as it is now: that picture unwinds at the end of the tunnel, and as it lies
// in its place the live page takes over.
import { Container, GlProgram, Mesh, MeshGeometry, RenderTexture, Shader, UniformGroup } from "pixi.js";
import { drawAhead, type Step } from "../../core/ahead";
import { app } from "../../core/app";
import { warm } from "../../core/assets";
import { holeLook as L, holePaint, holeVertex } from "../../design/parts/reelsHole";
import type { Works } from "./windWorks";

/** of a quad over the whole screen */
const CORNERS = [-1, -1, 1, -1, 1, 1, -1, 1] as const;
let made: GlProgram | null = null;
const program = (): GlProgram => (made ??= GlProgram.from({ vertex: holeVertex, fragment: holePaint, name: "windHole" }));
interface Home { readonly c: Container; readonly parent: Container; readonly at: number }

export class Hole {
  /** over all the page, under the arrow back */
  readonly root = new Container({ label: "windMouth" });
  /** how far the screen is wound up, how far the dial is open, nothing, how little of the screen is seen */
  readonly pull: Float32Array;
  /** the light on the rim as the last of the screen goes in, the size of the screen as it comes back, whether it does (0 or 1: it is not torn then, and seen whole from afar), the clock */
  readonly run: Float32Array;
  /** how the tunnel bends (across, up), how much we fly, the light at its end */
  readonly way: Float32Array;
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

  /** `works`: the clockwork behind the watch; what it is painted with is the tunnel's too */
  constructor(private readonly works: Works) {
    const both = new UniformGroup({
      uAt: { value: new Float32Array([0.5, 0.5, 0.5, 0.2]), type: "vec4<f32>" }, // not-look: overwritten before it is drawn
      uPull: { value: new Float32Array(4), type: "vec4<f32>" }, uRun: { value: new Float32Array(4), type: "vec4<f32>" }, uWay: { value: new Float32Array(4), type: "vec4<f32>" }, // not-look: four numbers each
    });
    const lay = (front: number): Mesh<MeshGeometry, Shader> => {
      const side = new UniformGroup({ uFront: { value: front, type: "f32" } });
      const geometry = new MeshGeometry({ positions: new Float32Array(CORNERS), uvs: new Float32Array(8), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) }); // not-look: two numbers a corner
      return new Mesh({ geometry, shader: new Shader({ glProgram: program(), resources: { both, side, works: works.numbers, uScreen: this.picture.source, uRings: works.rings.source } }), label: "windHole" });
    };
    this.back = lay(0);
    this.front = lay(1);
    this.at = both.uniforms.uAt as Float32Array;
    this.pull = both.uniforms.uPull as Float32Array;
    this.run = both.uniforms.uRun as Float32Array;
    this.way = both.uniforms.uWay as Float32Array;
    this.root.eventMode = "none";
    this.root.visible = false;
    this.root.addChild(this.back, this.seat, this.front, this.hold, this.over);
    this.root.once("destroyed", () => this.destroy());
  }
  /** the page has its size: the picture's room on the graphics card is taken and the paint is made now, not in the frame the screen goes in */
  place(): void {
    const { width, height } = app.screen;
    if (this.picture.width !== width || this.picture.height !== height) this.picture.resize(width, height);
    this.at[2] = width / height;
    if (this.painted && !this.on) for (const step of this.steps()) step();
  }
  /** That room and the two paints, each a step: as the theatre is made they come one by one (all in one frame it stood for 60 ms on a slow phone). */
  steps(): Step[] {
    const stand = new Container();
    return [() => app.renderer.render({ container: stand, target: this.picture }), () => warm([this.works.rings.source]), () => this.paint(this.works, stand), () => {
      this.paint(this.back, stand);
      stand.destroy();
      this.painted = true;
    }];
  }
  private painted = false;
  private paint(c: Container, stand: Container): void {
    const under = c.parent, at = under?.getChildIndex(c) ?? 0, seen = c.visible;
    c.visible = true;
    drawAhead(c, stand);
    under?.addChildAt(c, at);
    c.visible = seen;
  }
  get on(): boolean {
    return this.root.visible;
  }
  /** The screen is taken as it is, without `mid`, `hands` and `tops`: they come up between the quads and over them; without `glare`: what only shines. Of one parent the lower ones first. */
  take(mid: readonly Container[], hands: Container, tops: readonly Container[], glare: readonly Container[]): void {
    const { homes } = this;
    for (const c of mid) homes.push({ c, parent: c.parent!, at: c.parent!.getChildIndex(c) });
    for (const c of [...tops, hands]) homes.push({ c, parent: c.parent!, at: c.parent!.getChildIndex(c) });
    for (const { c } of homes) c.renderable = false;
    this.works.cut(true);
    this.shoot(glare);
    this.works.cut(false);
    for (const { c } of homes) c.renderable = true;
    this.seat.addChild(...mid);
    this.hold.addChild(hands);
    this.over.addChild(...tops);
    this.pull.fill(0);
    this.run.fill(0);
    this.way.fill(0);
    this.run[1] = 1; // not-look: its own size
    this.root.visible = true;
    // this frame has drawn the page already: the front has nothing to show yet
    this.front.visible = false;
    this.cover(true);
  }
  /** the page as it is now takes the place of the one that has gone in: nothing of that is seen any more */
  again(glare: readonly Container[]): void {
    const { root, works } = this;
    root.visible = works.renderable = false;
    this.cover(false);
    this.shoot(glare);
    this.cover(true);
    root.visible = works.renderable = true;
  }
  /** a picture of the page, without the arrow back that lies over it */
  private shoot(glare: readonly Container[]): void {
    for (const c of glare) c.renderable = false;
    this.lids(false);
    app.renderer.render({ container: app.stage, target: this.picture, clearColor: [0, 0, 0, 0] }); // not-look: clear
    this.lids(true);
    for (const c of glare) c.renderable = true;
  }
  /** the watch stands at (x, y) of the stage, `k` times its size (`rest`: as it was before); `r`: how wide its dial is, its own units; `hands`: how big its hands are still, how far they have turned as they fall */
  aim(x: number, y: number, k: number, rest: number, r: number, hands: number, turn: number): void {
    const { a, d: e, tx, ty } = this.root.worldTransform, { width, height } = app.screen, { at } = this, far = Math.max(k * r * a, 0.5); // not-look: never nothing
    this.hold.position.set(x, y);
    this.hold.scale.set(k * hands);
    this.hold.rotation = turn;
    at[0] = (x * a + tx) / width;
    at[1] = (y * e + ty) / height;
    at[3] = far / height;
    this.front.visible = this.pull[1] > 0;
    // its dial is wider than the screen: what is behind the watch is not seen
    this.back.visible = !this.front.visible || at[3] < L.all;
    this.works.seen(rest * a, height);
    const p = this.front.geometry.getBuffer("aPosition"), d = p.data as Float32Array, w = (2 * far * L.front) / width, h = (2 * far * L.front) / height, cx = at[0] * 2 - 1, cy = 1 - at[1] * 2;
    for (let i = 0; i < CORNERS.length; i += 2) {
      d[i] = cx + CORNERS[i] * w;
      d[i + 1] = cy + CORNERS[i + 1] * h;
    }
    p.update();
  }
  /** we are through its dial: the watch is behind us */
  through(): void {
    this.pull[1] = 0;
    this.front.visible = false;
    this.back.visible = true;
  }
  /** nothing of it is left: the page is live again, the watch and the rest go back where they were */
  off(): void {
    if (!this.on) return;
    this.cover(false);
    this.root.visible = false;
    for (const { c, parent, at } of this.homes) parent.addChildAt(c, at);
    this.homes.length = 0;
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

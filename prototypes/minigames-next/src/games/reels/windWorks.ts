// The great clockwork behind the watch of «Тапай, заводи»: rings of cogs, stones and numerals that turn one against the other. It lies hidden behind the watch, every tap throws it farther open and faster round; at the
// climax the screen falls into it (windHole.ts draws it then, from the same numbers). One quad with a shader; a frame only moves its numbers.
import { type Container, GlProgram, Mesh, MeshGeometry, Shader, type Texture, UniformGroup } from "pixi.js";
import { app } from "../../core/app";
import { worksLook as L, worksPaint, worksVertex } from "../../design/parts/reelsWorks";
import { approach, clamp01, lerp } from "../../fx/curves";
import { part } from "./parts";

const E = L.edge, T = L.turn, I = L.lit;
const CORNERS = [-1, -1, 1, -1, 1, 1, -1, 1] as const;
let made: GlProgram | null = null;
const program = (): GlProgram => (made ??= GlProgram.from({ vertex: worksVertex, fragment: worksPaint, name: "windWorks" }));

export class Works extends Mesh<MeshGeometry, Shader> {
  /** the numbers of its paint, for the mouth that goes on with it */
  readonly numbers: UniformGroup;
  readonly rings: Texture;
  private readonly gear: Float32Array;
  private readonly lit: Float32Array;
  private readonly eye: Float32Array;
  /** its edge and how fast that moves; what a tap has thrown on: the turn, the light */
  private edge: number = E.hid;
  private edgeV = 0;
  private more = 0;
  private flash = 0;
  private deep = 1;
  private open = false;
  /** how the paint is laid: 1: only its shape, to be cut out of the picture of the screen */
  private readonly side: UniformGroup;

  constructor() {
    const rings = part("rl_wa_rings");
    const works = new UniformGroup({ uGear: { value: new Float32Array(4), type: "vec4<f32>" }, uLit: { value: new Float32Array(4), type: "vec4<f32>" }, uEye: { value: new Float32Array(4), type: "vec4<f32>" } }); // not-look: four numbers each
    const side = new UniformGroup({ uCut: { value: 0, type: "f32" } });
    super({
      geometry: new MeshGeometry({ positions: new Float32Array(CORNERS), uvs: new Float32Array(CORNERS.length), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) }), // not-look: two triangles
      shader: new Shader({ glProgram: program(), resources: { works, side, uRings: rings.source } }),
      texture: rings, // its paint does not ask for it: who puts a scene's pictures on the graphics card and takes the others off (core/assets.ts) finds it by this
    });
    this.numbers = works;
    this.side = side;
    this.rings = rings;
    this.gear = works.uniforms.uGear as Float32Array;
    this.lit = works.uniforms.uLit as Float32Array;
    this.eye = works.uniforms.uEye as Float32Array;
    this.label = "windWorks";
    this.eventMode = "none";
    this.visible = false;
  }
  /** a new spin */
  fresh(): void {
    this.edge = E.hid;
    this.edgeV = this.more = this.flash = 0;
    this.open = false;
    this.deep = 1;
    this.gear.fill(0);
    this.lit.fill(0);
    this.eye.fill(0);
    this.visible = false;
  }
  /** a tap throws it on; `stage`: a change of gear */
  push(stage: boolean): void {
    this.open = true;
    this.edgeV += (stage ? E.stage : E.tap) * E.stiff;
    this.more += stage ? T.stage : T.tap;
    this.flash = Math.max(this.flash, stage ? I.stage : I.tap);
  }
  /** the watch has struck its place: it springs out from behind it */
  show(): void {
    this.open = true;
    this.edgeV += E.tap * E.stiff;
    this.flash = I.stage;
  }
  /** it is not drawn into the picture that is taken now but cut out of it, with its shadow */
  cut(on: boolean): void {
    this.side.uniforms.uCut = on ? 1 : 0;
    this.blendMode = on ? "erase" : "normal";
  }
  /** `k` px of the page to its unit, of `height`: its rings are as sharp as that */
  seen(k: number, height: number): void {
    this.eye[0] = k * app.renderer.resolution;
    this.eye[3] = height / k;
  }
  /** its rings run in, `v` strips a s (under 0: out), wound into a spiral; past its edge it goes on, so much lit */
  fall(dt: number, v: number, wind: number, past: number): void {
    const { gear, eye, lit } = this;
    gear[3] += v * dt;
    eye[1] = v * dt * L.turn.shutter;
    eye[2] = wind;
    lit[3] = past;
    this.deep = T.deep;
  }
  /** `on`: the watch is there; `level`: how far it is wound; `pace`: how fast the hands run; `flow`: how much of the time runs; `still`: the clock strikes; the watch stands on `at` and is so big at rest */
  step(dt: number, on: boolean, level: number, pace: number, flow: number, still: boolean, at: Container, size: number): void {
    const { gear, lit } = this, h = Math.min(dt, 0.025); // not-look: a long frame does not throw the spring
    const to = on && this.open ? lerp(E.from, E.to, clamp01(level) ** E.bend) * (still ? E.breath : 1) : E.hid;
    this.edgeV += ((to - this.edge) * E.stiff - this.edgeV * E.damp) * h;
    this.edge = Math.max(E.hid, this.edge + this.edgeV * h);
    this.more = approach(this.more, 0, T.lose, dt);
    this.flash = approach(this.flash, 0, I.out, dt);
    this.visible = this.edge > E.hid + 1 && at.visible; // not-look: all of it is behind the watch
    const v = lerp(-T.back, lerp(T.v[0], T.v[1], pace ** T.bend) + this.more, flow) * this.deep;
    gear[0] += v * dt;
    gear[1] = Math.min(T.smear, Math.abs(v) * dt * T.shutter);
    gear[2] = this.edge;
    lit[0] = approach(lit[0], lerp(I.a[0], I.a[1], level) * (still ? I.breath : 1), I.rate, dt);
    lit[1] = this.flash;
    lit[2] += dt * flow;
    // as a tunnel it is drawn by the mouth, which sees to the rest
    if (!this.visible || this.deep < 1) return;
    this.position.copyFrom(at.position);
    // the watch goes back into the stone: it goes with it
    this.scale.set(on ? size : Math.min(size, at.scale.x));
    // (as it was in the last frame: the eye comes nearer by a hair in one)
    this.seen(Math.max(this.worldTransform.a, size / 4), app.screen.height); // not-look: it has not been drawn yet
    const p = this.geometry.positions, R = this.edge * L.room;
    for (let i = 0; i < CORNERS.length; i++) p[i] = CORNERS[i] * R;
    this.geometry.getBuffer("aPosition").update();
  }
  override destroy(): void {
    const { geometry, shader } = this;
    super.destroy({ children: true });
    geometry.destroy(true);
    shader?.destroy();
  }
}

// The counter of filled pixels (core/fill.ts, `__probe.fill()`) counts what Pixi draws: a sprite by its texture's own size (packed smaller in a sheet or not) and only its trimmed part, a mesh of any geometry by its triangles.
// On the reels it threw, and gave 1.1 screens for 5.9 (25 Dec 2026).
import { Buffer, BufferUsage, Container, Geometry, Mesh, MeshGeometry, Rectangle, Shader, Sprite, Texture, TextureSource } from "pixi.js";
import { beforeEach, expect, it, vi } from "vitest";

const app = vi.hoisted(() => ({ screen: { width: 100, height: 100 }, stage: null as unknown, renderer: {} }));
vi.mock("../../src/core/app", () => ({ app }));

const { fill } = await import("../../src/core/fill");

let stage: Container;
beforeEach(() => void (app.stage = stage = new Container()));
const page = new TextureSource({ width: 64, height: 64 });
const sprite = (o: { frame: Rectangle; orig?: Rectangle; trim?: Rectangle }): Sprite => stage.addChild(new Sprite(new Texture({ source: page, ...o })));
const shader = {} as Shader;

it("a plain sprite fills its frame, times its scale", () => {
  sprite({ frame: new Rectangle(0, 0, 10, 20) }).scale.set(2);
  expect(fill().screens).toBeCloseTo(0.08);
});
it("one packed smaller than it is drawn fills the size it is drawn at", () => {
  sprite({ frame: new Rectangle(0, 0, 10, 10), orig: new Rectangle(0, 0, 40, 40) });
  expect(fill().screens).toBeCloseTo(0.16);
});
it("a trimmed one fills only what is left of it", () => {
  sprite({ frame: new Rectangle(0, 0, 5, 5), orig: new Rectangle(0, 0, 40, 40), trim: new Rectangle(10, 10, 10, 20) });
  expect(fill().screens).toBeCloseTo(0.02);
});
it("a mesh fills its triangles, of a mesh geometry or of a plain one", () => {
  const positions = new Float32Array([0, 0, 30, 0, 30, 10, 0, 10]), indices = new Uint32Array([0, 1, 2, 0, 2, 3]);
  stage.addChild(new Mesh({ geometry: new MeshGeometry({ positions, indices }), shader }));
  expect(fill().screens).toBeCloseTo(0.03);
  stage.addChild(new Mesh({ geometry: new Geometry({ attributes: { aPosition: { buffer: new Buffer({ data: positions, usage: BufferUsage.VERTEX }), format: "float32x2" } }, indexBuffer: indices }), shader }));
  expect(fill().screens).toBeCloseTo(0.06);
});

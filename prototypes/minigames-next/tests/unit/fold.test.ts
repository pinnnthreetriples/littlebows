// A hidden layer of «Барабаны» costs nothing while its field shakes (src/core/fold.ts): 650 hidden objects of the winners were walked in two frames of three of «Тапай, заводи» (25 Dec 2026).
import { Container, Sprite, Texture, TextureSource, updateRenderGroupTransforms } from "pixi.js";
import { describe, expect, it, vi } from "vitest";

const card = vi.hoisted(() => ({ all: [] as unknown[] }));
vi.mock("../../src/core/app", () => ({ app: { renderer: { texture: { get managedTextures() { return card.all; } } } } }));

const { Fold } = await import("../../src/core/fold");

/** a field that is a part of a group, on it a layer of `n` pictures */
function field(layer: Container, n = 3): { move: () => number; kids: Sprite[] } {
  const root = new Container({ isRenderGroup: true }), on = new Container(), kids = Array.from({ length: n }, (_, i) => new Sprite({ label: String(i) }));
  layer.addChild(...kids);
  on.addChild(layer);
  root.addChild(on);
  let walked = 0;
  for (const k of kids) {
    const was = k.updateLocalTransform.bind(k);
    k.updateLocalTransform = () => (walked++, was());
  }
  const move = (): number => {
    walked = 0;
    on.x += 1;
    updateRenderGroupTransforms(root.renderGroup, true);
    return walked;
  };
  move();
  return { move, kids };
}

describe("a layer that is folded while it is hidden", () => {
  it("is not walked when what it stands on moves; Pixi's own hidden container is", () => {
    const plain = new Container(), fold = new Fold();
    const a = field(plain), b = field(fold);
    plain.visible = fold.visible = false;
    expect(a.move()).toBe(3);
    expect(b.move()).toBe(0);
    fold.visible = true;
    expect(b.move()).toBe(3);
  });
  it("comes back whole, in its order, and where it stands by then", () => {
    const fold = new Fold({ label: "it" }), { move, kids } = field(fold);
    fold.visible = false;
    expect([fold.visible, fold.children.length, fold.all.length]).toEqual([false, 0, 3]);
    kids[1].x = 7;
    kids[2].visible = false;
    fold.x = 10;
    fold.visible = true;
    move();
    expect(fold.children.map((k) => k.label)).toEqual(["0", "1", "2"]);
    expect(fold.all).toBe(fold.children);
    expect(kids[1].worldTransform.tx).toBe(19); // the field has moved by 2, the layer by 10
    expect(kids.map((k) => k.visible)).toEqual([true, true, false]);
  });
  it("is destroyed with what is folded in it", () => {
    const fold = new Fold(), { kids } = field(fold);
    fold.visible = false;
    fold.destroy({ children: true });
    expect(kids.every((k) => k.destroyed)).toBe(true);
  });
  it("keeps the pictures of what is folded on the graphics card when the screen under it is parked", async () => {
    const { park } = await import("../../src/core/assets");
    const big = (): TextureSource => new TextureSource({ resource: {}, width: 2048, height: 2048 });
    const own = big(), under = big(), gone: TextureSource[] = [];
    card.all.push(own, under);
    for (const s of [own, under]) s.unload = () => void gone.push(s);
    const root = new Container(), fold = new Fold(), inner = new Fold();
    inner.addChild(new Sprite(new Texture({ source: own })));
    inner.visible = false;
    fold.addChild(inner);
    fold.visible = false;
    root.addChild(fold);
    park(root);
    expect(gone).toEqual([under]);
  });
});

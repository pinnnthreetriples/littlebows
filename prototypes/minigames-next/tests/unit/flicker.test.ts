// What comes and goes many times a second must not make Pixi put the whole group's list together anew each time (src/fx/flicker.ts): a losing spin did it in 78 frames of 300,
// a great win in 334 of 660 (2026-12-25).
import { Container, Texture } from "pixi.js";
import { beforeEach, describe, expect, it } from "vitest";
import { Flicker, Flickers } from "../../src/fx/flicker";

describe("a layer of flickers", () => {
  let root: Container, layer: Flickers, a: Flicker, b: Flicker;
  /** was the list to be made anew since the last question */
  const anew = (): boolean => {
    const g = root.renderGroup!, was = g.structureDidChange;
    g.structureDidChange = false;
    return was;
  };
  beforeEach(() => {
    root = new Container({ isRenderGroup: true });
    layer = new Flickers();
    [a, b] = [new Flicker(Texture.WHITE), new Flicker(Texture.WHITE)];
    a.visible = b.visible = false;
    layer.addChild(a, b);
    root.addChild(layer);
    anew();
  });
  it("is in the list from the first that is lit to the last that goes out", () => {
    expect(layer.renderable).toBe(false);
    a.visible = true;
    expect([layer.renderable, anew()]).toEqual([true, true]);
    b.visible = true;
    a.visible = false;
    a.visible = false;
    expect([layer.renderable, anew()], "one of them still burns: nothing is made anew").toEqual([true, false]);
    b.visible = false;
    expect([layer.renderable, anew()]).toEqual([false, true]);
  });
  it("counts one that is lit already as it is put in", () => {
    layer.addChild(new Flicker(Texture.WHITE));
    expect(layer.renderable).toBe(true);
  });
  it("leaves `visible` to its owner", () => {
    layer.visible = false;
    a.visible = true;
    expect(layer.visible).toBe(false);
  });
  it("draws one that is out as nothing, at the size it had", () => {
    const { width } = b;
    expect(b.visualBounds.maxX).toBe(0);
    b.visible = true;
    expect([b.visualBounds.maxX, b.width]).toEqual([1, width]);
  });
});

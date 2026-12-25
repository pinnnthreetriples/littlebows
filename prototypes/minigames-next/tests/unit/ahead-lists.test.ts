// A list of steps made ahead (core/ahead.ts) makes nothing while it is listed, only as its steps run: the list may be asked for in the
// very moment a window rises. «Сапёр» asks for the violet glass's as «КАК ИГРАТЬ» opens (both wait for the win's pictures), and its
// canvas was made under the window of a player quicker than the home's rest (2026-12-24).
import { Texture, TextureSource } from "pixi.js";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("../../src/core/app", () => ({ app: {} }));
vi.mock("../../src/core/loop", () => ({ onFrame: () => () => undefined }));
vi.mock("../../src/core/assets", () => ({ tex: () => new Texture({ source: new TextureSource({ resource: {}, width: 64, height: 48 }) }) }));
vi.mock("../../src/ui/pixi/sticker", () => ({ Sticker: class {} }));
vi.mock("../../src/ui/pixi/smooth", () => ({ smooth: () => Texture.EMPTY }));
vi.mock("../../src/ui/pixi/kit", () => ({}));
vi.mock("../../src/ui/pixi/hit", () => ({}));
vi.mock("../../src/ui/pixi/sheen", () => ({ Sheen: class {} }));
vi.mock("../../src/fx/textures", () => ({}));
vi.mock("../../src/ui/pixi/canvasSource", () => ({ canvasSource: () => new TextureSource({ resource: {}, width: 64, height: 48 }) }));

afterEach(() => vi.unstubAllGlobals());

it("the violet glass's canvas is made by its first step, not as the steps are listed", async () => {
  let canvases = 0;
  const pen = { drawImage: () => undefined, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: () => undefined };
  vi.stubGlobal("document", { createElement: () => (canvases++, { width: 0, height: 0, getContext: () => pen }) });
  const { violetGlass, violetGlassSteps } = await import("../../src/ui/pixi/lampButton");
  const steps = violetGlassSteps();
  expect(canvases, "canvases made by listing the steps").toBe(0);
  steps[0]();
  expect(canvases, "canvases made by the first step").toBe(1);
  for (const step of steps.slice(1)) step();
  violetGlass();
  expect(canvases, "the glass is baked once").toBe(1);
  expect(violetGlassSteps(), "nothing is left to make").toHaveLength(0);
});

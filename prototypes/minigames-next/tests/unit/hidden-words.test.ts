// Words are kept on the pixel grid every frame (ui/pixi/kit.ts, stepSnaps), but not those of a screen that is covered or a sheet that is closed: under the reels 46 of 47 were (25 Dec 2026).
import { Container } from "pixi.js";
import { beforeEach, expect, it, vi } from "vitest";
import { uiLook } from "../../src/design/parts/ui";

const loop = vi.hoisted(() => ({ steps: [] as ((dt: number) => void)[] }));
vi.mock("../../src/core/app", () => ({ app: { renderer: { resolution: 1 } }, textRes: () => 1 }));
vi.mock("../../src/core/loop", () => ({ onFrame: (f: (dt: number) => void) => (loop.steps.push(f), () => undefined), nextFrame: () => Promise.resolve() }));
vi.mock("../../src/core/telegram", () => ({ haptic: () => undefined }));
vi.mock("../../src/ui/pixi/smooth", () => ({ smooth: () => null }));
vi.mock("../../src/core/sound", () => ({ sfx: () => undefined }));
vi.mock("../../src/core/pointer", () => ({ onCancel: () => undefined, onDrag: () => undefined }));

const { keepSharp } = await import("../../src/ui/pixi/kit");

let screen: Container, sheet: Container, word: Container, face: Container, read = 0;
const frames = (n: number): void => { for (let i = 0; i < n; i++) for (const f of loop.steps) f(1000); };
beforeEach(() => {
  [screen, sheet, word, face] = [new Container(), new Container(), new Container(), new Container()];
  screen.addChild(sheet);
  sheet.addChild(word);
  word.addChild(face);
  read = 0;
  const at = { tx: 10.4, ty: 5, a: 1, b: 0, c: 0, d: 1 };
  Object.defineProperty(word, "worldTransform", { get: () => (read++, at) });
  const stop = keepSharp(word, face, () => ({ x: 0, y: 0 }));
  return stop;
});

it("a word that is seen and stands is set on the grid", () => {
  frames(uiLook.snap.still + 2);
  expect(face.x).toBeCloseTo(-0.4);
});
it.each([["it", () => word], ["what holds it", () => sheet], ["the whole screen", () => screen]])("no word is worked out while %s is hidden, and it is set as it shows again", (_, hidden) => {
  hidden().visible = false;
  frames(uiLook.snap.still + 2);
  expect(read).toBe(0);
  hidden().visible = true;
  frames(uiLook.snap.still + 2);
  expect(face.x).toBeCloseTo(-0.4);
});

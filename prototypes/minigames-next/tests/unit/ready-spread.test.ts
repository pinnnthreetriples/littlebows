// A scene made ready under a motion that goes on (the way into the room: the key flies to its lock meanwhile) sends its pictures to
// the graphics card one a frame. All at once they were 7 megapixels in the frame of the tap (measured 2026-12-24).
import { Container, Sprite, Texture, TextureSource } from "pixi.js";
import { beforeEach, expect, it, vi } from "vitest";

const card = vi.hoisted(() => ({ frame: 0, sent: [] as { frame: number; src: unknown }[] }));
vi.hoisted(() => void Object.assign(globalThis, { history: { state: null, pushState: () => undefined }, addEventListener: () => undefined }));
vi.mock("../../src/core/app", async () => {
  const { Container: C } = await import("pixi.js");
  const initSource = (src: { _gpuData: Record<number, unknown> }): void => {
    if (!src._gpuData[1]) card.sent.push({ frame: card.frame, src });
    src._gpuData[1] = {};
  };
  return { app: { renderer: { texture: { initSource, managedTextures: [] } } }, layers: { scene: new C() } };
});
vi.mock("../../src/core/loop", () => ({ nextFrame: () => Promise.resolve(void card.frame++), onFrame: () => () => undefined, setRenderPaused: () => undefined }));
vi.mock("../../src/core/quality", () => ({ current: () => "high" }));
vi.mock("../../src/core/telemetry", () => ({ setScene: () => undefined }));
vi.mock("../../src/core/telegram", () => ({ backButton: () => undefined, haptic: () => undefined }));
vi.mock("../../src/core/sound", () => ({ sfx: () => undefined, musicAt: () => undefined, endShow: () => undefined, soundFor: () => undefined }));
vi.mock("../../src/core/viewport", () => ({ layout: () => ({ width: 390, height: 844 }) }));

const picture = (): Sprite => new Sprite(new Texture({ source: new TextureSource({ resource: {}, width: 64, height: 64 }) }));
beforeEach(() => Object.assign(card, { frame: 0, sent: [] }));

it("a scene made ready sends one picture a frame, and waits for none that is on the card already", async () => {
  const { ready, register } = await import("../../src/core/nav");
  const { warm } = await import("../../src/core/assets");
  const root = new Container(), there = picture();
  root.addChild(picture(), there, picture(), picture());
  warm([there.texture.source]);
  card.sent = [];
  register({ id: "room", root, enter: () => undefined, leave: () => undefined });
  await ready("room");
  expect(card.sent.map((s) => s.frame)).toEqual([1, 2, 3]);
});

it("the crystal ball and the chest page of one spin share a single upload per frame", async () => {
  const { upload, warmSpread } = await import("../../src/core/assets");
  const root = new Container();
  root.addChild(picture(), picture());
  await Promise.all([warmSpread([picture().texture.source, picture().texture.source]), upload(root, true)]);
  expect(card.sent.map((s) => s.frame)).toEqual([1, 2, 3, 4]);
});

it("a change of scenes, which waits for them under its cover, still sends them together", async () => {
  const { upload } = await import("../../src/core/assets");
  const root = new Container();
  root.addChild(picture(), picture(), picture());
  await upload(root);
  expect(card.sent.map((s) => s.frame)).toEqual([0, 0, 0]);
});

it("the spin's and the hall's pictures go up one a frame, and stop once they are not wanted (a spin that failed)", async () => {
  const { warmSpread } = await import("../../src/core/assets");
  const all = [picture(), picture(), picture(), picture()].map((s) => s.texture.source);
  await warmSpread(all.slice(0, 2));
  expect(card.sent.map((s) => s.frame)).toEqual([1, 2]);
  await warmSpread(all, () => card.frame < 4);
  expect(card.sent.map((s) => s.src)).toEqual(all.slice(0, 3));
});

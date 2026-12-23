// What the graphics card holds on Lite, the 2 GB phones' level (budget: 32 MiB, design/tokens.ts). «Сапёр» went over it on
// 2026-12-24 for two reasons, one test each: the pictures of the screen under it stayed on the card, and the shared atlas, which
// never gives a page back, started one more page for pictures of words nobody ever sees.
import { Container, Sprite, Texture, TextureSource } from "pixi.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StickerOpts } from "../../src/ui/pixi/sticker";

const card = vi.hoisted(() => ({ level: "lite", all: [] as unknown[], drawn: [] as { text: string; hot?: boolean }[] }));
vi.mock("../../src/core/app", () => ({ app: { renderer: { texture: { get managedTextures() { return card.all; } } } } }));
vi.mock("../../src/core/loop", () => ({ nextFrame: () => Promise.resolve(), onFrame: () => () => undefined }));
vi.mock("../../src/core/quality", () => ({ current: () => card.level }));
vi.mock("../../src/ui/pixi/sticker", async () => {
  const { Container: C } = await import("pixi.js");
  return {
    Sticker: class extends C {
      parts = [];
      hots = [];
      constructor(o: StickerOpts) {
        super();
        card.drawn.push({ text: o.text, hot: o.hot });
      }
    },
  };
});
// the pictures round the words are not what is counted here
vi.mock("../../src/ui/pixi/smooth", async () => ({ smooth: () => (Texture.EMPTY) }));
vi.mock("../../src/ui/pixi/kit", async () => ({ keepSharp: () => () => undefined, pic: () => new Sprite(), pressable: () => undefined }));
vi.mock("../../src/ui/pixi/hit", () => ({ screenHit: () => undefined }));
vi.mock("../../src/ui/pixi/sheen", async () => {
  const { Container: C } = await import("pixi.js");
  return { Sheen: class extends C { box(): this { return this; } } };
});
vi.mock("../../src/fx/textures", () => ({ glow: () => Texture.EMPTY }));

/** a picture on the card, `side` px at one pixel a point, as the level loads and draws it */
function onCard(side: number): TextureSource {
  const px = side * (card.level === "lite" ? 1 : 2);
  const s = new TextureSource({ resource: {}, width: px, height: px });
  card.all.push(s);
  return s;
}

describe("a screen over another one", () => {
  beforeEach(() => (card.all = []));
  for (const level of ["high", "lite"])
    it(`takes the other's big pictures off the card on ${level}`, async () => {
      card.level = level;
      const { park } = await import("../../src/core/assets");
      const homeRays = onCard(256), glow = onCard(64), own = onCard(360), off: TextureSource[] = [];
      for (const s of [homeRays, glow, own]) s.on("unload", () => off.push(s));
      const scene = new Container();
      scene.addChild(new Sprite(new Texture({ source: own })));
      park(scene);
      expect(off).toEqual([homeRays]);
    });
});

describe("a word is drawn into the atlas with a glowing twin, twice as big, only where its letters flash", () => {
  beforeEach(async () => {
    card.drawn = [];
    const { Assets } = await import("pixi.js");
    vi.spyOn(Assets, "get").mockReturnValue(Texture.EMPTY as never);
  });
  it("not on a sheet's ribbon, but on the win window's", async () => {
    const { Ribbon } = await import("../../src/ui/pixi/ribbon");
    new Ribbon("ВЫВОД ЗВЁЗД", "epic");
    new Ribbon("ТВОЁ ВИДЕО", "common", 1, 1, true);
    expect(card.drawn.map((d) => [d.text, !!d.hot])).toEqual([["ВЫВОД ЗВЁЗД", false], ["ТВОЁ ВИДЕО", true]]);
  });
  it("not on the lamp button, plain or a choice", async () => {
    const { LampButton } = await import("../../src/ui/pixi/lampButton");
    new LampButton("ИГРАТЬ", 260);
    new LampButton("ПРОДАТЬ", 150, { choice: { glass: "violet", icon: "nt_key", iconSize: "key" } });
    expect(card.drawn.map((d) => [d.text, !!d.hot])).toEqual([["ИГРАТЬ", false], ["ПРОДАТЬ", false]]);
  });
});

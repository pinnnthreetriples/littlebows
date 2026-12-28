import { Sprite, Texture } from "pixi.js";
import { expect, it, vi } from "vitest";
import type { Cell } from "../../src/games/reels/reel";

const quality = vi.hoisted(() => ({ particles: 1 }));
vi.mock("../../src/core/quality", () => ({ settings: () => quality }));
vi.mock("../../src/core/assets", () => ({ tex: () => Texture.WHITE }));
vi.mock("../../src/games/reels/parts", () => ({ spr: () => new Sprite() }));
vi.mock("../../src/ui/pixi/peekFilm", () => ({ PeekFilm: class {} }));

const { PeekTease } = await import("../../src/games/reels/peekTease");
const { Walled } = await import("../../src/games/reels/walled");
const { Emitter, scaled } = await import("../../src/fx/particles");
const { spinLook } = await import("../../src/design/parts/reelsSpin");
const { reelsLook } = await import("../../src/design/parts/reels");
const look = spinLook.peekTease;
const cell = (): Cell => Object.assign(new Sprite(), { hide() {}, seen() {} }) as unknown as Cell;

it.each([1, 0.7, 0.35, 0.25])("prepares overlapping preview sparks at %s quality", (factor) => {
  quality.particles = factor;
  const sparks = new Walled(true, true), tease = new PeekTease(sparks);
  const batch = scaled(look.miss.sparks), prepared = sparks.children.slice();
  expect(tease.body.children).toHaveLength(3);
  expect(sparks.renderable).toBe(false);
  expect(sparks.count).toBe(0);
  for (let spin = 0; spin < 2; spin++) {
    tease.flip(0, cell(), 200);
    tease.flip(1, cell(), 500);
    tease.step(look.flipS, 0);
    expect(sparks.count).toBe(2 * batch);
    expect(tease.miss()).toBe(true);
    tease.step(look.miss.holdS + look.miss.lag + 0.01, 0);
    expect(sparks.count).toBe(4 * batch);
    expect(sparks.children).toHaveLength(prepared.length);
    sparks.step(0);
    for (const y of [200, 500]) expect(sparks.children.filter((s) => s.visible && s.y === y)).toHaveLength(2 * batch);
    sparks.step(1000);
    expect(sparks.count).toBe(0);
    expect(sparks.renderable).toBe(false);
    tease.clear();
  }
  for (let i = 0; i < 3; i++) tease.flip(i, cell(), 200);
  tease.step(look.flipS, 0, 1, 1);
  expect(sparks.count).toBe(3 * batch);
  expect(tease.body.children[2].x).toBeCloseTo(reelsLook.cols[2] - look.pushX[2]);
  expect(sparks.children.every((s, i) => s === prepared[i])).toBe(true);
});

it.each([true, false])("resets reused particles after clear and expiry (steady %s)", (steady) => {
  const e = new Emitter(true, steady);
  const base = { art: "rl_glow" as const, x: 4, y: 7, size: 32, rot: 0, vr: 0, g: 0 };
  for (const clear of [true, false]) {
    e.add({ ...base, delay: 0.2, vx: 200, vy: 90, grow: 3, alpha: 0.1, tint: 0xff0000, align: true, vf: 10, sway: 20, least: 400 });
    if (clear) e.clear();
    else { e.step(300); e.step(1000); }
    e.add(base);
    e.step(16);
    expect(e.children).toHaveLength(1);
    const s = e.children[0] as Sprite;
    expect(s).toMatchObject({ visible: true, x: 4, y: 7, alpha: 1, tint: 0xffffff, rotation: 0 });
    expect(s.width).toBeCloseTo(base.size);
    e.clear();
  }
});

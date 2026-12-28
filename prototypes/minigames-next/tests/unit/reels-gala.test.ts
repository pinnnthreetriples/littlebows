// How a won gift comes out in «Барабаны» (src/games/reels/gala/): every act comes to its end by itself, however long a frame is, and leaves nothing on the stage; a tap makes it shorter; the videos are counted one by one.
import { describe, expect, it, vi } from "vitest";
import type { Emitter } from "../../src/fx/particles";
import type { Cell } from "../../src/games/reels/reel";

vi.mock("../../src/core/telegram", () => ({ haptic: () => undefined }));
vi.mock("../../src/games/reels/sound", () => ({ accent: () => undefined }));
vi.mock("../../src/games/reels/parts", async () => {
  const { Sprite, Texture } = await import("pixi.js"), one = () => new Sprite({ texture: Texture.WHITE, anchor: 0.5 });
  return { bake: () => Texture.WHITE, part: () => Texture.WHITE, spr: one, blink: one, middle: one, whiteLight: () => Texture.WHITE };
});
const { Gala, grand } = await import("../../src/games/reels/gala/gala");
const { galaLook } = await import("../../src/design/parts/reelsGala");

const TOP = 330, LOW = 2100;
const air = { add: () => undefined } as unknown as Emitter;
/** the symbols of the line that are away */
const away = new Set<number>();
const cell = (x: number): Cell => ({ x, y: 700, hide: () => away.add(x), seen: () => away.delete(x) }) as unknown as Cell;
const line = [150, 450, 720, 1000].map(cell);

function hall(low = LOW) {
  const come: number[] = [], home: number[] = [];
  const gala = new Gala({ sparks: air, coins: air, quake: () => undefined, lamps: () => undefined, wound: () => 1, come: (n) => void come.push(n), home: (n) => void home.push(n), run: () => undefined });
  for (const s of gala.steps()) s();
  gala.place(TOP, low);
  return { gala, come, home };
}
/** plays until `way` has come, says how many s it took */
async function played(gala: InstanceType<typeof Gala>, way: Promise<unknown>, dt: number, tap = Infinity): Promise<number> {
  let there = false, t = 0;
  void way.then(() => (there = true));
  for (; !there && t < 30; t += dt) {
    if (t >= tap) gala.hurry();
    gala.step(dt);
    await Promise.resolve();
  }
  expect(there, "it comes to its end").toBe(true);
  return t;
}
function dies(gala: InstanceType<typeof Gala>): void {
  for (let t = 0; t < 2.5; t += 1 / 60) gala.step(1 / 60);
  expect(gala.on, "nothing of it is left").toBe(false);
  expect(gala.hall.dark.visible).toBe(false);
  expect(away.size, "every symbol is back").toBe(0);
}

describe("a won gift comes out", () => {
  it.each([1 / 120, 1 / 60, 1 / 20, 0.1])("the ball with one video bursts by itself, a frame of %f s", async (dt) => {
    const { gala } = hall(), s = await played(gala, gala.birth(line, false), dt);
    expect(s).toBeGreaterThan(1);
    expect(s).toBeLessThan(2.4);
    dies(gala);
  });
  it.each([[5, 1 / 60], [10, 1 / 60], [10, 0.1]])("%i videos come out one by one and go home one by one, a frame of %f s", async (n, dt) => {
    const { gala, come, home } = hall(), s = await played(gala, gala.pour(line, n, false), dt), all = Array.from({ length: n }, (_, i) => i + 1);
    expect(come).toEqual(all);
    expect(home).toEqual(all);
    expect(s).toBeLessThan(8);
    dies(gala);
  });
  it("a tap makes it shorter, and so does the quick mode", async () => {
    const whole = async (quick: boolean, tap?: number): Promise<number> => {
      const { gala } = hall();
      return played(gala, gala.pour(line, 5, quick), 1 / 60, tap);
    }, slow = await whole(false);
    expect(await whole(false, 0.3)).toBeLessThan(slow * 0.6);
    expect(await whole(true)).toBeLessThan(slow);
  });
  it("the watch, the coupon and the stars leave nothing when they are closed", () => {
    for (const act of [
      (g: InstanceType<typeof Gala>) => (g.tries(1), g.strike(1), g.sum()),
      (g: InstanceType<typeof Gala>) => (g.voucher(1000), g.sealed(800, false)),
      (g: InstanceType<typeof Gala>) => (g.stars(585, 1500, 1), g.paid(250, 1)),
    ]) {
      const { gala } = hall();
      act(gala);
      for (let t = 0; t < 1; t += 1 / 60) gala.step(1 / 60);
      expect(gala.on).toBe(true);
      expect(gala.hall.dark.visible).toBe(true);
      gala.close();
      dies(gala);
    }
  });
  it("a small sum's light goes by itself", () => {
    const { gala } = hall();
    gala.hall.wink("stars", 585, 1500, galaLook.wink.power);
    expect(gala.on).toBe(true);
    dies(gala);
  });
  it("the greater the sum the more of the hall it gets", () => {
    expect(grand(galaLook.stars.from)).toBe(0);
    expect(grand(100)).toBeGreaterThan(0);
    expect(grand(100)).toBeLessThan(1);
    expect(grand(1000)).toBe(1);
  });
});

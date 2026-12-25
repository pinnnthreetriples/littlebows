// Sounds come in time: a button is heard under the finger, a show's sound falls on its moment however long the frame before it was.
import gsap from "gsap";
import { Container } from "pixi.js";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";

const LEAD = 0.3, asked: [string, number][] = [];
vi.mock("../../src/audio/engine", () => ({
  startEngine: () => ({ at: () => {}, lead: () => LEAD, play: (name: string, hitIn: number) => void asked.push([name, hitIn]) }),
}));
vi.mock("../../src/core/telegram", () => ({ haptic: () => {} }));
vi.mock("../../src/core/pointer", () => ({ onCancel: () => {} }));
vi.mock("../../src/ui/pixi/smooth", () => ({ smooth: () => {} }));

const { cue, fetchSound } = await import("../../src/core/sound");
const { pressable } = await import("../../src/ui/pixi/kit");
const { scrolls } = await import("../../src/core/probe");

beforeAll(fetchSound);
beforeEach(() => void (asked.length = 0));

const finger = (c: Container, type: string, x = 0): void => void c.emit(type as "pointerdown", { pointerId: 1, global: { x, y: 0 } } as never);

it("a button sounds as the finger comes down, once", () => {
  const c = new Container(), fn = vi.fn();
  pressable(c, fn);
  finger(c, "pointerdown");
  expect(asked).toEqual([["tap", 0]]);
  finger(c, "pointertap");
  expect(asked).toHaveLength(1);
  expect(fn).toHaveBeenCalledOnce();
});
it("on a page that scrolls it sounds at the lift, and a scroll is silent", () => {
  const page = new Container(), c = new Container();
  scrolls(page);
  page.addChild(c);
  pressable(c, () => {});
  finger(c, "pointerdown");
  expect(asked).toEqual([]);
  finger(c, "pointertap", 90);
  expect(asked).toEqual([]);
  finger(c, "pointertap");
  expect(asked).toEqual([["tap", 0]]);
});
it.each([0, 0.02, 0.25])("a show's sound falls on its moment after a frame %f s too long", (late) => {
  const tl = gsap.timeline({ paused: true });
  cue(tl, "stamp", 1);
  tl.to({}, { duration: 2 }, 0);
  tl.time(0.5);
  tl.time(1 - LEAD + late);
  expect(asked).toHaveLength(1);
  expect(asked[0][1]).toBeCloseTo(LEAD - late, 5);
});

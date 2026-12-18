// screenHit (ui/pixi/hit.ts): a tap zone is at least `touch.min` on the SCREEN, never past the room a neighbour leaves it.
import { Container, Matrix } from "pixi.js";
import { describe, expect, it } from "vitest";
import { touch } from "../../src/design/tokens";
import { screenHit } from "../../src/ui/pixi/hit";

/** the zone along x as [from, to]: the outermost points of a row of probes that it contains */
function span(c: Container, from: number, to: number): [number, number] {
  const ins: number[] = [];
  for (let x = from; x <= to; x += 0.5) if (c.hitArea!.contains(x, 0)) ins.push(x);
  return [ins[0], ins[ins.length - 1]];
}
const part = (k: number): Container => {
  const c = new Container();
  Object.defineProperty(c, "worldTransform", { value: new Matrix(k, 0, 0, k, 0, 0) });
  return c;
};
const box = { x: -12, y: -12, w: 24, h: 24 };

describe("screenHit", () => {
  it("grows a small part to touch.min on the screen, evenly", () => {
    const c = part(1);
    screenHit(c, box);
    expect(span(c, -40, 40)).toEqual([-touch.min / 2, touch.min / 2]);
  });
  it("counts the scale of the part: a part drawn at 0.8 grows more in its own units", () => {
    const c = part(0.8);
    screenHit(c, box);
    const [a, b] = span(c, -60, 60);
    expect((b - a) * 0.8).toBeGreaterThanOrEqual(touch.min - 0.5 * 0.8);
  });
  it("keeps to the room of each side and gives what a side cannot take to the other", () => {
    const c = part(1);
    screenHit(c, box, { x: [touch.gap, touch.min] });
    const [a, b] = span(c, -40, 40);
    expect(a).toBe(-12 - touch.gap);
    expect(b - a).toBe(touch.min);
  });
  it("never shrinks a part that is already big, and obeys a plain room", () => {
    const c = part(1);
    screenHit(c, { x: -50, y: -12, w: 100, h: 24 }, { x: 0 });
    expect(span(c, -80, 80)).toEqual([-50, 50]);
  });
});

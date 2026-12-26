// A clock's digits are drawn ahead, and the page they are drawn on is sent to the graphics card with them: a digit may begin a new page
// that nothing on the screen is drawn from, and the first second that showed it sent all of it (CI 2026-12-25, «sapper-almost»).
import { Container } from "pixi.js";
import { expect, it, vi } from "vitest";

const { sent, pageOf } = vi.hoisted(() => ({ sent: [] as unknown[], pageOf: (text: string) => `the page of «${text}»` }));
vi.mock("../../src/core/assets", () => ({ warm: (sources: unknown[]) => void sent.push(...sources) }));
vi.mock("../../src/ui/pixi/kit", () => ({ sourcesOf: (c: { text: string }, into: Set<unknown>) => void into.add(pageOf(c.text)) }));
vi.mock("../../src/ui/pixi/sticker", () => ({
  measure: () => 10,
  strokeW: () => 1,
  Sticker: class extends Container {
    text: string;
    constructor(o: { text: string }) {
      super();
      this.text = o.text;
    }
    shrinkTo(): void {}
  },
}));
import { DigitClock } from "../../src/ui/pixi/clock";

it("each step sends the page of its own digit", () => {
  const steps = new DigitClock("numS").warmSteps();
  expect(sent).toEqual([]);
  for (const step of steps) step();
  expect(sent).toEqual([..."0123456789:"].map(pageOf));
});

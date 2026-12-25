// The picture of «Барабаны» does not change its sharpness in the middle of a spin or a show (core/quality.ts, `lock(true)`): it does once they rest, and a hot phone is still helped in a game that is always busy.
import { beforeEach, expect, it, vi } from "vitest";

const loop = vi.hoisted(() => ({ steps: [] as ((dt: number) => void)[] }));
vi.mock("../../src/core/loop", () => ({ fullPace: () => true, onFrame: (f: (dt: number) => void) => (loop.steps.push(f), () => undefined), nextFrame: () => Promise.resolve() }));

let q: typeof import("../../src/core/quality");
/** so many windows of 3 s, each frame `ms` long */
const windows = (n: number, ms: number): void => {
  for (let i = 0; i < Math.ceil((3000 * n) / ms); i++) for (const f of loop.steps) f(ms);
};
beforeEach(async () => {
  vi.resetModules();
  loop.steps.length = 0;
  vi.stubGlobal("location", { search: "" });
  vi.stubGlobal("document", { hidden: false });
  q = await import("../../src/core/quality");
  q.startAdaptive("high");
});

it("a slow phone steps down at once when nothing decisive runs", () => {
  windows(3, 40);
  expect(q.current()).toBe("low");
});
it("a spin holds the level, and what its frames asked for comes when it is over", () => {
  const over = q.lock(true);
  windows(3, 40);
  expect(q.current()).toBe("high");
  over();
  windows(0.1, 16);
  expect(q.current()).toBe("low");
});
it("a lock that does not heed its frames forgets them, as before", () => {
  const over = q.lock();
  windows(3, 40);
  over();
  windows(0.1, 16);
  expect(q.current()).toBe("high");
});
it("while another moment is not over the switch waits for it too", () => {
  const spin = q.lock(true), wheel = q.lock();
  windows(3, 40);
  spin();
  windows(0.1, 16);
  wheel();
  windows(0.1, 16);
  expect(q.current()).toBe("high");
});

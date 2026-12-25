import type { BrowserContext } from "@playwright/test";
import { expect, it, vi } from "vitest";

// The fast clock and the bot's fake server both ask for fewer pixels. Twice in one context the game did not start: the canvas's sides
// cannot be defined again (discount.spec.ts and ticker.spec.ts at night, PW_DRAW=0.5).
it("a context draws on fewer pixels once, however many ask for it", async () => {
  vi.stubEnv("PW_DRAW", "0.5");
  const { fast, less } = await import("../e2e/fast");
  const addInitScript = vi.fn(async (_script: unknown, _arg: unknown) => {});
  const context = () => ({ addInitScript, on: () => {} }) as unknown as BrowserContext;
  const one = context();
  await fast(one);
  await less(one);
  const halves = () => addInitScript.mock.calls.filter(([, k]) => k === 0.5).length;
  expect(halves()).toBe(1);
  await less(context());
  expect(halves()).toBe(2);
});

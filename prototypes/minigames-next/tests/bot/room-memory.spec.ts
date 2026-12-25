// A closed screen's big pictures do not stay on the graphics card: the home's leave it while the secret room is open, the room's own leave
// it at the home, and what the day's side shows is there again before the finger turns to it.
import { test, expect, type Page } from "@playwright/test";
import { home, installTelegram, mockServer, openGame, stateBody } from "./tg";

interface Pic { w: number; h: number; mib: number; label: string }
const probe = <T>(page: Page, f: string, ...a: unknown[]): Promise<T> => page.evaluate(([f, a]) => (window as unknown as { __probe: Record<string, (...a: unknown[]) => T> }).__probe[f as string]!(...(a as unknown[])), [f, a] as const);
const card = async (page: Page) => {
  const l = await probe<Pic[]>(page, "textures");
  return { mib: l.reduce((s, t) => s + t.mib, 0), has: (name: string) => l.some((t) => t.label?.includes(name)) };
};
/** the day's backdrop, drawn at the home only; the room's own sheet */
const DAY = "bg_curtain", ROOM = "night-0";
const enter = async (page: Page) => {
  // the slide is there a moment after the home
  await expect.poll(async () => (await probe<{ locked: boolean }>(page, "hook", "homeSlide")).locked, { timeout: 20_000 }).toBe(false);
  await probe(page, "hook", "homeSlideTo", 1);
  await expect.poll(async () => (await probe<{ p: number }>(page, "hook", "homeSlide")).p, { timeout: 15_000 }).toBe(1);
  await page.waitForTimeout(500);
  const { doorLock } = await probe<{ doorLock: { x: number; y: number } }>(page, "hook", "homeRects");
  await page.mouse.click(doorLock.x, doorLock.y);
  await expect.poll(async () => (await probe<{ made: boolean } | undefined>(page, "hook", "roomSpinShow"))?.made, { timeout: 40_000 }).toBe(true);
};

test("the home's pictures are off the card in the room, the room's at the home, and the day's are back before the swipe", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page, stateBody({ keys: 2 }));
  await openGame(page);
  await home(page);
  await enter(page);
  await expect.poll(async () => (await card(page)).has(DAY), { timeout: 20_000, message: "the home's backdrop is on the card in the room" }).toBe(false);
  expect((await card(page)).has(ROOM), "the room keeps its own").toBe(true);
  await probe(page, "back");
  await expect.poll(async () => (await card(page)).has(ROOM), { timeout: 20_000, message: "the room's sheet is on the card at the home" }).toBe(false);
  // (nothing but the resting home brings it: the slide still stands at the night)
  await expect.poll(async () => (await card(page)).has(DAY), { timeout: 20_000, message: "the day's backdrop is back" }).toBe(true);
  expect((await probe<{ p: number }>(page, "hook", "homeSlide")).p).toBe(1);
  // the second way in finds the room whole
  await enter(page);
  expect((await card(page)).has(ROOM)).toBe(true);
});

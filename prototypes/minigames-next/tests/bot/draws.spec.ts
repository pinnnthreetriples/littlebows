// The draw calls of a standing screen. A light at alpha 0 between two plain pictures costs as much as a lit one: it breaks the batch
// twice. The numbers are counts, the same on every machine; the quietest frame of a few seconds, because glints come and go.
import { test, expect, type Page } from "@playwright/test";
import { home, installTelegram, json, mockServer, openGame, playBody, stateBody, tapText, texts } from "./tg";

type W = { __probe: { busy(): boolean; hook(n: string, k: number): void }; __tele: { measure(): void; snapshot(): { drawCalls: number } } };
async function draws(page: Page): Promise<number> {
  await page.evaluate(() => (window as unknown as W).__tele.measure());
  await page.waitForTimeout(2500);
  const seen: number[] = [];
  for (let i = 0; i < 15; i++) {
    seen.push(await page.evaluate(() => (window as unknown as W).__tele.snapshot().drawCalls));
    await page.waitForTimeout(120);
  }
  const least = Math.min(...seen);
  expect(least, "something is drawn").toBeGreaterThan(0);
  return least;
}
const shown = (page: Page, text: string) => expect.poll(async () => (await texts(page)).some((t) => t.text === text), { timeout: 60_000, message: text }).toBe(true);

test("«Сапёр» waiting for a tap: the dark lights of its hats are not drawn", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page, stateBody({ sapper: true }));
  await openGame(page);
  await home(page);
  await tapText(page, /^САПЁР$/);
  await shown(page, "КАК ИГРАТЬ");
  await tapText(page, /^ИГРАТЬ$/);
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__probe.busy()), { timeout: 20_000 }).toBe(false);
  expect(await draws(page)).toBeLessThan(25);
});

test("the deck: the tags and the wash of cards nobody drags are not drawn", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  await page.route("**/api/plays/last", (r) => json(r, playBody()));
  await openGame(page);
  await home(page);
  await shown(page, "ПРОДАТЬ");
  expect(await draws(page)).toBeLessThan(30);
});

test("the night's door: its stones are drawn together, then their glows", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  await openGame(page);
  await home(page);
  await page.waitForTimeout(3000);
  await page.evaluate(() => (window as unknown as W).__probe.hook("homeSlideTo", 1));
  await page.waitForTimeout(1500);
  expect(await draws(page)).toBeLessThan(30);
});

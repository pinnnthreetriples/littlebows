// Pictures for the report (docs/shots/*.png) along the main paths, at 390×844. Also a smoke test of those paths:
// it fails on page errors. Taps go to fixed points of the 390×844 layout.
import { test, expect, type Page } from "./fast";
import { nightSpot, open } from "./helpers";

const shot = (page: Page, name: string) => page.screenshot({ path: `docs/shots/${name}.png` });
const tap = (page: Page, x: number, y: number) => page.mouse.click(x, y);

test.beforeEach(async ({ page }) => page.setViewportSize({ width: 390, height: 844 }));

test("home, game, turbo, win", async ({ page }) => {
  const errors = await open(page, "q=high&keys=2&to=2");
  await shot(page, "home");
  await tap(page, 195, 376);
  await page.waitForTimeout(2000);
  await shot(page, "game");
  await tap(page, 195, 393);
  await page.waitForTimeout(1700);
  for (let i = 0; i < 22; i++) {
    await tap(page, 195, 700);
    await page.waitForTimeout(60);
  }
  await page.waitForTimeout(300);
  await shot(page, "turbo");
  await page.waitForTimeout(18000);
  await shot(page, "win");
  expect(errors).toEqual([]);
});

test("chest and deck", async ({ page }) => {
  const errors = await open(page, "q=high&show=0");
  await page.waitForTimeout(3000);
  await shot(page, "win-video");
  await tap(page, 195, 720); // «ОТКРЫТЬ СУНДУК» (stage 648 + 72 at 844)
  await page.waitForTimeout(3200);
  await shot(page, "chest-open");
  await page.waitForTimeout(6000);
  await shot(page, "deck");
  expect(errors).toEqual([]);
});

test("door, room, profile, shop", async ({ page }) => {
  const errors = await open(page, "q=high&keys=2");
  { const s = await nightSpot(page); await tap(page, s.x, s.y); }
  await page.waitForTimeout(800);
  await shot(page, "door");
  await page.waitForTimeout(6000);
  await shot(page, "room");
  await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
  await page.waitForTimeout(5000);
  await tap(page, 36, 34);
  await page.waitForTimeout(1500);
  await shot(page, "profile");
  await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
  await page.waitForTimeout(1200);
  await tap(page, 367, 28);
  await page.waitForTimeout(1200);
  await shot(page, "shop");
  expect(errors).toEqual([]);
});

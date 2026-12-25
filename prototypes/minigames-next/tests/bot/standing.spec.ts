// A window that only waits for a tap is drawn at the pace of a resting screen, 30 frames a second, and at 60 again from the first touch.
import { test, expect, type Page } from "@playwright/test";
import { home, installTelegram, json, mockServer, openGame, playBody, spinOnce, tapText, texts, watch } from "./tg";

const pace = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { pace(): { fps: number; tweens: string[] } } }).__probe.pace());
const stands = (page: Page, what: string) => expect.poll(async () => (await pace(page)).fps, { timeout: 30_000, message: `${what} rests` }).toBe(30);
async function touched(page: Page, what: string): Promise<void> {
  await page.mouse.move(3, 300);
  await page.mouse.move(4, 302);
  await page.waitForTimeout(100);
  expect((await pace(page)).fps, `${what} under a finger`).toBe(60);
}

test("the deck rests at 30 frames a second, a touch brings 60 back", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  await page.route("**/api/plays/last", (r) => json(r, playBody()));
  await openGame(page);
  await home(page);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "ПРОДАТЬ"), { timeout: 60_000 }).toBe(true);
  await stands(page, "the deck");
  await touched(page, "the deck");
  await stands(page, "the deck again");
  // the choice moves at the full pace
  await tapText(page, /^ПРОДАТЬ$/);
  expect((await pace(page)).fps, "a card on its way").toBe(60);
});

test("the win window rests at 30 frames a second once its prize has shown itself, a touch brings 60 back", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  const seen = watch(page);
  await openGame(page);
  await home(page);
  await spinOnce(page, () => seen.count("/api/play") > 0);
  await expect.poll(async () => (await texts(page)).some((t) => /^Открыть/i.test(t.text) && !t.off), { timeout: 60_000 }).toBe(true);
  await stands(page, "the win window");
  await touched(page, "the win window");
  await stands(page, "the win window again");
});

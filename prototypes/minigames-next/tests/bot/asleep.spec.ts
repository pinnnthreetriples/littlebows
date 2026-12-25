// Telegram put the game away («deactivated») without hiding its page: no frame is drawn and nothing is asked of the server until the
// player is back. A tween begun meanwhile used to wake the clock: 372 frames and 6 requests in 13 s (2026-12-24).
import { test, expect, type Page } from "@playwright/test";
import { homeAtRest, installTelegram, mockServer, openGame, texts, watch } from "./tg";

/** the frames the game drew */
const drawn = (page: Page) => page.evaluate(() => (window as unknown as { __tele: { counts(): { renders: number } } }).__tele.counts().renders);
const tell = (page: Page, what: string) =>
  page.evaluate((what) => {
    for (const [name, event, fn] of (window as unknown as { __tgCalls: [string, string, () => void][] }).__tgCalls) if (name === "onEvent" && event === what) fn();
  }, what);

async function atRest(page: Page): Promise<void> {
  await installTelegram(page);
  await mockServer(page);
  await openGame(page);
  await homeAtRest(page);
  await page.evaluate(() => (window as unknown as { __tele: { measure(): void } }).__tele.measure());
  await expect.poll(() => drawn(page), { message: "the home is drawn" }).toBeGreaterThan(10);
}

test("the game put away: a movement begun meanwhile draws nothing, and plays once the player is back", async ({ page }) => {
  await atRest(page);
  await tell(page, "deactivated");
  await page.waitForTimeout(300);
  // the way to the profile is all tweens
  await page.evaluate(() => void (window as unknown as { __probe: { go(id: string): Promise<void> } }).__probe.go("profile"));
  await page.waitForTimeout(500);
  const frames = await drawn(page);
  await page.waitForTimeout(1500);
  expect(await drawn(page), "frames drawn while away").toBe(frames);
  await tell(page, "activated");
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "ПРОФИЛЬ"), { message: "the profile came" }).toBe(true);
});

test("the game put away asks the server nothing; «activated» asks at once", async ({ page }) => {
  // the home looks at the server every 45 s: here every second
  await page.addInitScript(() => {
    const every = window.setInterval.bind(window);
    window.setInterval = ((fn: TimerHandler, ms?: number, ...a: unknown[]) => every(fn, ms === 45_000 ? 1000 : ms, ...a)) as typeof window.setInterval;
  });
  const seen = watch(page);
  await atRest(page);
  await tell(page, "deactivated");
  await page.waitForTimeout(500);
  const asked = seen.api.length;
  // (onReturn asks at most once in 3 s)
  await page.waitForTimeout(4500);
  expect(seen.api.length, "requests while away").toBe(asked);
  await tell(page, "activated");
  await expect.poll(() => seen.api.length, { message: "the server is asked again" }).toBeGreaterThan(asked);
});

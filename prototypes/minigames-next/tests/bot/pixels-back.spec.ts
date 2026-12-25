// Decoded pictures nobody draws again are given back at once (core/assets.ts `letGo`, `drop`): the wheel's sheets once it is painted,
// «Сапёр»'s once he is left. Left to the browser they stayed for the whole visit: 27 and 13 MiB.
import { test, expect, type Page } from "@playwright/test";
import { errors, home, installTelegram, mockServer, openGame, stateBody, tapText, texts } from "./tg";

type W = { __closed: number[] };
const closed = (page: Page) => page.evaluate(() => (window as unknown as W).__closed);

test("the wheel's sheets go once it is painted, «Сапёр»'s once he is left, and he comes back whole", async ({ page }) => {
  await page.addInitScript(() => {
    const all = ((window as unknown as W).__closed = [] as number[]), close = ImageBitmap.prototype.close;
    ImageBitmap.prototype.close = function () {
      if (this.width > 256) all.push(this.width * this.height);
      close.call(this);
    };
  });
  const wrong = errors(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ sapper: true }));
  await openGame(page);
  await home(page);
  // (its pages: two, or one where its sheets are laid closer)
  const wheel = (await closed(page)).length;
  expect(wheel, "the wheel's pages").toBeGreaterThan(0);
  for (const visit of [1, 2]) {
    await tapText(page, /^Сапёр$/);
    await expect.poll(async () => (await texts(page)).some((t) => t.text === "КАК ИГРАТЬ"), { timeout: 20_000 }).toBe(true);
    await page.waitForTimeout(700);
    await tapText(page, /^Играть$/);
    await page.waitForTimeout(700);
    await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
    await home(page);
    await expect.poll(async () => (await closed(page)).length, { timeout: 10_000, message: `his sheet after visit ${visit}` }).toBe(wheel + visit);
  }
  expect(wrong).toEqual([]);
});

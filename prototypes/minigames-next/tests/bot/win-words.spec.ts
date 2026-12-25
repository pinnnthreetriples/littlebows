// The words of the win window that are too wide for the shared pages (on a sharp screen its title and numbers are) are drawn once: made
// ahead while the wheel turns, they used to be thrown away and drawn again in the window's first frames, when the prize appears.
import { test, expect, type Page } from "@playwright/test";
import { home, installTelegram, mockServer, openGame, spinOnce, texts, watch } from "./tg";

// a phone's screen: at one pixel a point these words fit a page
test.use({ deviceScaleFactor: 2 });

type W = { __wide: Map<HTMLCanvasElement, string> };
/** every wide canvas with letters on it: what is written there */
const wideWords = (page: Page) => page.addInitScript(() => {
  const all = ((window as unknown as W).__wide = new Map());
  const put = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (text: string, ...at: [number, number]) {
    if (this.canvas.width > 1024) all.set(this.canvas, `${all.get(this.canvas) ?? ""}${text}`);
    return put.call(this, text, ...at);
  };
});

test("the title and the numbers of a win are drawn once", async ({ page }) => {
  await wideWords(page);
  await installTelegram(page);
  await mockServer(page);
  const seen = watch(page);
  await openGame(page);
  await home(page);
  await page.waitForTimeout(2000);
  await page.evaluate(() => (window as unknown as W).__wide.clear());
  await spinOnce(page, () => seen.count("/api/play") > 0);
  await expect.poll(async () => (await texts(page)).some((t) => /^Открыть/i.test(t.text) && !t.off), { timeout: 60_000 }).toBe(true);
  const drawn = await page.evaluate(() => [...(window as unknown as W).__wide].map(([c, text]) => `${c.width}x${c.height} ${text}`));
  expect(drawn.length, "the window has wide words").toBeGreaterThan(0);
  expect(drawn.filter((d, i) => drawn.indexOf(d) !== i), "drawn a second time").toEqual([]);
});

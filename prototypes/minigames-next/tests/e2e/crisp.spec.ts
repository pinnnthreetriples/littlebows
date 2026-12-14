// Words are never smeared: every letter on the stage (stickers and labels) is drawn on whole screen pixels, wherever
// its parents put it. Half a pixel off spreads each letter over two pixels and the text looks soft (owner 2026-12-14,
// the discount plate). Checked at one pixel per point (q=lite), where it shows most, on the home and in the game.
import { test, expect } from "./fast";
import { open, probe } from "./helpers";

test("every word on the home and in the game sits on whole pixels", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "q=lite");
  expect(await probe<string[]>(page, "soft")).toEqual([]);
  await page.mouse.click(195, 376);
  await page.waitForTimeout(3000);
  expect(await probe<string[]>(page, "soft")).toEqual([]);
  expect(errors).toEqual([]);
});

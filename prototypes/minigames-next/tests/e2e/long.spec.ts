// A long session: 20 spins in a row, each with its win window opened and closed. Memory, the atlas and the number
// of objects on the stage must stay flat (a leak grows with every spin).
import { test, expect } from "@playwright/test";
import { open, probe } from "./helpers";

interface Mem { heapMiB: number; atlas: { pages: number; mib: number }; sprites: number }

test("20 spins", async ({ page }) => {
  test.setTimeout(900_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "q=low&tr=999&to=2");
  await page.mouse.click(195, 376);
  await page.waitForTimeout(2000);
  const spin = async () => {
    await page.mouse.click(195, 393);
    await page.waitForTimeout(17000);
    await page.mouse.click(356, 108); // the win window's close cross
    await page.waitForTimeout(2500);
  };
  await spin();
  const before = await probe<Mem>(page, "mem");
  for (let i = 0; i < 19; i++) await spin();
  const after = await probe<Mem>(page, "mem");
  console.log("long before", JSON.stringify(before), "after", JSON.stringify(after));
  expect(errors).toEqual([]);
  expect(after.sprites).toBeLessThanOrEqual(before.sprites + 30);
  expect(after.atlas.pages).toBeLessThanOrEqual(before.atlas.pages + 1);
  if (before.heapMiB > 0) expect(after.heapMiB).toBeLessThan(before.heapMiB * 1.25 + 3);
});

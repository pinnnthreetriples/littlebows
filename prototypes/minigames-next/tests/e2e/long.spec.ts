// A long session: 20 spins in a row, each with its win window opened and closed. Memory, the atlas and the number
// of objects on the stage must stay flat (a leak grows with every spin).
import { test, expect } from "./fast";
import { open, probe, rested } from "./helpers";

interface Mem { heapMiB: number; atlas: { pages: number; mib: number }; sprites: number }

test("20 spins", async ({ page }) => {
  test.setTimeout(900_000);
  await page.setViewportSize({ width: 390, height: 844 });
  // the coupon's window: the plain discount's and a video's have no cross, their way on is the chests (2026-12-21)
  const errors = await open(page, "q=low&tr=999&to=2&coupon");
  // the resting home makes its windows ahead: they are not the spins'
  await rested(page);
  const depth = () => probe<number>(page, "depth");
  await page.mouse.click(195, 376);
  await expect.poll(depth, { timeout: 30_000, message: "the game" }).toBe(2);
  await page.waitForTimeout(2000);
  // by what is on the screen, not by the clock: software drawing spins longer than any fixed wait, and a tap that comes too
  // soon starts no spin
  const spin = async () => {
    await page.mouse.click(195, 393);
    await expect.poll(depth, { timeout: 90_000, message: "the win window" }).toBe(3);
    await page.waitForTimeout(4000);
    await page.mouse.click(356, 108); // the win window's close cross
    await expect.poll(depth, { timeout: 30_000, message: "the win window is closed" }).toBe(2);
    await page.waitForTimeout(2500);
  };
  const gc = async () => {
    await page.evaluate(() => (globalThis as unknown as { gc?: () => void }).gc?.());
    await page.waitForTimeout(500);
  };
  await spin();
  await gc();
  const before = await probe<Mem>(page, "mem");
  for (let i = 0; i < 19; i++) await spin();
  await gc();
  const after = await probe<Mem>(page, "mem");
  console.log("long before", JSON.stringify(before), "after", JSON.stringify(after));
  expect(errors).toEqual([]);
  expect((await probe<{ asked: number }>(page, "hook", "spinShow")).asked, "spins made").toBe(20);
  expect(after.sprites).toBeLessThanOrEqual(before.sprites + 30);
  expect(after.atlas.pages).toBeLessThanOrEqual(before.atlas.pages + 1);
  if (before.heapMiB > 0) expect(after.heapMiB).toBeLessThan(before.heapMiB * 1.25 + 3);
});

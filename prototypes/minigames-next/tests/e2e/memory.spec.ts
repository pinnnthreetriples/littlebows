// Memory after 50 scene switches (SPEC §7.6): home ⇄ profile ⇄ room. Heap and atlas must come back to about where
// they started; a leak grows with every switch.
import { test, expect } from "./fast";
import { open, probe, rested } from "./helpers";

interface Mem { heapMiB: number; atlas: { pages: number; mib: number }; sprites: number }

test("50 scene switches", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "q=low&keys=99");
  const gc1 = () => page.evaluate(() => (globalThis as unknown as { gc?: () => void }).gc?.());
  // both readings the same way: collect, let the page settle, collect again (a reading right after one collection
  // swung by 2 MiB between runs and made the check flaky)
  const gc = async () => {
    await gc1();
    await page.waitForTimeout(1000);
    await gc1();
  };
  // the resting home makes its windows ahead: they are not the switches'
  await rested(page);
  // one round first so every scene is built once (that memory is expected)
  const round = async (to: string) => {
    await probe(page, "go", to);
    await page.waitForTimeout(700);
    await probe(page, "back");
    await page.waitForTimeout(700);
  };
  await round("profile");
  await round("room");
  await gc();
  const before = await probe<Mem>(page, "mem");
  for (let i = 0; i < 25; i++) {
    await round("profile");
    await round("room");
  }
  await gc();
  const after = await probe<Mem>(page, "mem");
  console.log("memory before", JSON.stringify(before), "after", JSON.stringify(after));
  expect(errors).toEqual([]);
  expect(after.sprites).toBeLessThanOrEqual(before.sprites + 20);
  expect(after.atlas.pages).toBeLessThanOrEqual(before.atlas.pages);
  if (before.heapMiB > 0) expect(after.heapMiB).toBeLessThan(before.heapMiB * 1.15 + 2);
});

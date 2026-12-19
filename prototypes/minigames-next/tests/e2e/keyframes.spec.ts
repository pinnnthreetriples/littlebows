// Keyframe comparison: the clock is frozen at fixed moments and the picture is compared with the saved one
// (tests/e2e/keyframes). Run with --update-snapshots once to save, then every later run catches visual changes.
import { test, expect } from "@playwright/test";
import { open, probe } from "./helpers";

for (const [name, query, at] of [["home", "q=high&disc=50", 20_000], ["home-ar", "q=high&lang=ar&disc=50", 20_000], ["home-door", "q=high&keys=2&disc=50&slide=night", 33_000]] as const)
  test(`keyframe ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, query);
    await probe(page, "freeze", at);
    await page.waitForTimeout(400);
    await expect(page).toHaveScreenshot(`${name}.png`);
    await probe(page, "freeze", null);
  });

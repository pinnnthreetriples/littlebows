// Texture memory per quality level on the home (SPEC §4: iPhone ≈ 80 MiB, weak Android ≈ 32 MiB) and the first
// seconds after opening (long frames). Logs the numbers for the report; fails over the budgets.
import { test, expect } from "./fast";
import { open } from "./helpers";

// "about 80" on the iPhone: the measure includes the win pictures loaded ahead (≈6 MiB)
// Low draws High's sharp art since 2026-12-20 (design/tokens.ts quality.low: a 4 GB phone, its soft pictures at 1x): its
// budget is High's. Lite, the 2 GB phones' level, keeps the strict one.
const LIMIT: Record<string, number> = { ultra: 86, high: 86, low: 86, lite: 32 };
for (const q of ["ultra", "high", "low", "lite"]) {
  test(`textures ${q}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const errors = await open(page, `q=${q}&keys=2`);
    await page.waitForTimeout(2000);
    const tele = await page.evaluate(() => (window as unknown as { __tele: { snapshot(): { textureMiB: number } } }).__tele.snapshot());
    const list = await page.evaluate(() => (window as unknown as { __probe: { textures(): { w: number; h: number; mib: number; label: string }[] } }).__probe.textures());
    console.log(`tex ${q} ${tele.textureMiB} MiB`, JSON.stringify(list.slice(0, 14)));
    expect(errors).toEqual([]);
    expect(tele.textureMiB).toBeLessThanOrEqual(LIMIT[q]);
  });
}

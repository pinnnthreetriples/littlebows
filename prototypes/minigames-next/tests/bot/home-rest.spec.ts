// The resting home draws no night: a finger on the hero warms the night slide (scenes/homeSlide.ts `warm`), and it must cool again
// however the touch ends. A scroll begun on the wheel left it on, 62 draw calls a frame for 23 (2026-12-24).
import { test, expect, type Page } from "@playwright/test";
import { homeAtRest, installTelegram, mockServer, openGame } from "./tg";

interface Node { label?: string; visible: boolean; children?: Node[] }
/** the night's sky is on the stage and drawn */
const nightDrawn = (page: Page) =>
  page.evaluate(() => {
    const find = (n: Node): Node | null => (n.label === "nightSky" ? n : ((n.children ?? []).map(find).find(Boolean) ?? null));
    const sky = find((window as unknown as { __probe: { stage(): Node } }).__probe.stage());
    if (!sky) throw new Error("no night sky on the stage");
    return sky.visible;
  });

for (const [name, dx, dy] of [["up", 4, -120], ["down", -3, 90]] as const) {
  test(`a scroll ${name} begun on the wheel: the night is not drawn once the home rests again`, async ({ page }) => {
    await installTelegram(page);
    await mockServer(page);
    await openGame(page);
    await homeAtRest(page);
    expect(await nightDrawn(page), "before the touch").toBe(false);
    const x = 195, y = 380;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await expect.poll(() => nightDrawn(page), { message: "the touch warms the night" }).toBe(true);
    for (let i = 1; i <= 12; i++) await page.mouse.move(x + (dx * i) / 12, y + (dy * i) / 12);
    await page.mouse.up();
    await expect.poll(() => nightDrawn(page), { timeout: 5000, message: "the night cools after the scroll" }).toBe(false);
  });
}

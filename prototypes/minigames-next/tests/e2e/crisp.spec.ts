// Words are never smeared: every word that stands still (stickers and labels) has its letters on whole device pixels,
// wherever its parents put it (ui/pixi/kit.ts keepSharp sets it on the grid once its carrier has stood for a few frames).
// Half a pixel off spreads each letter over two pixels and the text looks soft (owner 2026-12-14, the discount plate). A
// word that moves glides on fractions of a pixel on purpose (tests/e2e/jitter.spec.ts) and is not looked at here.
// Checked at one pixel per point (q=lite), where it shows most, on the home and in the game.
import { test, expect } from "./fast";
import { open, probe } from "./helpers";

test("every word on the home and in the game sits on whole pixels", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "q=lite&disc=50");
  expect(await probe<string[]>(page, "soft")).toEqual([]);
  await page.mouse.click(195, 376);
  await page.waitForTimeout(3000);
  expect(await probe<string[]>(page, "soft")).toEqual([]);
  expect(errors).toEqual([]);
});

test("the check can fail: letters moved off the grid are named", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "q=lite&disc=50");
  await page.waitForTimeout(500);
  // every standing sticker's letters 0.3 px to the side, as a layout that forgot the grid would put them
  await page.evaluate(async () => {
    const walk = (c: { visible: boolean; parts?: { x: number }[]; children: unknown[] }): void => {
      if (!c.visible) return;
      if (Array.isArray(c.parts)) for (const p of c.parts) p.x += 0.3;
      else for (const k of c.children) walk(k as typeof c);
    };
    walk((window as unknown as { __probe: { stage(): never } }).__probe.stage());
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
  });
  expect((await probe<string[]>(page, "soft")).length).toBeGreaterThan(0);
});

test.describe("2x phone screen (720x1600): neither Low nor Lite drops the canvas to 1x", () => {
  test.use({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2 });
  for (const q of ["low", "lite"])
    test(`${q} renders at native 2x (720x1600) with crisp letters`, async ({ page }) => {
      const errors = await open(page, `q=${q}&disc=50`);
      const stage = await page.evaluate(() => {
        const c = document.getElementById("stage") as HTMLCanvasElement | null;
        return { w: c?.width ?? 0, h: c?.height ?? 0, res: (window as unknown as { __probe: { res(): number } }).__probe.res() };
      });
      expect(stage).toEqual({ w: 720, h: 1600, res: 2 });
      expect(await probe<string[]>(page, "soft")).toEqual([]);
      expect(errors).toEqual([]);
    });
});

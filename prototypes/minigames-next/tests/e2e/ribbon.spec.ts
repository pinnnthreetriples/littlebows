// A ribbon's title stays on its ribbon however often its screen opens (owner 2026-12-14: «ПРОФИЛЬ» slid along the band
// and flew off it after a few visits, because every visit laid out the same words again from their arc places).
import { test, expect } from "./fast";
import { open, probe } from "./helpers";

interface TextReport { text: string; x: number; y: number; w: number; off: boolean }
const title = async (page: Parameters<typeof probe>[0]): Promise<TextReport | undefined> =>
  (await probe<TextReport[]>(page, "texts")).find((t) => t.text === "ПРОФИЛЬ");

test("the profile ribbon keeps its title on every visit", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "q=lite");
  const visit = async (): Promise<TextReport | undefined> => {
    await page.mouse.click(40, 40);
    await page.waitForTimeout(2500);
    const t = await title(page);
    await page.mouse.click(37, 65);
    await page.waitForTimeout(1500);
    return t;
  };
  const first = await visit();
  expect(first).toBeDefined();
  expect(first?.off).toBe(false);
  for (let i = 0; i < 3; i++) {
    const again = await visit();
    expect(Math.abs((again?.x ?? 0) - (first?.x ?? 0))).toBeLessThanOrEqual(2);
    expect(Math.abs((again?.y ?? 0) - (first?.y ?? 0))).toBeLessThanOrEqual(6);
  }
  expect(errors).toEqual([]);
});

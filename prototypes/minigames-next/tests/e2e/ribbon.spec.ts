// A ribbon's title stays on its ribbon however often its screen opens (owner 2026-12-14: «ПРОФИЛЬ» slid along the band
// and flew off it after a few visits, because every visit laid out the same words again from their arc places).
import { test, expect } from "./fast";
import { nightSpot, open, probe, SIZES, texts } from "./helpers";
import { grid } from "../../src/design/tokens";

interface TextReport { text: string; x: number; y: number; w: number; off: boolean }
const title = async (page: Parameters<typeof probe>[0]): Promise<TextReport | undefined> =>
  (await probe<TextReport[]>(page, "texts")).find((t) => t.text === "ПРОФИЛЬ");

test("the profile ribbon keeps its title on every visit", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "q=lite");
  // the page is there, or gone, and no change of screen plays: a tap made during one is not taken
  const there = (yes: boolean) => expect.poll(async () => !!(await title(page)) === yes && !(await probe<boolean>(page, "busy")), { timeout: 30_000, message: yes ? "the profile is open" : "the home is back" }).toBe(true);
  const visit = async (): Promise<TextReport | undefined> => {
    await page.mouse.click(40, 40);
    await there(true);
    await page.waitForTimeout(2500);
    const t = await title(page);
    await page.mouse.click(37, 65);
    await there(false);
    await page.waitForTimeout(1500);
    return t;
  };
  const first = await visit();
  expect(first).toBeDefined();
  expect(first?.off).toBe(false);
  for (let i = 0; i < 3; i++) {
    const again = await visit();
    expect(again, "the title on its ribbon").toBeDefined();
    expect(Math.abs((again?.x ?? 0) - (first?.x ?? 0))).toBeLessThanOrEqual(2);
    expect(Math.abs((again?.y ?? 0) - (first?.y ?? 0))).toBeLessThanOrEqual(6);
  }
  expect(errors).toEqual([]);
});

// The home and the secret room carry no title ribbon over their wheel (owner 2026-12-15: «ленту "колесо удачи" убрать и в
// секретной комнате тоже»): the room it took is the wheel's. On every window size the pointer clears the ticker (or the
// top row where there is no ticker) by a grid step (in a window wider than tall the wheel stands between the avatar and the wallet and clears both) and the rim stays inside the grid's side margins; on the 390 × 844 phone
// the rim is not smaller than it was made (358 px).
interface Box { x: number; y: number; w: number; h: number }
const MIN_RIM = 356;
for (const [w, h] of SIZES)
  test(`home wheel: no title ribbon, room kept ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errors = await open(page, "q=low&keys=2");
    const r = await probe<{ wheel: Box; pointer: Box; ticker: Box | null; top: Box }>(page, "hook", "homeRects");
    expect((await texts(page)).filter((t) => /Колесо удачи/i.test(t.text)), "a title ribbon over the home wheel").toEqual([]);
    const above = r.ticker ?? r.top;
    if (w <= h) expect(r.pointer.y - (above.y + above.h), "the pointer's room under the ticker / the top row").toBeGreaterThanOrEqual(grid.step);
    else {
      expect(r.pointer.y, "the pointer is on the screen").toBeGreaterThanOrEqual(0);
      const row = (await probe<{ label: string; drawn: Box }[]>(page, "taps")).filter((t) => /^(avatar|starsChip|triesChip)( |$)/.test(t.label));
      expect(row.length, "the avatar and the two counters").toBe(3);
      for (const { label, drawn: d } of row)
        expect(Math.max(d.x - (r.wheel.x + r.wheel.w), r.wheel.x - (d.x + d.w)), `the wheel's room beside ${label}`).toBeGreaterThanOrEqual(grid.step);
    }
    const margin = w < grid.narrowBelow ? grid.marginNarrow : grid.margin;
    // a wide window's column ends at its own width (landscape: the hero's half of it)
    if (w <= h) {
      expect(r.wheel.x, "the rim's left").toBeGreaterThanOrEqual(Math.min(margin, (w - 398) / 2 + margin) - 1);
      expect(r.wheel.x + r.wheel.w, "the rim's right").toBeLessThanOrEqual(w - Math.min(margin, (w - 398) / 2 + margin) + 1);
    }
    if (w === 390 && h === 844) expect(r.wheel.w, "the wheel is made smaller").toBeGreaterThanOrEqual(MIN_RIM);
    expect(errors, "page errors").toEqual([]);
  });

for (const [w, h] of [[390, 844], [402, 874]] as const)
  test(`the secret room has no title ribbon ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errors = await open(page, "q=low&keys=3&secret");
    const d = await nightSpot(page);
    await page.mouse.click(d.x, d.y);
    await expect.poll(() => probe<number>(page, "depth"), { timeout: 20_000 }).toBe(2);
    await expect.poll(async () => !!(await probe(page, "hook", "roomHub")), { timeout: 20_000 }).toBe(true);
    await page.waitForTimeout(3000);
    expect((await texts(page)).filter((t) => /Секретная комната/i.test(t.text) && !t.off), "a title ribbon over the room's wheel").toEqual([]);
    expect(errors, "page errors").toEqual([]);
  });

// A finger that drags over the home. Across: to the secret room's door and back, on an upright phone from the hero, beside a panel from
// anywhere in the window. Up: the page scrolls. Whatever button it goes over, a drag presses nothing; under an open window it moves nothing.
import { test, expect } from "./fast";
import { marks, nightSpot, open, probe, settle, show } from "./helpers";
import type { Page } from "@playwright/test";

const HOME = "q=low&lang=ru&bal=15&disc=50&gift=640&keys=1&secret";
const slide = async (page: Page) => (await probe<{ slide: number }>(page, "hook", "homeSlide")).slide;
const depth = (page: Page) => probe<number>(page, "depth");
const mark = async (page: Page, label: string) => (await marks(page, [label]))[label]!;

async function home(page: Page, width: number, height: number): Promise<string[]> {
  await page.setViewportSize({ width, height });
  const errors = await open(page, HOME);
  // the night slide is built: there and back once
  await nightSpot(page);
  await probe(page, "hook", "homeSlideTo", 0);
  await expect.poll(() => probe(page, "hook", "homeSlide")).toMatchObject({ p: 0, slide: 0 });
  await settle(page);
  return errors;
}
async function drag(page: Page, x: number, y: number, dx: number, dy: number): Promise<void> {
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(x + (dx * i) / 12, y + (dy * i) / 12);
  await page.mouse.up();
  await settle(page);
}
/** nothing was pressed on the way: the home itself, no game, no window */
async function untouched(page: Page): Promise<void> {
  expect(await depth(page), "no window opens").toBe(1);
  expect(await show(page), "the game neither").toMatchObject({ q: 0, asked: 0 });
}

for (const [w, h] of [[844, 390], [1180, 820]] as const)
  test(`beside the panel a swipe from the window's lower right goes to the door and back ${w}x${h}`, async ({ page }) => {
    const errors = await home(page, w, h);
    // over the ticket, the main button
    const { x, y } = await mark(page, "ticketBadge");
    await drag(page, x + 60, y, -w * 0.33, 6);
    expect(await slide(page), "at the door").toBe(1);
    await untouched(page);
    await drag(page, x - w * 0.2, y, w * 0.33, 6);
    expect(await slide(page), "back at the wheel").toBe(0);
    await untouched(page);
    expect(errors).toEqual([]);
  });

test("beside the panel a finger that goes up from it still scrolls the page", async ({ page }) => {
  const errors = await home(page, 844, 390);
  const from = (await mark(page, "wheel")).y, card = await mark(page, "mines_sq");
  await drag(page, card.x + 40, card.y + 50, 20, -90);
  expect(from - (await mark(page, "wheel")).y, "the page went with it").toBeGreaterThan(80);
  expect(await slide(page)).toBe(0);
  await untouched(page);
  expect(errors).toEqual([]);
});

for (const [w, h] of [[390, 844], [844, 390]] as const)
  test(`a finger drawn along the discount's plate does not press it, a tap does ${w}x${h}`, async ({ page }) => {
    const errors = await home(page, w, h);
    const { x, y } = await mark(page, "offer");
    // (upright the plate is no place for a swipe; beside the wheel this one is too short for the door and comes back)
    await drag(page, x + 150, y + 30, -100, 0);
    await untouched(page);
    expect(await slide(page)).toBe(0);
    // there and back to where it came down: a drag all the same
    await page.mouse.move(x + 60, y + 30);
    await page.mouse.down();
    await page.mouse.move(x + 90, y + 30, { steps: 4 });
    await page.mouse.move(x + 60, y + 30, { steps: 4 });
    await page.mouse.up();
    await settle(page);
    await untouched(page);
    await page.mouse.click(x + 60, y + 30);
    await expect.poll(() => depth(page), { message: "the discount's window" }).toBe(2);
    expect(errors).toEqual([]);
  });

for (const [w, h] of [[390, 844], [844, 390]] as const)
  test(`under an open window a finger moves nothing of the home ${w}x${h}`, async ({ page }) => {
    const errors = await home(page, w, h);
    const { x, y } = await mark(page, "offer"), from = await mark(page, "wheel");
    for (const [x0, y0, dx, dy] of [[w * 0.6, h * 0.3, 5 - w * 0.6, 0], [w * 0.05, h * 0.3, 0, -h * 0.2]]) {
      await page.mouse.click(x + 60, y + 30);
      await expect.poll(() => depth(page), { message: "the discount's window" }).toBe(2);
      await settle(page);
      await drag(page, x0, y0, dx, dy);
      expect(await slide(page), "no way to the door").toBe(0);
      const now = await mark(page, "wheel");
      expect(Math.hypot(now.x - from.x, now.y - from.y), "the page stands").toBeLessThan(2);
      // (a finger let go off the window closes it)
      if ((await depth(page)) > 1) await probe(page, "back");
      await settle(page);
      await untouched(page);
    }
    expect(errors).toEqual([]);
  });

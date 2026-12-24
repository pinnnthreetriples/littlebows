// The way from the home into the wheel's game, and what a finger does on it: a page scrolled down comes back to its top with the camera
// (everything of the game stands as after a page not scrolled), a tap on the ticket while the camera still comes in is kept for the spin,
// and the home's parts, on their way out, take none.
import { test as base, type Page } from "@playwright/test";
import { expect, fast } from "./fast";
import { camera, gsapClock, marks, moved, onTheWay, open, probe, settle, show, slow } from "./helpers";
import { MESSAGES } from "./langs";

const HOME = "q=low&lang=ru&bal=15&disc=50&gift=640", PARTS = ["wheel", "ticketBadge", "starsChip", "triesChip"];
const depth = (page: Page) => probe<number>(page, "depth");
const mark = async (page: Page, label: string) => (await marks(page, [label]))[label]!;
const tap = async (page: Page, label: string, dx = 0, dy = 0) => ((p) => page.mouse.click(p.x + dx, p.y + dy))(await mark(page, label));

const test = base.extend({
  context: async ({ context }, use) => {
    await fast(context);
    await gsapClock(context);
    await use(context);
  },
});

/** the page as far down as it goes; how far that is */
async function down(page: Page): Promise<number> {
  const { width, height } = page.viewportSize()!, from = (await mark(page, "wheel")).y;
  await page.mouse.move(width / 3, height / 2);
  await page.mouse.wheel(0, 9000);
  await settle(page);
  return from - (await mark(page, "wheel")).y;
}
const WAYS: [string, (page: Page) => Promise<void>][] = [
  ["a tap on the main button", async (page) => tap(page, page.viewportSize()!.width > page.viewportSize()!.height ? "ticketBadge" : "wheel")],
  ["«СУПЕР-ПРИЗ»", async (page) => {
    await tap(page, "superPrize", 60, 60);
    await expect.poll(() => depth(page), { timeout: 20_000, message: "the gift's window" }).toBe(2);
    await settle(page);
    const word = MESSAGES.ru["wheel.spin"];
    const at = (await probe<{ text: string; x: number; y: number; w: number; h: number; off: boolean }[]>(page, "texts")).filter((t) => t.text === word && !t.off).pop()!;
    await page.mouse.click(at.x + at.w / 2, at.y + at.h / 2);
  }],
];
for (const [w, h] of [[390, 844], [844, 390], [640, 360]] as const)
  for (const [how, go] of WAYS)
    test(`scrolled down, into the game by ${how}: all of it in its place ${w}x${h}`, async ({ page, context }) => {
      const fresh = await context.newPage();
      await fresh.setViewportSize({ width: w, height: h });
      await open(fresh, HOME);
      const home = await marks(fresh, [...PARTS, "offer", "body"]);
      await tap(fresh, "wheel");
      await camera(fresh, 1);
      const game = await marks(fresh, PARTS);
      await fresh.close();

      await page.setViewportSize({ width: w, height: h });
      const errors = await open(page, HOME);
      expect(await down(page), "the page went down").toBeGreaterThan(40);
      await go(page);
      await camera(page, 1);
      await expect.poll(async () => moved(await marks(page, PARTS), game), { timeout: 5_000, message: "the game" }).toEqual([]);
      // and the home it leaves for is at its top
      await probe(page, "back");
      await camera(page, 0);
      await expect.poll(async () => moved(await marks(page, Object.keys(home)), home), { timeout: 5_000, message: "the home" }).toEqual([]);
      expect(errors).toEqual([]);
    });

/** the camera half way into the game: nothing moves on till `slow(page, 1)` */
async function halfWay(page: Page): Promise<string[]> {
  await page.setViewportSize({ width: 844, height: 390 });
  const errors = await open(page, HOME);
  await slow(page, 0.03);
  await tap(page, "ticketBadge");
  await onTheWay(page, "into the game");
  return errors;
}

test("a tap on the ticket while the camera comes in spins the wheel once it is there", async ({ page }) => {
  const errors = await halfWay(page);
  await tap(page, "ticketBadge");
  await page.waitForTimeout(500);
  await onTheWay(page, "the tap came on the way");
  expect((await show(page)).asked, "not yet").toBe(0);
  await slow(page, 1);
  await expect.poll(async () => (await show(page)).asked, { timeout: 20_000 }).toBe(1);
  expect(errors).toEqual([]);
});

test("the home's parts take no tap on their way out, and take them again once it is back", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  const errors = await open(page, HOME);
  await slow(page, 0.005);
  await tap(page, "ticketBadge");
  await expect.poll(() => depth(page), { message: "on the way into the game" }).toBe(2);
  // they have only just begun to leave: the discount's plate, the stars
  for (const [part, dx, dy] of [["offer", 60, 30], ["starsChip", 40, 20]] as const) {
    await tap(page, part, dx, dy);
    await page.waitForTimeout(1500);
    expect(await depth(page), `${part}: no window opens`).toBe(2);
  }
  expect((await show(page)).q, "the taps came on the way").toBeLessThan(1);
  await slow(page, 1);
  await camera(page, 1);
  expect(await depth(page), "the game, and no window over it").toBe(2);
  await probe(page, "back");
  await camera(page, 0);
  await tap(page, "offer", 60, 30);
  await expect.poll(() => depth(page), { message: "the discount's window" }).toBe(2);
  expect(errors).toEqual([]);
});

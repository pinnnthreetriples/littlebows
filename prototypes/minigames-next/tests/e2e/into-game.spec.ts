// The way from the home into the wheel's game, and what a finger does on it: a page scrolled down comes back to its top with the camera
// (everything of the game stands as after a page not scrolled), a tap on the ticket while the camera still comes in is kept for the spin,
// and the home's parts, on their way out, take none.
import { test as base, type Page } from "@playwright/test";
import { arrangeOf } from "../../src/core/layout";
import { expect, fast } from "./fast";
import { camera, cardUp, gsapClock, marks, moved, onTheWay, open, probe, settle, show, slow, texts, ticketIn } from "./helpers";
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
  ["a tap on the main button", async (page) => tap(page, (({ width, height }) => arrangeOf(width, height))(page.viewportSize()!) === "split" ? "ticketBadge" : "wheel")],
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
async function halfWay(page: Page, query = HOME): Promise<string[]> {
  await page.setViewportSize({ width: 844, height: 390 });
  const errors = await open(page, query);
  await ticketIn(page);
  await slow(page, 0.03);
  await tap(page, "ticketBadge");
  await onTheWay(page, "into the game");
  return errors;
}

// the ticket stands in one place on the home and in the game: the second tap of a double one finds it on the way
for (const [how, query, asked] of [["a spin for stars is not bought", "tr=0&free=0&bal=60", 0], ["a try is spun", "tr=1&free=0&bal=60", 1], ["the free spin is spun", "tr=1&bal=60", 1]] as const)
  test(`a double tap on the ticket: ${how}`, async ({ page }) => {
    const errors = await halfWay(page, `q=low&lang=ru&${query}`);
    await tap(page, "ticketBadge");
    await page.waitForTimeout(500);
    await onTheWay(page, "the second tap came on the way");
    expect((await show(page)).asked, "not yet").toBe(0);
    await slow(page, 1);
    if (asked) await expect.poll(async () => (await show(page)).asked, { timeout: 20_000 }).toBe(1);
    else {
      await camera(page, 1);
      expect((await show(page)).asked, "nothing was asked for").toBe(0);
      // in the open game one tap spins, for stars too
      await tap(page, "ticketBadge");
      await expect.poll(async () => (await show(page)).asked, { timeout: 20_000 }).toBe(1);
    }
    expect(errors).toEqual([]);
  });

test("the ticket in the panel hops in the game as on the home", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  const errors = await open(page, HOME);
  await tap(page, "ticketBadge");
  await camera(page, 1);
  const top = async () => (await probe<{ ticket: { y: number } }>(page, "hook", "homeRects")).ticket.y, seen: number[] = [];
  await expect.poll(async () => {
    seen.push(await top());
    return Math.max(...seen) - Math.min(...seen);
  }, { timeout: 10_000, intervals: [50], message: "it jumps" }).toBeGreaterThan(4);
  expect(errors).toEqual([]);
});

test("an unfinished chest comes back over the game: the ticket in the panel goes out and lights up with the wheel", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  // it comes by itself right after the start: slow from the start on, and what every frame shows of the ticket is written down
  await page.addInitScript(() => {
    interface Node { label?: string; alpha: number; children: Node[] }
    const w = window as unknown as { __gsapHook(g: unknown): void; __slow(k: number): void; __probe?: { stage(): Node }; __seen: number[] }, hook = w.__gsapHook;
    w.__gsapHook = (g) => (hook(g), w.__slow(0.1));
    w.__seen = [];
    const find = (n: Node): Node | undefined => (n.label === "ticketBadge" ? n : n.children.map(find).find(Boolean));
    let ticket: Node | undefined;
    const look = () => {
      ticket ??= w.__probe && find(w.__probe.stage());
      if (ticket) w.__seen.push(ticket.alpha);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  const errors = await open(page, "q=low&lang=ru&bal=15&held=2");
  /** it has gone to `to`, and was half seen on the way */
  const fades = async (to: 0 | 1) => {
    const seen = () => page.evaluate(() => (window as unknown as { __seen: number[] }).__seen);
    await expect.poll(async () => (await seen()).at(-1), { timeout: 60_000 }).toBe(to);
    const half = (await seen()).filter((a) => a > 0.05 && a < 0.95);
    expect(half.length, `half seen on its way to ${to}`).toBeGreaterThan(1);
    await page.evaluate(() => void ((window as unknown as { __seen: number[] }).__seen.length = 0));
  };
  await fades(0);
  await slow(page, 1);
  const word = async (re: RegExp) => (await texts(page)).find((t) => re.test(t.text.replace(/\s+/g, " ")) && !t.off);
  const press = async (re: RegExp) => {
    await expect.poll(async () => !!(await word(re)), { timeout: 60_000, message: String(re) }).toBe(true);
    await settle(page);
    await ((t) => page.mouse.click(t.x + t.w / 2, t.y + t.h / 2))((await word(re))!);
  };
  for (const n of [1, 2]) {
    await expect.poll(async () => !!(await word(new RegExp(`^${n} / 2$`))), { timeout: 60_000, message: `card ${n}` }).toBe(true);
    await cardUp(page);
    await press(/^Оставить$/i);
  }
  await expect.poll(async () => !!(await word(/^К колесу$/i)), { timeout: 60_000 }).toBe(true);
  await slow(page, 0.1);
  await press(/^К колесу$/i);
  await fades(1);
  expect(errors).toEqual([]);
});

test("the home's parts take no tap on their way out, and take them again once it is back", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  const errors = await open(page, HOME);
  await ticketIn(page);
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

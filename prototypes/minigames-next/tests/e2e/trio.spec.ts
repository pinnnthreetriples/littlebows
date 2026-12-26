// The red page of the three chests (games/chest/sale.ts) with one won video (?demo&trio=1: it waits at the start, as after a reload) and with a discount. Every window size of the
// matrix × ru, de, ar: no text off the screen, letters never under the game's rule (legible), the buttons as tall as a finger, clear of the chests, their prices and each other; and a
// choice made while the entrance still plays. What the choices send and bring: tests/bot/gift.spec.ts, reels-sale.spec.ts.
import { test, expect, type Page } from "./fast";
import { open, settle, texts } from "./helpers";
import { uiLook } from "../../src/design/parts/ui";
import { legible, touch } from "../../src/design/tokens";

const SIZES: [number, number][] = [[278, 743], [320, 480], [360, 540], [360, 640], [360, 800], [375, 667], [390, 844], [402, 874], [430, 932], [420, 600], [768, 1024], [844, 390]];
type Point = { x: number; y: number };
interface Hook { bought: number; looked: number[]; title: string; cross: Point; chests: Point[]; tags: (Point & { shown: boolean })[]; buttons: (Point & { w: number; h: number; word: string })[] }
const hook = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook("sale") as Hook | undefined);
const norm = (s: string) => s.replace(/\s+/g, " ").trim().toUpperCase();

async function stands(page: Page, query: string): Promise<string[]> {
  const errors = await open(page, `q=high&${query}`);
  if (query.includes("show=")) await tapWord(page, /^ОТКРЫТЬ( СУНДУКИ)?$/);
  await expect.poll(async () => (await hook(page))?.buttons.length ?? 0, { timeout: 30_000, message: "the page and its buttons" }).toBeGreaterThan(0);
  await page.waitForTimeout(2500);
  await settle(page);
  return errors;
}
async function tapWord(page: Page, word: RegExp): Promise<void> {
  const at = async () => (await texts(page)).find((t) => word.test(norm(t.text)) && !t.off);
  await expect.poll(async () => !!(await at()), { timeout: 20_000, message: String(word) }).toBe(true);
  const b = (await at())!;
  await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
}

/** the page as it stands now */
async function whole(page: Page): Promise<void> {
  const t = await texts(page), { width, height } = page.viewportSize()!, { buttons: boxes, tags } = (await hook(page))!;
  // a button as it is seen: its gold frame (its box is taller)
  const buttons = boxes.map((b) => ({ ...b, h: b.h * uiLook.lampButton.frame.h }));
  expect(t.filter((x) => x.off).map((x) => `${x.text} @${x.x},${x.y}`), "texts off the screen").toEqual([]);
  expect(t.filter((x) => x.px < legible.px || x.squeeze < legible.squeeze || x.over > 0.5).map((x) => `${x.text} ${x.px}px ×${x.squeeze}`), "texts too small to read").toEqual([]);
  expect(boxes.filter((b) => b.h < touch.min).map((b) => `${b.word} ${b.h}`), "a button lower than a finger").toEqual([]);
  expect(buttons.filter((b) => b.x - b.w / 2 < 0 || b.x + b.w / 2 > width || b.y + b.h / 2 > height).map((b) => b.word), "a button over the edge").toEqual([]);
  const tops = buttons.map((b) => b.y - b.h / 2);
  expect(Math.min(...tops), "the buttons on the prices").toBeGreaterThan(Math.max(...tags.map((g) => g.y)));
  for (const a of buttons) for (const b of buttons) if (a !== b) expect(Math.abs(a.y - b.y) >= (a.h + b.h) / 2 || Math.abs(a.x - b.x) >= (a.w + b.w) / 2, `«${a.word}» on «${b.word}»`).toBe(true);
  // where the boxes of two meet, each still has a finger's height to itself
  const ys = [...new Set(boxes.map((b) => b.y))].sort((a, b) => a - b);
  expect(Math.min(Infinity, ...ys.slice(1).map((y, i) => y - ys[i])), "room for a finger between two buttons").toBeGreaterThanOrEqual(touch.min);
}

const LANGS = (process.env.PW_LANGS ?? "ru,de,ar").split(",");
for (const lang of LANGS)
  for (const [w, h] of SIZES)
    test(`one won video ${lang} ${w}x${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      const errors = await stands(page, `trio=1&tr=10&keys=0&lang=${lang}`);
      await whole(page);
      const chest = (await hook(page))!.chests[1];
      await page.mouse.click(chest.x, chest.y);
      await expect.poll(async () => (await hook(page))!.looked, { timeout: 15_000 }).toEqual([1]);
      await page.waitForTimeout(2000);
      await whole(page);
      const [take] = (await hook(page))!.buttons;
      await page.mouse.click(take.x, take.y);
      await expect.poll(async () => (await hook(page))!.bought, { timeout: 15_000 }).toBe(1);
      await page.waitForTimeout(2500);
      await whole(page);
      expect(errors, "page errors").toEqual([]);
    });
for (const [w, h] of SIZES)
  test(`a discount ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errors = await stands(page, "show=2&tr=10&lang=ru");
    await whole(page);
    expect(errors, "page errors").toEqual([]);
  });

// The owner's sale, twice: the hint, the price and the lines under the buttons stayed over the outcome, as the entrance raised them again after the reveal had faded them.
test.describe("a choice right after the page comes", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  for (const [name, word, title, ways] of [["sold", "Продать", "КЛЮЧ ТВОЙ", ["В комнату", "К колесу"]], ["all taken", "Забрать все", "ВСЕ ТВОИ", ["К колесу"]]] as const)
    test(`${name}: no price and no button of the choice is left over the outcome`, async ({ page }) => {
      await open(page, "q=high&trio=1&keys=0&tr=10&lang=ru");
      const at = async () => (await hook(page))?.buttons.find((b) => b.word.replace(/\s+/g, " ") === word);
      await expect.poll(async () => !!(await at()), { timeout: 30_000, intervals: [30] }).toBe(true);
      // pressed until it hears: a page that is still coming in ends its entrance by the first tap
      await expect.poll(async () => {
        const b = await at();
        if (b) await page.mouse.click(b.x, b.y);
        return (await hook(page))?.title;
      }, { timeout: 20_000 }).toBe(title);
      await page.waitForTimeout(3500);
      expect((await hook(page))!.buttons.map((b) => b.word.replace(/\s+/g, " "))).toEqual(ways);
      expect((await hook(page))!.tags.filter((g) => g.shown), "the prices").toEqual([]);
    });
});

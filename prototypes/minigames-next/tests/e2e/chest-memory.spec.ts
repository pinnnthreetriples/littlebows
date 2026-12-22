// Memory over chests in a row: the chest and its deck are built and thrown away whole each time, so after five more
// chests the heap, the sprites, the atlas pages and the texture memory come back to where they were after the first.
import { test, expect, type Page } from "./fast";
import { open, probe, texts, throughChest } from "./helpers";

interface Mem { heapMiB: number; atlas: { pages: number; mib: number }; sprites: number }
const tele = (page: Page) => page.evaluate(() => (window as unknown as { __tele: { snapshot(): { textureMiB: number } } }).__tele.snapshot().textureMiB);
const hook = (page: Page, n: string) => page.evaluate((n) => (window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook(n), n);
/** the deck is up: its counter shows */
const dealt = (page: Page) => page.waitForFunction(() => (window as unknown as { __probe: { hook(n: string): { left: number } | undefined } }).__probe.hook("deck") !== undefined, null, { timeout: 40_000 });

test("five chests in a row", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "q=low&keys=0&show=4&tele=1");
  await page.waitForFunction(() => (window as unknown as { __probe: { texts(): { text: string }[] } }).__probe.texts().some((t) => t.text === "ОТКРЫТЬ СУНДУК"), null, { timeout: 30_000 });
  await page.waitForTimeout(1500);
  const b = (await texts(page)).find((t) => t.text === "ОТКРЫТЬ СУНДУК")!;
  await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
  const round = async () => {
    await throughChest(page);
    await dealt(page);
    await page.waitForTimeout(1500);
    await probe(page, "back");
    await page.waitForFunction(() => (window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook("deck") === undefined, null, { timeout: 10_000 });
    await page.waitForTimeout(1200);
  };
  await round();
  // the home, seen for the first time here, makes its two gift windows ahead (screens/sheets/prize.ts), once: counted from then on
  await expect.poll(async () => ((await hook(page, "prizes")) as { made: boolean } | undefined)?.made, { timeout: 30_000 }).toBe(true);
  const gc1 = () => page.evaluate(() => (globalThis as unknown as { gc?: () => void }).gc?.());
  const gc = async () => {
    await gc1();
    await page.waitForTimeout(1000);
    await gc1();
  };
  // the first chest came out of the win window, the next ones come from the home (`chestAgain`): the first of those makes a few
  // pieces of its own, once (twelve more in a row added nothing, 2026-12-22)
  await hook(page, "chestAgain");
  await round();
  // between chests the home rests and makes its windows' pieces ahead, once (screens/atRest.ts): they are not the chest's, so
  // the count starts when they are all made — the atlas has taken nothing new for 3 s
  let fill = -1, since = Date.now();
  await expect.poll(async () => {
    const now = (await probe<Mem>(page, "mem")).atlas, all = now.fill * now.pages;
    if (all !== fill) {
      fill = all;
      since = Date.now();
    }
    return Date.now() - since > 3000;
  }, { timeout: 60_000, message: "the home has made its windows ahead" }).toBe(true);
  await gc();
  const before = { ...(await probe<Mem>(page, "mem")), tex: await tele(page) };
  for (let i = 0; i < 5; i++) {
    await hook(page, "chestAgain");
    await round();
  }
  await gc();
  const after = { ...(await probe<Mem>(page, "mem")), tex: await tele(page) };
  console.log("chest memory before", JSON.stringify(before), "after", JSON.stringify(after));
  expect(errors).toEqual([]);
  expect(after.sprites).toBeLessThanOrEqual(before.sprites + 20);
  expect(after.atlas.pages).toBeLessThanOrEqual(before.atlas.pages);
  expect(after.tex).toBeLessThanOrEqual(before.tex + 0.5);
  if (before.heapMiB > 0) expect(after.heapMiB).toBeLessThan(before.heapMiB * 1.1 + 2);
});

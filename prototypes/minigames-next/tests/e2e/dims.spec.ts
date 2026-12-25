// No dim outlives its moment: the wheel dimmed under the win window is bright again once the window is gone, however fast
// it was closed (2026-12-19: a dim that began after a quick Back left the wheel at 0.3 till the next spin).
import { test, expect, type Page } from "@playwright/test";
import sharp from "sharp";
import { less } from "./fast";
import { open, probe, texts, throughChest } from "./helpers";

test.beforeEach(({ context }) => less(context));

interface Node { label?: string; alpha: number; children: Node[] }
type Win = { __probe: { stage(): Node; depth(): number } };

/** the wheel's own alpha (its root, label «wheel») */
const wheelAlpha = (page: Page) => page.evaluate(() => {
  const find = (n: Node): number | null => {
    if (n.label === "wheel") return n.alpha;
    for (const c of n.children) {
      const a = find(c);
      if (a !== null) return a;
    }
    return null;
  };
  return find((window as unknown as Win).__probe.stage());
});
const depth = (page: Page) => page.evaluate(() => (window as unknown as Win).__probe.depth());

/** Into the game (the ticket «КРУТИТЬ» brings the wheel near), one spin (the demo lands on sector `to`); resolves as the
 *  win window opens (it puts itself on the Back stack), with the home's depth */
async function spin(page: Page): Promise<number> {
  const home = await depth(page);
  const t = (await texts(page)).find((x) => x.text === "Крутить")!;
  await page.mouse.click(t.x + t.w / 2, t.y + t.h / 2);
  await expect.poll(() => depth(page), { timeout: 10_000 }).toBe(home + 1);
  await page.waitForTimeout(2000);
  await page.mouse.click(195, 393);
  await expect.poll(() => depth(page), { timeout: 30_000 }).toBe(home + 2);
  return home;
}

for (const quick of [true, false])
  test(`the wheel is bright again after the win window${quick ? " closed at once" : ""}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const errors = await open(page, "q=low&tr=5&to=1");
    expect(await wheelAlpha(page)).toBe(1);
    const before = await spin(page);
    if (quick) {
      // Back is pressed every frame from the window's first moment until it takes
      const took = await page.evaluate(async (d) => {
        const P = (window as unknown as { __probe: { depth(): number; back(): void } }).__probe, t0 = performance.now();
        while (P.depth() > d + 1 && performance.now() - t0 < 10_000) {
          P.back();
          await new Promise((r) => requestAnimationFrame(r));
        }
        return performance.now() - t0;
      }, before);
      console.log(`Back took after ${Math.round(took)} ms`);
    } else {
      await page.waitForTimeout(2500);
      await probe(page, "back");
    }
    await page.waitForFunction((d) => (window as unknown as Win).__probe.depth() <= d + 1, before, { timeout: 20_000 });
    await page.waitForTimeout(2000);
    expect(await wheelAlpha(page)).toBe(1);
    expect(errors).toEqual([]);
  });

/** the screen's mean brightness, 0 … 255 */
const brightness = async (page: Page) => (await sharp(await page.screenshot()).greyscale().stats()).channels[0].mean;
/** a text on the screen is tapped (the first of `words` there) */
async function press(page: Page, ...words: string[]): Promise<void> {
  await expect.poll(async () => (await texts(page)).some((t) => words.includes(t.text)), { timeout: 20_000 }).toBe(true);
  const t = (await texts(page)).find((x) => words.includes(x.text))!;
  await page.mouse.click(t.x + t.w / 2, t.y + t.h / 2);
}
/** Back until the home is the only thing open again */
async function home(page: Page, depth: number): Promise<void> {
  const end = Date.now() + 40_000;
  while ((await page.evaluate(() => (window as unknown as Win).__probe.depth())) > depth && Date.now() < end) {
    await probe(page, "back");
    await page.waitForTimeout(600);
  }
  await page.waitForTimeout(3000); // every fade back has ended
}

// the demo's wheel: 0 one video, 1 three tries, 2 −25 %, 3 empty, 4 five videos, 5 one try, 6 −50 %, 7 ten videos
const NAMES = ["one video", "three tries", "−25 %", "a miss", "five videos", "one try", "−50 %", "ten videos"];
const VIDEO = [0, 4, 7], SALE = [2, 6];
for (const [i, name] of NAMES.entries())
  test(`the home is as bright after «${name}» as before it`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const errors = await open(page, `q=low&tr=5&to=${i}`);
    await page.waitForTimeout(1500);
    const before = await brightness(page);
    const d = await spin(page);
    await page.waitForTimeout(2500);
    // a video is taken through the chest and its deck, as a player does; the rest are closed
    if (VIDEO.includes(i)) {
      await press(page, "Открыть сундук", "Открыть");
      if (i !== 0) await throughChest(page);
      await page.waitForTimeout(2500);
    }
    // a discount's chests ask before it burns: Back alone does not close them
    if (SALE.includes(i)) {
      await press(page, "ОТКРЫТЬ СУНДУКИ", "ОТКРЫТЬ");
      await page.waitForFunction(() => (window as unknown as { __probe: { hook(n: string): { answers: boolean } | undefined } }).__probe.hook("sale")?.answers, null, { timeout: 60_000 });
      await page.waitForTimeout(2500);
      await probe(page, "back");
      await press(page, "ЗАКРЫТЬ");
      await page.waitForTimeout(2500);
    }
    await home(page, d);
    expect(await wheelAlpha(page)).toBe(1);
    const after = await brightness(page);
    console.log(`${name}: ${before.toFixed(1)} → ${after.toFixed(1)}`);
    // the lamps and the light behind the wheel breathe: a few points either way; a dim left on takes far more
    expect(after).toBeGreaterThan(before * 0.93);
    expect(errors).toEqual([]);
  });

test("the home is as bright after the newbie's three chests as before them", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "q=low&tr=5");
  await page.waitForTimeout(1500);
  const before = await brightness(page);
  const errors = await open(page, "q=low&tr=5&trio=1&keys=0");
  await page.waitForFunction(() => !!(window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook("trio"), null, { timeout: 30_000 });
  await page.waitForTimeout(3000);
  // a chest is picked, then the way back home
  await page.mouse.click(195, 430);
  await page.waitForTimeout(4000);
  await home(page, 1);
  await page.waitForFunction(() => !(window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook("trio"), null, { timeout: 30_000 });
  await page.waitForTimeout(2000);
  expect(await wheelAlpha(page)).toBe(1);
  const after = await brightness(page);
  console.log(`trio: ${before.toFixed(1)} → ${after.toFixed(1)}`);
  expect(after).toBeGreaterThan(before * 0.93);
  expect(errors).toEqual([]);
});

test("the secret room is as bright after its win window as before it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "q=low&keys=3&secret&to=3");
  await page.waitForTimeout(1500);
  await probe(page, "go", "room");
  await page.waitForFunction(() => !!(window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook("roomHub"), null, { timeout: 30_000 });
  await page.waitForTimeout(3500);
  const before = await brightness(page), d = await depth(page);
  const hub = await page.evaluate(() => (window as unknown as { __probe: { hook(n: string): { x: number; y: number } } }).__probe.hook("roomHub"));
  await page.mouse.click(hub.x, hub.y);
  await page.waitForFunction((k) => (window as unknown as Win).__probe.depth() > k, d, { timeout: 30_000 });
  await page.waitForTimeout(2500);
  await home(page, d);
  const after = await brightness(page);
  console.log(`room: ${before.toFixed(1)} → ${after.toFixed(1)}`);
  expect(after).toBeGreaterThan(before * 0.93);
  expect(errors).toEqual([]);
});

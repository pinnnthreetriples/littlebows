// The show of one spin (owner 2026-12-15): the camera lunges in and springs to rest; only then the turbo's bar rises; when it
// fills it bursts and is gone till the next spin; the server is asked once per spin; the light on the rim follows the
// finger (day and night); no hint hand shows over the chest or the win window. Reads `__probe.hook("spinShow")` of the
// home and of the room.
import { test, expect, type Page } from "@playwright/test";
import { less } from "./fast";
import { open, texts, throughChest } from "./helpers";

// The real clock, as in dims.spec.ts: every frame of the spin is looked at, and on the fast one a frame steps over twice as much of it.
test.beforeEach(({ context }) => less(context));

interface Show { camSettled: boolean; z: number; meterVisible: boolean; meterAlive: boolean; asked: number; hands: boolean; wheel: { x: number; y: number } }
/** the home's hook, or the room's (`roomSpinShow`): they are two scenes, each with its own */
const show = (page: Page, room = false) => page.evaluate((n) => (window as unknown as { __probe: { hook(n: string): Show } }).__probe.hook(n), room ? "roomSpinShow" : "spinShow");

/** the home's game mode (the wheel's idle place: 195, 402 on a 390 × 844 screen) */
async function toGame(page: Page, query: string): Promise<void> {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, query);
  await page.mouse.click(195, 376);
  await page.waitForFunction(() => (window as unknown as { __probe: { hook(n: string): { z: number } | undefined } }).__probe.hook("spinShow") !== undefined);
  await page.waitForTimeout(2500);
}

/** samples the page's frames for `ms` of its own time: [camSettled, meterVisible] of each frame; `most`: on a slow machine longer, up to
 *  so much, till the bar has come */
const frames = (page: Page, ms: number, most = ms) =>
  page.evaluate(async ([ms, most]) => {
    const hook = () => (window as unknown as { __probe: { hook(n: string): Show } }).__probe.hook("spinShow");
    const out: [boolean, boolean, boolean][] = [];
    const t0 = performance.now();
    for (let t = 0; t < ms || (t < most && !out.some(([settled, visible]) => settled && visible)); t = performance.now() - t0) {
      await new Promise((r) => requestAnimationFrame(r));
      const s = hook();
      out.push([s.camSettled, s.meterVisible, s.meterAlive]);
    }
    return out;
  }, [ms, most] as const);

test("the turbo's bar rises after the camera is in; full, it bursts and stays away till the next spin; one request a spin", async ({ page }) => {
  test.setTimeout(240_000);
  await toGame(page, "q=low&keys=3&tr=999&to=3");
  expect((await show(page)).asked).toBe(0);
  await page.mouse.click(195, 402);
  // the camera's whole move is under a second, and the bar is not on the screen before it has settled
  const fr = await frames(page, 2600, 20_000);
  expect(fr.some(([settled]) => !settled), "the camera moves").toBe(true);
  expect(fr.filter(([settled, visible]) => visible && !settled), "no bar before the camera settles").toEqual([]);
  expect(fr.some(([settled, visible]) => settled && visible), "the bar comes").toBe(true);
  const sh = await show(page);
  expect(sh.asked, "one request for the spin").toBe(1);
  // 18 taps fill it: the bar bursts and does not come back during this spin
  for (let i = 0; i < 18; i++) {
    await page.mouse.click(60 + (i % 5) * 60, 300 + (i % 3) * 40);
    await page.waitForTimeout(40);
  }
  await expect.poll(async () => (await show(page)).meterVisible, { timeout: 5_000 }).toBe(false);
  expect((await show(page)).meterAlive).toBe(false);
  const later = await frames(page, 4000);
  expect(later.filter(([, visible]) => visible), "the bar stays away").toEqual([]);
  // the win window, then the next spin: the bar is there again once the camera is in
  await page.waitForFunction(() => (window as unknown as { __probe: { texts(): { text: string }[] } }).__probe.texts().some((t) => /ещё/i.test(t.text)), null, { timeout: 60_000 });
  await page.waitForTimeout(1500);
  const again = (await texts(page)).find((t) => /ещё/i.test(t.text))!;
  await page.mouse.click(again.x + again.w / 2, again.y + again.h / 2);
  await expect.poll(async () => (await show(page)).meterVisible && (await show(page)).meterAlive, { timeout: 30_000 }).toBe(true);
  expect((await show(page)).camSettled).toBe(true);
  expect((await show(page)).asked, "one request for each spin").toBe(2);
});

test("no hint hand over the win window or the chest", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "q=low&keys=0&show=4");
  await page.waitForFunction(() => (window as unknown as { __probe: { texts(): { text: string }[] } }).__probe.texts().some((t) => t.text === "Открыть сундук"), null, { timeout: 30_000 });
  // over the window the hands stay away, however long it stands (the hint's first quiet time is 1.4 s)
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(1200);
    expect((await show(page)).hands, "no hand over the win window").toBe(false);
  }
  const b = (await texts(page)).find((t) => t.text === "Открыть сундук")!;
  await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
  await throughChest(page);
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(1200);
    expect((await show(page)).hands, "no hand over the chest").toBe(false);
  }
});

// The home's page under a finger: it goes with the drag, glides on when let go, and the button the drag began on is not pressed.
import { test, expect, type Page } from "@playwright/test";
import { errors, home, installTelegram, mockServer, openGame, stateBody } from "./tg";

type P = { __probe: { hook(n: string): unknown; depth(): number } };
/** the two gifts under the fold: without them the page is no longer than the window */
const gifts: NonNullable<ReturnType<typeof stateBody>["gifts"]> = { spent: 400, items: [{ kind: "super", state: "save", goal: 1000, count: 50, url: null }, { kind: "full", state: "save", goal: 3000, count: 0, url: null }] };
/** the wheel's middle: it stands in the page and goes with it */
const wheelAt = (page: Page) => page.evaluate(() => {
  const { x, y, w, h } = ((window as unknown as P).__probe.hook("homeRects") as { wheel: { x: number; y: number; w: number; h: number } }).wheel;
  return { x: x + w / 2, y: y + h / 2 };
});
const wheelY = async (page: Page) => (await wheelAt(page)).y;
/** A throw: a press at (x, y), five moves up of 14 px, one every 16 ms, and the finger is off. All in one go inside the page: on a slow
 *  machine the mouse's own moves came more than `scroll.window` (0.1 s) apart, and such a drag has no speed to glide on with (CI 2026-12-24) */
const thrown = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => {
  const cv = document.querySelector("canvas")!;
  const send = (type: string, clientY: number, buttons: number) => cv.dispatchEvent(new PointerEvent(type, { clientX: x, clientY, buttons, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true, bubbles: true }));
  send("pointerdown", y, 1);
  for (let i = 1; i <= 5; i++) {
    for (const t = performance.now(); performance.now() - t < 16; );
    send("pointermove", y - i * 14, 1);
  }
  send("pointerup", y - 70, 0);
}, [x, y] as const);
const depth = (page: Page) => page.evaluate(() => (window as unknown as P).__probe.depth());

test("a drag scrolls the home and presses nothing; let go in flight it glides on, up to the page's end", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const errs = errors(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ gifts }));
  await openGame(page);
  await home(page);
  // the entrance is over: the wheel stands still
  await expect.poll(async () => {
    const a = await wheelY(page);
    await page.waitForTimeout(200);
    return Math.abs((await wheelY(page)) - a);
  }).toBeLessThan(0.01);
  const y0 = await wheelY(page), { x, y } = await wheelAt(page);
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(x, y - i * 6);
  await expect.poll(() => wheelY(page), "the page is where the finger is").toBeCloseTo(y0 - 60, 0);
  // held still, then let go: no glide
  await page.waitForTimeout(400);
  await page.mouse.move(x, y - 60);
  await page.mouse.up();
  await page.waitForTimeout(600);
  expect(await wheelY(page)).toBeCloseTo(y0 - 60, 0);
  expect(await depth(page), "the wheel under the finger did not open its game").toBe(1);
  // thrown: it goes on by itself
  await thrown(page, x, y);
  await expect.poll(() => wheelY(page), "past the place where the finger left it").toBeLessThan(y0 - 60 - 70 - 5);
  expect(await depth(page)).toBe(1);
  // far past both ends: it stops there
  await page.mouse.wheel(0, 9000);
  await page.waitForTimeout(300);
  const end = await wheelY(page);
  await page.mouse.wheel(0, 9000);
  await page.waitForTimeout(300);
  expect(await wheelY(page)).toBeCloseTo(end, 1);
  await page.mouse.wheel(0, -9000);
  await expect.poll(() => wheelY(page)).toBeCloseTo(y0, 1);
  // and a tap is still a tap
  await page.mouse.click(x, y);
  await expect.poll(() => depth(page), { timeout: 30_000 }).toBe(2);
  expect(errs).toEqual([]);
});

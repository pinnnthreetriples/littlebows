// The spin hint on both wheels (the day wheel of the game mode and the secret room), with a finger and with a mouse:
// after the idle time the hand drags along the day wheel's rim (with a mouse too: the rim is thrown by a drag there as
// well, and the hand never pokes «КРУТИТЬ», owner 2026-12-14), and pokes the room's sapphire, its button (owner
// 2026-12-15); a press hides it, and it comes back after the quiet time and after a spin and its win window.
import { test, expect, fast, type Browser, type Page } from "./fast";
import { open } from "./helpers";

type Hint = { label: string; alpha: number; on: boolean; x: number; y: number; w: number; h: number };
/** the hint containers, with their alpha and whether they and all their parents are shown */
const hints = (page: Page): Promise<Hint[]> =>
  page.evaluate(() => {
    type N = { label?: string; visible: boolean; alpha: number; children?: N[]; getBounds(): { x: number; y: number; width: number; height: number } };
    const out: Hint[] = [];
    const walk = (c: N, shown: boolean) => {
      const on = shown && c.visible && c.alpha > 0.01;
      if (c.label === "swipeHint" || c.label === "hubHint") {
        const b = c.getBounds();
        out.push({ label: c.label, alpha: c.alpha, on, x: b.x, y: b.y, w: b.width, h: b.height });
      }
      (c.children ?? []).forEach((k) => walk(k, on));
    };
    walk((window as unknown as { __probe: { stage(): N } }).__probe.stage(), true);
    return out;
  });
/** the shown hint of the scene on screen, if any */
const shown = async (page: Page, label: string): Promise<Hint | undefined> =>
  (await hints(page)).find((h) => h.label === label && h.on && h.alpha > 0.9 && h.w > 20 && h.x + h.w > 0 && h.x < 390 && h.y + h.h > 0 && h.y < 844);
const gone = async (page: Page, label: string): Promise<boolean> => !(await hints(page)).some((h) => h.label === label && h.on);

async function context(browser: Browser, touch: boolean): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 });
  await fast(ctx);
  return ctx.newPage();
}
async function toWheel(page: Page, room: boolean, touch: boolean): Promise<void> {
  // to=3: the day wheel's empty sector, the room's 20 stars (a short win window on both)
  await open(page, "q=high&keys=3&secret&to=3");
  await page.waitForTimeout(1500);
  if (room) await page.evaluate(() => (window as unknown as { __probe: { go(id: string): void } }).__probe.go("room"));
  else if (touch) await page.touchscreen.tap(195, 376);
  else await page.mouse.click(195, 376);
}
/** a press on an empty place of the screen (the pad under the game UI takes it) */
async function press(page: Page, touch: boolean): Promise<void> {
  if (touch) await page.touchscreen.tap(30, 520);
  else await page.mouse.click(30, 520);
}

/** a throw of the room's wheel: down on the rim's upper right, a quick drag clockwise down its right side */
async function throwRim(page: Page): Promise<void> {
  // played inside the page on its own timers: the wheel reads the drag's speed from the page's clock, and a real
  // round trip per move would stretch the throw on the fast clock
  await page.evaluate(async ([x1, y1, x2, y2, n, gap]) => {
    const el = document.querySelector("canvas")!;
    const at = (type: string, x: number, y: number, buttons: number) =>
      el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, buttons, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true, bubbles: true }));
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    at("pointerdown", x1, y1, 1);
    for (let i = 1; i <= n; i++) {
      await wait(gap);
      at("pointermove", x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n, 1);
    }
    at("pointerup", x2, y2, 0);
  }, [340, 330, 330, 560, 12, 13] as const);
}

/** the centre of the spin control: the day wheel's dome */
const control = (page: Page) =>
  page.evaluate(() => {
    type N = { label?: string; visible: boolean; alpha: number; children?: N[]; getBounds(): { x: number; y: number; width: number; height: number } };
    let r: { x: number; y: number } | null = null;
    const walk = (c: N, shown: boolean) => {
      const on = shown && c.visible && c.alpha > 0.5;
      if (on && !r && c.label === "dome") {
        const b = c.getBounds();
        r = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      }
      (c.children ?? []).forEach((k) => walk(k, on));
    };
    walk((window as unknown as { __probe: { stage(): N } }).__probe.stage(), true);
    return r;
  });

for (const room of [false, true])
  for (const touch of [true, false]) {
    const label = room ? "hubHint" : "swipeHint";
    test(`${room ? "room" : "day wheel"}, ${touch ? "touch" : "mouse"}: the spin hint shows, hides on a press, comes back`, async ({ browser }) => {
      const page = await context(browser, touch);
      await toWheel(page, room, touch);
      await expect.poll(() => shown(page, label), { timeout: 20_000 }).toBeTruthy();
      // the room's hand is on the stone in the wheel's centre (the middle of the screen's width)
      if (room) {
        const h = (await shown(page, label))!;
        expect(h.x < 195 && h.x + h.w > 195, "the hand at the hub").toBe(true);
      }
      await press(page, touch);
      await expect.poll(() => gone(page, label), { timeout: 3_000 }).toBe(true);
      // back after the quiet time (7 s after a touch)
      await expect.poll(() => shown(page, label), { timeout: 15_000 }).toBeTruthy();
      // a spin and its window: the hint comes back once the wheel waits again
      if (room) await throwRim(page);
      else {
        const c = await control(page);
        expect(c).toBeTruthy();
        if (touch) await page.touchscreen.tap(c!.x, c!.y);
        else await page.mouse.click(c!.x, c!.y);
      }
      await expect.poll(() => gone(page, label), { timeout: 3_000 }).toBe(true);
      await page.waitForFunction(() => (window as unknown as { __probe: { texts(): { text: string }[] } }).__probe.texts().some((t) => /ЕЩЁ/.test(t.text)), null, { timeout: 40_000 });
      await page.waitForTimeout(1500);
      await page.goBack();
      await expect.poll(() => shown(page, label), { timeout: 25_000 }).toBeTruthy();
      await page.context().close();
    });
  }

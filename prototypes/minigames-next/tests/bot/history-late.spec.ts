// The history is drawn again while the rows of «ПОКАЗАТЬ ЕЩЁ» still rise one after another: the rows that have not begun to rise go
// with their tweens. A tween left on a destroyed row threw on every frame, and the whole game stood still (2026-12-24, src/core/tweens.ts).
import { test, expect, type Page } from "@playwright/test";
import { errors, go, holdable, home, installTelegram, json, mockServer, openGame, settle, stateBody, tapText, texts, watch } from "./tg";

test.use({ locale: "ru-RU" });
const LONG = { timeout: 30_000 };
const find = async (page: Page, re: RegExp) => (await texts(page)).find((t) => !t.off && re.test(t.text.replace(/\s+/g, " ")));
const sees = (page: Page, re: RegExp, what: string) => expect.poll(async () => !!(await find(page, re)), { ...LONG, message: what }).toBe(true);
const MORE = /^ПОКАЗАТЬ ЕЩЁ$/;

test("the wallet changes while more rows of the history are still to come in: the game goes on", async ({ page }) => {
  const hold = await holdable(page), broken = errors(page), w = watch(page), state = stateBody({ stars: 30 });
  await installTelegram(page);
  await mockServer(page, state);
  // two pages of rows, both there at once
  const items = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, kind: "topup", amount: 100 + i, at: "2026-12-14T09:00:00Z" }));
  await page.route("**/api/wallet/history**", (r) => json(r, { items, next: null }));
  await openGame(page);
  await home(page);
  await go(page, "profile");
  await expect.poll(async () => {
    await page.mouse.wheel(0, 300);
    return !!(await find(page, MORE));
  }, { ...LONG, message: "the button under the rows" }).toBe(true);
  await settle(page);
  const more = (await find(page, MORE))!, asked = w.count("/api/wallet/history");
  // no frame from here: the new rows are made, and none has begun to rise when the wallet's news draws the history again
  await hold(4000);
  await page.mouse.click(more.x + more.w / 2, more.y + more.h / 2);
  Object.assign(state, { stars: 40, wallet: { play: 10, out: 30 } });
  await page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => w.count("/api/wallet/history"), { ...LONG, message: "the history is asked for again" }).toBeGreaterThan(asked);
  await page.waitForTimeout(4000);
  // the game's clock goes on: a window opens
  await page.mouse.wheel(0, -2000);
  await sees(page, /^ПОПОЛНИТЬ$/, "the top of the page");
  await tapText(page, /^ПОПОЛНИТЬ$/);
  await sees(page, /^ОПЛАТИТЬ$/, "the window opens");
  expect(broken).toEqual([]);
});

// The editor's tab «ЭКРАНЫ», the states that stand behind a tap of the player (how to pay, one's own amount, a sale half bought,
// «Сапёр» with nothing to pay), the crown over a long scene, and made-up sums that follow the owner's own settings.
import { test, expect, type Page } from "@playwright/test";
import { LONG, list, open, sees, shows, start } from "./ownerList";
import { errors, json, settle, stateBody, tapText, TOPUP, watch, withdrawBody } from "./tg";

const changes = (w: ReturnType<typeof watch>): string[] => w.api.filter((h) => h.method !== "GET").map((h) => `${h.method} ${h.path}`);
const owners = (over: Parameters<typeof stateBody>[0] = {}) => stateBody({ admin: true, tries: 7, stars: 30, free: false, sapper: true, ...over });
const hat = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): { hats: { x: number; y: number }[] } } }).__probe.hook("sapper").hats[4]);

test("screens: how to pay, one's own amount, one chest bought of three, «Сапёр» with nothing to pay", async ({ page }) => {
  test.slow();
  const w = watch(page), errs = errors(page), state = owners({ topup: TOPUP });
  state.tries.methods = ["stars", "cryptobot"];
  await start(page, { lbPractice: "1" }, state);
  await list(page);

  await open(page, /^Чем оплатить$/);
  await sees(page, /^Крипто$/, "the two ways to pay");
  await list(page);

  await open(page, /^Своя сумма$/);
  await sees(page, /^от 10 до/, "the amount's limits");
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName), { ...LONG, message: "the amount is typed at once" }).toBe("INPUT");
  await list(page);

  await open(page, /^Со скидкой: один куплен$/);
  await sees(page, /^Забрать эти$/, "the two chests left");
  await tapText(page, /^Забрать эти$/);
  await expect.poll(() => shows(page, /^Забрать эти$/), LONG).toBe(false);
  await list(page);

  await open(page, /^Без попыток$/);
  await tapText(page, /^Играть$/);
  await expect.poll(async () => {
    const h = await hat(page);
    if (!(await shows(page, /НЕТ ПОПЫТОК/i))) await page.mouse.click(h.x, h.y);
    return shows(page, /НЕТ ПОПЫТОК/i);
  }, { ...LONG, intervals: [1500] }).toBe(true);
  await list(page);
  expect(changes(w), "no request that changes anything").toEqual([]);
  expect(errs).toEqual([]);
});

test("screens: with one way to pay there is no choice to show", async ({ page }) => {
  await start(page, { lbPractice: "1" }, owners());
  await list(page);
  await sees(page, /^Купить попытки$/);
  expect(await shows(page, /^Чем оплатить$/)).toBe(false);
});

test("screens: one tap on the crown in the first key's scene brings the list when the scene is over", async ({ page }) => {
  test.slow();
  await start(page, { lbPractice: "1" }, owners());
  await list(page);
  await open(page, /^Первый ключ$/);
  await expect.poll(() => shows(page, /^ЭКРАНЫ$/), LONG).toBe(false);
  await page.waitForTimeout(1500);
  await page.mouse.click(14, 253);
  await sees(page, /^ЭКРАНЫ$/, "the list, after one tap");
  expect(await page.evaluate(() => (window as unknown as { __toasts: string[] }).__toasts), "it was not asked to wait").not.toContain("Подожди, пока игра закончится");
});

test("screens: the made-up sums follow the owner's prices and limits", async ({ page }) => {
  test.slow();
  const state = owners({ withdraw: withdrawBody({ min: 6000 }) });
  state.tries.price_stars = 150;
  await start(page, { lbPractice: "1" }, state);
  await list(page);
  await open(page, /^Крутить за звёзды$/);
  await sees(page, /^Крутить$/, "he can pay for a spin");
  await sees(page, /^150$/, "his stars are enough for one");
  await list(page);
  await open(page, /^Меньше минимума$/);
  await sees(page, /^НАКОПЛЕНО$/, "under the owner's least withdrawal");
  await sees(page, /5.?960/, "missing stars follow the owner's limit");
  await list(page);
  await open(page, /^Можно вывести$/);
  await sees(page, /^Вывести(?:\s|$)/);
  // (the window's parts come in one after another: the sum a moment after the button)
  await sees(page, /^6.?000$/, "not less than the least withdrawal");
});

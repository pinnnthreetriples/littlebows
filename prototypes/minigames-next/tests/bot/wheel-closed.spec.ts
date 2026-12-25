// The wheel switched off, or with nothing to win on it, while another game is open: it used to shut the whole page with «Сейчас нечего
// выиграть». The home stands with the wheel closed, and all the rest works; with nothing else open the screen is as it was.
import { expect, type Page, test } from "@playwright/test";
import { enterAgain, server, until } from "./reelsPage";
import { backHome, downShown, errors, home, installTelegram, isReady, json, mockServer, openGame, playBody, settle, stateBody, tapLabel, texts, toasts, watch } from "./tg";

test.beforeEach(() => test.setTimeout(300_000));
const has = { tries: 6, stars: 100, keys: 1 };
const WHY = "Призы закончились. Загляни\u00A0позже.";
const words = async (page: Page): Promise<string[]> => (await texts(page)).map((t) => t.text);
/** What a new page comes to: the home, or the screen over everything. */
const comesTo = (page: Page) => expect.poll(async () => ((await downShown(page).isVisible()) ? "the full screen" : (await isReady(page)) ? "the home" : ""), { timeout: 60_000 });
/** the ruby in the middle of the wheel */
async function tapRuby(page: Page): Promise<void> {
  const at = await page.evaluate(() => (window as unknown as { __probe: { hook(n: string): { wheel: { x: number; y: number } } } }).__probe.hook("spinShow").wheel);
  await page.mouse.click(at.x, at.y);
}

test("the wheel is off, the reels are open: the home stands, the ruby says why and asks nothing, the profile and the reels work", async ({ page }) => {
  const w = watch(page), wrong = errors(page);
  await server(page, has);
  await page.route("**/api/state", (r) => json(r, stateBody({ wheel: "none", reels: true, tries: has.tries, wallet: { play: 0, out: has.stars }, keys: has.keys })));
  await openGame(page);
  await comesTo(page).toBe("the home");
  await home(page);
  expect((await words(page)).filter((t) => t === "СКОРО"), "on the wheel's ticket and on «Сапёр»").toHaveLength(2);
  await tapRuby(page);
  await expect.poll(() => toasts(page), { timeout: 30_000, message: "he is told why" }).toEqual([WHY]);
  await settle(page);
  expect(await words(page), "he is still at home").toContain("БАРАБАНЫ");
  expect(w.count("/api/play"), "no play was asked").toBe(0);
  await tapLabel(page, "avatar");
  await expect.poll(() => page.evaluate(() => {
    const p = (window as unknown as { __probe: { depth(): number; busy(): boolean } }).__probe;
    return p.busy() ? 0 : p.depth();
  }), { timeout: 30_000, message: "the profile is open" }).toBe(2);
  await backHome(page);
  await enterAgain(page);
  await settle(page);
  await tapLabel(page, "gem");
  await expect.poll(() => w.count("/api/reels/spin"), { timeout: 30_000, message: "the reels spin" }).toBe(1);
  await until(page, (r) => !r.busy, "and stand");
  expect(wrong).toEqual([]);
});

test("only the reels are open and he has nothing but the day's free try: they show it and spin with it", async ({ page }) => {
  const w = watch(page), wrong = errors(page);
  await server(page, { tries: 1, stars: 0, keys: 0 });
  await page.route("**/api/state", (r) => json(r, { ...stateBody({ wheel: "none", reels: true, tries: 0, stars: 0, keys: 0, free: true }), games: [] }));
  await openGame(page);
  await comesTo(page).toBe("the home");
  await home(page);
  await enterAgain(page);
  await settle(page);
  await tapLabel(page, "gem");
  await expect.poll(() => w.count("/api/reels/spin"), { timeout: 30_000, message: "the reels spin" }).toBe(1);
  expect(wrong).toEqual([]);
});

test("a video won on the wheel before it was closed still opens by itself", async ({ page }) => {
  const w = watch(page), wrong = errors(page);
  await server(page, has);
  await page.route("**/api/state", (r) => json(r, stateBody({ wheel: "empty", reels: true })));
  await page.route("**/api/plays/last", (r) => json(r, playBody()));
  await openGame(page);
  await comesTo(page).toBe("the home");
  await home(page);
  await expect.poll(() => words(page), { timeout: 60_000, message: "the deck is open" }).toContain("ПРОДАТЬ");
  expect(w.count("/api/play")).toBe(0);
  expect(wrong).toEqual([]);
});

test("the wheel is off and nothing else is open: the full screen, as before", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page, stateBody({ wheel: "none" }));
  await openGame(page);
  await comesTo(page).toBe("the full screen");
  await expect(downShown(page)).toContainText("Сейчас нечего выиграть");
  await expect(downShown(page)).toContainText(WHY);
  expect(await isReady(page), "the game has not started").toBe(false);
});

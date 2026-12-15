// The home's discount plate in the bot build: it shows the player's own discount from /api/state (its percent, its
// time, «НА ОДНУ ПОКУПКУ ОБЫЧНЫХ ВИДЕО» only for regular videos, in two lines when one would squeeze it), none without one, and the one a play won once the player is home.
import { test, expect, type Page } from "@playwright/test";
import { home, installTelegram, json, mockServer, openGame, playBody, spinOnce, stateBody, texts, watch } from "./tg";

/** a discount won in a game, as services/game_discount_offer.py sends it to the new game */
const won = (percent: number, left = 3600) => ({ percent, left, scope: "video", won: true, options: [], tip: null, videos_url: "" });
/** the plate's title, then its line of what it is for (one or two lines on the screen, read as one) */
const plate = async (page: Page) => {
  const all = (await texts(page)).filter((t) => /СКИДКА|НА ОДНУ|ПОКУПК|ОБЫЧНЫХ ВИДЕО/.test(t.text) && !t.off).map((t) => t.text);
  return all.length > 1 ? [all[0], all.slice(1).join(" ")] : all;
};
const SUB = "НА ОДНУ ПОКУПКУ ОБЫЧНЫХ ВИДЕО";

test("the plate shows the server's discount: -25 % on one purchase of regular videos, its own time", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page, stateBody({ offer: won(25, 3725) }));
  await openGame(page);
  await home(page);
  expect(await plate(page)).toEqual(["СКИДКА -25%", SUB]);
  // the clock counts down from what the server said (1:02:05), not from a day
  const clock = (await texts(page)).find((t) => /^\d\d:\d\d:\d\d$/.test(t.text) && t.text.startsWith("01:0"));
  expect(clock, "the plate's clock near 01:02:05").toBeTruthy();
});

test("no discount, no plate; a discount without a scope says nothing of what it is for", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  await openGame(page);
  await home(page);
  expect(await plate(page)).toEqual([]);
  const { scope: _scope, ...bare } = won(10);
  await page.route("**/api/state", (r) => json(r, stateBody({ offer: bare })));
  await page.reload();
  await home(page);
  expect(await plate(page)).toEqual(["СКИДКА -10%"]);
});

test("a discount won on the wheel shows on the plate once the player is back home", async ({ page }) => {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ offer: won(10) }));
  await page.route("**/api/play", (r) => json(r, playBody({ videos: 0, order_id: null, held: false, cards: [], discount: 30, product_name: "Скидка 30%", offer: won(30, 86400) })));
  await openGame(page);
  await home(page);
  expect(await plate(page)).toContain("СКИДКА -10%");
  await spinOnce(page, () => w.count("/api/play") > 0);
  // the win window over the game, then back to the home
  const depth = () => page.evaluate(() => (window as unknown as { __probe: { depth(): number } }).__probe.depth());
  await expect.poll(depth, { timeout: 60_000 }).toBe(3);
  await page.waitForTimeout(1500);
  for (let i = 0; i < 4 && (await depth()) > 1; i++) {
    await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
    await page.waitForTimeout(2000);
  }
  await expect.poll(depth).toBe(1);
  await home(page);
  expect(await plate(page)).toEqual(["СКИДКА -30%", SUB]);
});

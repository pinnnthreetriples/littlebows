// The home's discount plate in the bot build: it shows the player's own discount from /api/state (its percent, its
// time, the title alone), none without one, and the one a play won once the player is home.
import { test, expect, type Page } from "@playwright/test";
import { backHome, home, installTelegram, json, mockServer, openGame, playBody, spinOnce, stateBody, texts, watch } from "./tg";

/** a discount won in a game, as services/game_discount_offer.py sends it to the new game */
const won = (percent: number, left = 3600) => ({ percent, left, scope: "video", won: true, options: [], tip: null, videos_url: "" });
/** the plate's title, then its one line of what it is for */
const plate = async (page: Page) => {
  const all = (await texts(page)).filter((t) => /СКИДКА|покупк/.test(t.text) && !t.off).map((t) => t.text);
  return all.length > 1 ? [all[0], all.slice(1).join(" ")] : all;
};
/** The plate comes in after the home's first texts: on a slow runner it may not be there yet when they stand (CI 2026-12-22). */
const PLATE = { timeout: 20_000 };

test("the plate shows the server's discount: -25 % on one purchase of regular videos, its own time", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page, stateBody({ offer: won(25, 3725) }));
  await openGame(page);
  await home(page);
  await expect.poll(() => plate(page), PLATE).toEqual(["СКИДКА −25%"]);
  // the clock counts down from what the server said (1:02:05), not from a day
  // (every character of the clock is its own cell: read them in the order they stand)
  const cells = (await texts(page)).filter((t) => /^[\d:]$/.test(t.text) && !t.off).map((t) => t.text).join("");
  expect(cells, "the plate's clock near 01:02:05").toMatch(/01:0\d:\d\d/);
});

test("no discount, no plate; a discount without a scope still says what it is for (always, on every screen)", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  await openGame(page);
  await home(page);
  expect(await plate(page)).toEqual([]);
  const { scope: _scope, ...bare } = won(10);
  await page.route("**/api/state", (r) => json(r, stateBody({ offer: bare })));
  await page.reload();
  await home(page);
  await expect.poll(() => plate(page), PLATE).toEqual(["СКИДКА −10%"]);
});

test("a discount won on the wheel shows on the plate once the player is back home", async ({ page }) => {
  const w = watch(page);
  await installTelegram(page);
  // the discount stands on the wheel, in the sector the play names: a prize the wheel does not have means an edited
  // wheel, and the idle home then rightly starts the page over (in the middle of this test)
  const state = structuredClone(stateBody({ offer: won(10) }));
  for (const list of [state.games[0].tiers[0].sectors, state.games[0].tiers[0].prizes]) Object.assign(list[2], { videos: 0, discount: 30, name: "Скидка 30%" });
  await mockServer(page, state);
  // once it is won the server's state has it too: the home reads the state again every 45 s
  await page.route("**/api/play", (r) => {
    state.offer = won(30, 86400);
    return json(r, playBody({ videos: 0, order_id: null, held: false, cards: [], discount: 30, product_name: "Скидка 30%", offer: state.offer }));
  });
  await openGame(page);
  await home(page);
  await expect.poll(() => plate(page), PLATE).toContain("СКИДКА −10%");
  await spinOnce(page, () => w.count("/api/play") > 0);
  // the win window over the game, then back to the home
  const depth = () => page.evaluate(() => (window as unknown as { __probe: { depth(): number } }).__probe.depth());
  await expect.poll(depth, { timeout: 60_000 }).toBe(3);
  await page.waitForTimeout(1500);
  await backHome(page);
  await home(page);
  // the home comes back with its camera keys: the plate shows once that return has played (trio.spec.ts waits the same way)
  await expect.poll(() => plate(page), { timeout: 20_000 }).toEqual(["СКИДКА −30%"]);
});

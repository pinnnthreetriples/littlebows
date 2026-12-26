// The home's discount plate in the bot build: it shows the player's own discount from /api/state (its percent, its
// time, the title alone), none without one, and the one a play won once the player is home.
import { test, expect, type Page } from "@playwright/test";
import { backHome, home, installTelegram, json, mockServer, openGame, playBody, settle, spinOnce, stateBody, tapText, texts, tgCalls, watch } from "./tg";

/** a discount won in a game, as services/game_discount_offer.py sends it to the new game */
const won = (percent: number, left = 3600) => ({ percent, left, scope: "video", won: true, options: [], tip: null, videos_url: "" });
/** the plate's title, then its one line of what it is for */
const plate = async (page: Page) => {
  const all = (await texts(page)).filter((t) => /Скидка|покупк/.test(t.text) && !t.off).map((t) => t.text);
  return all.length > 1 ? [all[0], all.slice(1).join(" ")] : all;
};
/** The plate comes in after the home's first texts: on a slow runner it may not be there yet when they stand (CI 2026-12-22). */
const PLATE = { timeout: 20_000 };

test("the plate shows the server's discount: -25 % on one purchase of regular videos, its own time", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page, stateBody({ offer: won(25, 3725) }));
  await openGame(page);
  await home(page);
  await expect.poll(() => plate(page), PLATE).toEqual(["Скидка −25%"]);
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
  await expect.poll(() => plate(page), PLATE).toEqual(["Скидка −10%"]);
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
  await expect.poll(() => plate(page), PLATE).toContain("Скидка −10%");
  await spinOnce(page, () => w.count("/api/play") > 0);
  // the win window over the game, then back to the home
  const depth = () => page.evaluate(() => (window as unknown as { __probe: { depth(): number } }).__probe.depth());
  await expect.poll(depth, { timeout: 60_000 }).toBe(3);
  await page.waitForTimeout(1500);
  await backHome(page);
  await home(page);
  // the home comes back with its camera keys: the plate shows once that return has played (trio.spec.ts waits the same way)
  await expect.poll(() => plate(page), { timeout: 20_000 }).toEqual(["Скидка −30%"]);
});

test("«КУПИТЬ ВИДЕО» opens the bot on its videos and closes the game", async ({ page }) => {
  const url = "https://t.me/shop_test_bot?start=videos";
  await installTelegram(page);
  await mockServer(page, stateBody({ offer: { ...won(25), videos_url: url } }));
  await openGame(page);
  await home(page);
  await expect.poll(() => plate(page), PLATE).toEqual(["Скидка −25%"]);
  await tapText(page, /^Скидка −25%$/);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "Купить видео" && !t.off), PLATE).toBe(true);
  await tapText(page, /^Купить видео$/);
  const left = async () => (await tgCalls(page)).filter((c) => c[0] === "openTelegramLink" || c[0] === "close");
  await expect.poll(left, PLATE).toEqual([["openTelegramLink", url], ["close"]]);
});

test("a coupon won on the wheel: «КУПИТЬ» opens the bot on the payment of the picked count", async ({ page }) => {
  const w = watch(page), url = "https://t.me/shop_test_bot?start=videos", offer = { ...won(30, 86400), videos_url: url };
  await installTelegram(page);
  const state = structuredClone(stateBody());
  for (const list of [state.games[0].tiers[0].sectors, state.games[0].tiers[0].prizes]) Object.assign(list[2], { videos: 0, discount: 30, coupon: true, name: "Купон 30%" });
  await mockServer(page, state);
  await page.route("**/api/play", (r) => json(r, playBody({ videos: 0, order_id: null, held: false, cards: [], discount: 30, coupon: true, product_name: "Купон 30%", offer })));
  await openGame(page);
  await home(page);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "Купить" && !t.off), { timeout: 40_000 }).toBe(true);
  await page.waitForTimeout(1500);
  await tapText(page, /^10$/);
  await tapText(page, /^Купить$/);
  const left = async () => (await tgCalls(page)).filter((c) => c[0] === "openTelegramLink" || c[0] === "close");
  await expect.poll(left, PLATE).toEqual([["openTelegramLink", `${url}_10`], ["close"]]);
});

// the newbie's discount is the bigger one, so the server answers the coupon's play with the newbie's offer: the window counted
// the videos by its pack of tries (3 videos 75 → 38 instead of 240 → 120)
test("a coupon won with the newbie's bigger discount in hand: the window shows the videos' prices with that one", async ({ page }) => {
  const w = watch(page), offer = { percent: 50, left: 86400, scope: "video", video_stars: 80, videos_url: "" };
  await installTelegram(page);
  const state = structuredClone(stateBody({ offer }));
  for (const list of [state.games[0].tiers[0].sectors, state.games[0].tiers[0].prizes]) Object.assign(list[2], { videos: 0, discount: 30, coupon: true, name: "Купон 30%" });
  await mockServer(page, state);
  await page.route("**/api/play", (r) => json(r, playBody({ videos: 0, order_id: null, held: false, cards: [], discount: 30, coupon: true, product_name: "Купон 30%", offer })));
  await openGame(page);
  await home(page);
  await spinOnce(page, () => w.count("/api/play") > 0);
  const shown = async () => (await texts(page)).filter((t) => !t.off).map((t) => t.text);
  await expect.poll(shown, { timeout: 40_000 }).toEqual(expect.arrayContaining(["Цены с твоей −50%", "240", "120"]));
  await tapText(page, /^10$/);
  await expect.poll(shown, PLATE).toEqual(expect.arrayContaining(["800", "400"]));
});

// In a window with no height to spare the plate takes its room from the wheel (scenes/homeFit.ts): the wheel comes to its new size on the
// player's eyes, never in one frame (scenes/homeGlide.ts).
interface Box { x: number; y: number; w: number; h: number }
interface Rects { wheel: Box; cards: Box; plate: Box | null }
const LOW = { width: 384, height: 674 };
const rects = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook("homeRects")) as Promise<Rects>;

test("the discount's time runs out on the home: the wheel grows into the plate's room, frame by frame", async ({ page }) => {
  await page.setViewportSize(LOW);
  // the page's clock jumps when the test says so: on a slow machine a short discount ran out before the home had come
  await page.addInitScript(() => {
    const w = window as unknown as { __ahead: number }, now = performance.now.bind(performance);
    w.__ahead = 0;
    performance.now = () => now() + w.__ahead;
  });
  await installTelegram(page);
  await mockServer(page, stateBody({ offer: won(25) }));
  await openGame(page);
  await home(page);
  await expect.poll(async () => !!(await rects(page)).plate, PLATE).toBe(true);
  await settle(page);
  // the wheel's width in every frame from here until it has stood still for a while after it grew
  const seen = await page.evaluate(() => new Promise<number[]>((done) => {
    const hook = (window as unknown as { __probe: { hook(n: string): Rects } }).__probe.hook, out: number[] = [];
    let still = 0;
    const look = (): void => {
      const { w } = hook("homeRects").wheel;
      still = w === out[out.length - 1] ? still + 1 : 0;
      out.push(w);
      if (w > out[0] && still > 20) done(out);
      else requestAnimationFrame(look);
    };
    (window as unknown as { __ahead: number }).__ahead = 2 * 3600 * 1000;
    requestAnimationFrame(look);
  }));
  const first = seen[0], last = seen[seen.length - 1], grown = last - first;
  expect(grown, "the wheel is larger without the plate").toBeGreaterThan(40);
  expect(new Set(seen.filter((w) => w > first + 1 && w < last - 1).map((w) => Math.round(w))).size, "sizes on the way (a slow machine draws only a few)").toBeGreaterThan(0);
  const r = await rects(page);
  expect(r.cards.y - (r.wheel.y + r.wheel.h), "the cards are clear of the wheel").toBeGreaterThanOrEqual(12);
});

test("a coupon of «ДНИ ПОДРЯД» taken on the home: the plate has its place over the cards", async ({ page }) => {
  await page.setViewportSize(LOW);
  await installTelegram(page);
  await mockServer(page);
  await page.route("**/api/plays/last", (r) => json(r, playBody({ held: false, cards: [], offer: won(25), streak_days: 5, streak_gift: { kind: "coupon", amount: 25 } })));
  await openGame(page);
  await home(page);
  await tapText(page, /^Забрать$/, 60_000);
  await expect.poll(async () => !!(await rects(page)).plate, { timeout: 30_000 }).toBe(true);
  await settle(page);
  const { plate: p, cards, wheel } = await rects(page);
  expect(cards.y - (p!.y + p!.h), "the plate and the cards").toBeGreaterThanOrEqual(8);
  expect(p!.y - (wheel.y + wheel.h), "the wheel and the plate").toBeGreaterThanOrEqual(12);
});

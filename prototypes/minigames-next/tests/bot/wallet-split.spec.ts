// The two accounts of the stars (services/games/wallet.py): once bought (or given by the older rule) ones are only to play with, won and
// given ones are taken out or buy tries (shop-own.spec.ts). A play takes the first alone, a withdrawal the won ones alone. The answers of the actions tell the sum only
// (`stars_balance`), so the page splits it by the same rule: the state is not answered again after the action, and what
// the profile shows is the page's own split.
import { test, expect, type Page } from "@playwright/test";
import { TOPUP, backHome, go, home, installTelegram, json, mockServer, openGame, playBody, settle, spinOnce, stateBody, tapText, texts, watch, withdrawBody } from "./tg";

const PRICE = 25;
const shown = async (page: Page) => (await texts(page)).filter((t) => !t.off).map((t) => t.text.replace(/\s+/g, " "));
const has = (page: Page, re: RegExp, timeout = 20_000) => expect.poll(async () => (await shown(page)).some((t) => re.test(t)), { timeout, message: `a text ${re} on the stage` }).toBe(true);

/** The profile's card of the stars: the sum, the line of the stars only to play with (none: no line), and no
 *  chip «К выводу» with the same number again (owner 2026-12-25). */
async function split(page: Page, play: number, out: number): Promise<void> {
  await has(page, new RegExp(`^${play + out}$`));
  if (play) await has(page, new RegExp(`^только на попытки: ${play}\\b`));
  else expect((await shown(page)).filter((t) => /^только на попытки/.test(t))).toEqual([]);
  expect((await shown(page)).filter((t) => /^к выводу$/i.test(t))).toEqual([]);
}
const noMoreState = (page: Page) => page.route("**/api/state", (r) => r.abort("internetdisconnected"));

/** The game with no try left and nothing to win on the sector the play stops on, the profile's card looked at first. */
async function noTries(page: Page, wallet: { play: number; out: number }): Promise<void> {
  await installTelegram(page);
  const state = stateBody({ tries: 0, free: false, wallet }), tier = state.games[0].tiers[0];
  // the sector the play stops on (playBody's) is empty: the numbers are the spend's alone
  state.games[0].tiers = [{ ...tier, sectors: tier.sectors.map((x) => (x.index === 2 ? { ...x, videos: 0 } : x)) }];
  await mockServer(page, state);
  await page.route("**/api/play", async (r) => {
    await noMoreState(page);
    await json(r, playBody({ videos: 0, order_id: null, held: false, cards: [], product_name: "Пусто", price_cents: 0, free: false, tries: 0, stars_balance: wallet.play + wallet.out - PRICE }));
  });
  await openGame(page);
  await home(page);
  await go(page, "profile");
  await split(page, wallet.play, wallet.out);
  await backHome(page);
  await settle(page);
}

test("a spin for stars takes the ones to play with: the won ones are not touched", async ({ page }) => {
  const w = watch(page);
  await noTries(page, { play: 40, out: 600 });
  await spinOnce(page, () => w.count("/api/play") > 0);
  expect(w.of("/api/play")[0].body).toMatchObject({ pay: "stars", price: PRICE });
  await has(page, /^НЕ ПОВЕЗЛО$/, 60_000); // the whole turn of the wheel: about 20 s where the drawing is slow (CI)
  await backHome(page);
  await go(page, "profile");
  await split(page, 15, 600);
});

test("won stars buy no spin, however many: the window of tries comes and nothing is asked", async ({ page }) => {
  const w = watch(page);
  await noTries(page, { play: 10, out: 600 });
  await page.mouse.click(195, 376);
  await has(page, /^Оплатить$/i); // the title is on the home's ticket too
  expect(w.count("/api/play")).toBe(0);
});

test("a withdrawal takes the won stars, the ones to play with stay", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page, stateBody({ wallet: { play: 40, out: 600 }, withdraw: withdrawBody({ state: "ready", available: 600 }) }));
  await page.route("**/api/withdraw", async (r) => {
    await noMoreState(page);
    await json(r, { amount: 600, stars_balance: 40, withdraw: withdrawBody() });
  });
  await openGame(page);
  await home(page);
  await go(page, "profile");
  await split(page, 40, 600);
  await tapText(page, /^ВЫВОД ЗВЁЗД$/);
  await has(page, /^Вывести 600/);
  await settle(page);
  await tapText(page, /^Вывести 600/);
  await has(page, /^ЗАЯВКА ПРИНЯТА$/);
  await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
  await expect.poll(async () => (await shown(page)).includes("ЗАЯВКА ПРИНЯТА"), { timeout: 15_000 }).toBe(false);
  await split(page, 40, 0);
});

test("while the top-up is open the button sells stars: the chip «К выводу» says how many can be taken out and leads there", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page, stateBody({ topup: TOPUP, wallet: { play: 40, out: 600 } }));
  await openGame(page);
  await home(page);
  await go(page, "profile");
  await has(page, /^ПОПОЛНИТЬ$/);
  await has(page, /^640$/);
  await has(page, /^600$/);
  await tapText(page, /^к выводу$/i);
  await has(page, /^ВЫВОД ЗВЁЗД$/);
});

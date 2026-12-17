// The first-visit tutorial in the bot's build (src/ui/intro): a newcomer (no plays, no keys, an empty history) sees its first
// step; a player with plays does not; once closed it does not come back after a reload. Every other bot test opens the game
// as someone who has seen it (tests/bot/tg.ts, `intro`).
import { test, expect } from "@playwright/test";
import { HASH, home, installTelegram, json, mockServer, openGame, stateBody, texts } from "./tg";

const WELCOME = /^ДОБРО ПОЖАЛОВАТЬ$/;
const seen = async (page: import("@playwright/test").Page, re: RegExp) => (await texts(page)).some((t) => re.test(t.text));
const flag = (page: import("@playwright/test").Page) => page.evaluate(() => localStorage.getItem("lbIntro.done"));

test("a newcomer sees step 1; Back closes it, sets the flag, and a reload shows nothing", async ({ page }) => {
  await installTelegram(page, { intro: true });
  await mockServer(page, stateBody({ keys: 0 }));
  await openGame(page);
  await home(page);
  await expect.poll(() => seen(page, WELCOME), { timeout: 30_000 }).toBe(true);
  // the welcome has no «skip» link (owner 2026-12-17): Telegram's Back closes it
  expect(await seen(page, /^Пропустить$/)).toBe(false);
  await page.goBack();
  await expect.poll(() => seen(page, WELCOME), { timeout: 10_000 }).toBe(false);
  expect(await flag(page)).toBe("1");
  await page.reload();
  await home(page);
  // measures that nothing opens: past the tutorial's delay after the home
  await page.waitForTimeout(5_000);
  expect(await seen(page, WELCOME)).toBe(false);
});

test("a player with a play in the last day does not see it", async ({ page }) => {
  await installTelegram(page, { intro: true });
  await mockServer(page, stateBody({ keys: 0 }));
  await page.route("**/api/plays/last", (r) => json(r, { play_id: 5, prize_id: 1, order_id: 1, videos: 0, won_tries: 1, discount: 0, product_name: "", price_cents: 0, free: false, tries: 3, rarity: 0, sector: 1, stars_balance: 30, held: false }));
  await openGame(page);
  await home(page);
  await page.waitForTimeout(5_000);
  expect(await seen(page, WELCOME)).toBe(false);
  expect(await flag(page)).toBeNull();
});

test("a player with an old history entry (a top-up) does not see it", async ({ page }) => {
  await installTelegram(page, { intro: true });
  await mockServer(page, stateBody({ keys: 0 }));
  await page.route("**/api/wallet/history**", (r) => json(r, { items: [{ id: 1, kind: "topup", amount: 100, at: "2026-01-01T10:00:00Z" }], next: null }));
  await openGame(page);
  await home(page);
  await page.waitForTimeout(5_000);
  expect(await seen(page, WELCOME)).toBe(false);
});

test("a player who has the flag in Telegram's CloudStorage does not see it", async ({ page }) => {
  await installTelegram(page, { intro: true });
  await page.addInitScript(() => {
    const w = window as unknown as { Telegram: { WebApp: Record<string, unknown> } };
    w.Telegram.WebApp.CloudStorage = { getItem: (_k: string, cb: (e: unknown, v?: string) => void) => cb(null, "1"), setItem: (_k: string, _v: string, cb?: () => void) => cb?.() };
  });
  await mockServer(page, stateBody({ keys: 0 }));
  await openGame(page);
  await home(page);
  await page.waitForTimeout(5_000);
  expect(await seen(page, WELCOME)).toBe(false);
});

test("the owner's check button (?intro=1) shows it to a player with plays, once per device", async ({ page }) => {
  await installTelegram(page, { intro: true });
  await mockServer(page, stateBody({ keys: 0 }));
  await page.route("**/api/plays/last", (r) => json(r, { play_id: 5, prize_id: 1, order_id: 1, videos: 0, won_tries: 1, discount: 0, product_name: "", price_cents: 0, free: false, tries: 3, rarity: 0, sector: 1, stars_balance: 30, held: false }));
  await page.goto(`next/?intro=1${HASH}`);
  await home(page);
  await expect.poll(() => seen(page, WELCOME), { timeout: 30_000 }).toBe(true);
  // the welcome has no «skip» link (owner 2026-12-17): Telegram's Back closes it
  expect(await seen(page, /^Пропустить$/)).toBe(false);
  await page.goBack();
  await expect.poll(() => flag(page), { timeout: 10_000 }).toBe("1");
  await page.reload();
  await home(page);
  await page.waitForTimeout(5_000);
  expect(await seen(page, WELCOME)).toBe(false);
});

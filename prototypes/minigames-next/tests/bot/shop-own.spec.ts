// «ПОПЫТКИ» paid with the player's own stars of the game (owner 2026-12-24: the days in a row give stars, tries are bought with them):
// the row «МОИ ЗВЁЗДЫ» is there only while the stars to play with cover the pack, nothing goes to Telegram; and the shop opened again
// while it still closes (docs/CODE-RULES.md, rule 7).
import { test, expect, type Page } from "@playwright/test";
import { errors, home, installTelegram, json, mockServer, openGame, settle, stateBody, tapText, texts, tgCalls, watch } from "./tg";

const BUY = "/api/tries/buy", MINE = /^МОИ ЗВЁЗДЫ$/, STARS = /^ЗВЁЗДАМИ$/, ONE = /^×\s?1$/, TEN = /^×\s?10$/, HUNDRED = /^×\s?100$/;
const seen = async (page: Page, re: RegExp) => (await texts(page)).some((t) => !t.off && re.test(t.text.replace(/\s+/g, " ").trim()));
const comes = (page: Page, re: RegExp) => expect.poll(() => seen(page, re), { timeout: 20_000, message: `${re} on the screen` }).toBe(true);

type Wallet = { play: number; out: number };
async function shop(page: Page, wallet: Wallet) {
  const w = watch(page);
  await installTelegram(page);
  const state = stateBody({ tries: 2, free: false, wallet });
  await mockServer(page, state);
  await openGame(page);
  await home(page);
  await page.mouse.click(367, 37);
  await comes(page, HUNDRED);
  await settle(page);
  return { w, state };
}

test("«МОИ ЗВЁЗДЫ» buys the pack at once: the pack's own price is sent, no invoice is opened, the tries come", async ({ page }) => {
  const { w, state } = await shop(page, { play: 230, out: 600 });
  await page.route(`**${BUY}`, (r) => {
    Object.assign(state, { stars: 610, wallet: { play: 10, out: 600 } });
    state.tries.balance = 12;
    return json(r, { url: "", method: "wallet" });
  });
  await tapText(page, TEN);
  await comes(page, MINE);
  expect(await seen(page, STARS), "Telegram's stars stay a way to pay").toBe(true);
  await settle(page);
  await tapText(page, MINE);
  await expect.poll(() => w.count(BUY)).toBe(1);
  expect(w.of(BUY)[0].body).toMatchObject({ count: 10, method: "wallet", price: 220 });
  await expect.poll(() => seen(page, HUNDRED), { timeout: 20_000, message: "the shop closes" }).toBe(false);
  await comes(page, /^12$/);
  expect(JSON.stringify(await tgCalls(page))).not.toContain("invoice");
});

test("a discount of the player's is Telegram's price: his own stars pay the pack's", async ({ page }) => {
  const w = watch(page);
  await installTelegram(page);
  const packs = stateBody().tries.packs.map((p) => ({ ...p, stars: Math.round(p.stars / 2) }));
  await mockServer(page, stateBody({ tries: 2, packs, wallet: { play: 25, out: 0 } }));
  await page.route(`**${BUY}`, (r) => json(r, { url: "", method: "wallet" }));
  await openGame(page);
  await home(page);
  await page.mouse.click(367, 37);
  await comes(page, HUNDRED);
  await settle(page);
  await tapText(page, ONE);
  await comes(page, MINE);
  await settle(page);
  await tapText(page, MINE);
  await expect.poll(() => w.count(BUY)).toBe(1);
  expect(w.of(BUY)[0].body).toMatchObject({ count: 1, method: "wallet", price: 25 });
});

test("won stars and too few of the others are no way to pay: the only one left is taken at once", async ({ page }) => {
  const { w } = await shop(page, { play: 219, out: 5000 });
  await page.route(`**${BUY}`, (r) => json(r, { url: "https://t.me/$own", id: 1, method: "stars" }));
  await tapText(page, TEN);
  await expect.poll(() => w.count(BUY)).toBe(1);
  expect(w.of(BUY)[0].body).toMatchObject({ count: 10, method: "stars", price: 220 });
  expect(await seen(page, MINE)).toBe(false);
});

test("the shop opened again while it closes stands whole, and sells", async ({ page }) => {
  const errs = errors(page), { w } = await shop(page, { play: 0, out: 0 });
  await page.route(`**${BUY}`, (r) => json(r, { url: "https://t.me/$own", id: 1, method: "stars" }));
  await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
  await page.waitForTimeout(60);
  await page.mouse.click(367, 37);
  await page.waitForTimeout(1500);
  await settle(page);
  for (const n of [1, 5, 10, 25, 50, 100]) expect(await seen(page, new RegExp(`^×\\s?${n}$`)), `the pack of ${n}`).toBe(true);
  await tapText(page, TEN);
  await expect.poll(() => w.count(BUY)).toBe(1);
  expect(errs).toEqual([]);
});

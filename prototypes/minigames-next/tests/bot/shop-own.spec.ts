// «ПОПЫТКИ» paid from the player's account (owner 2026-12-26: the stars he wins he may spend in the shop): three ways to pay in one order, a page
// that asks once more before his stars go, nothing sent to Telegram, an answer lost on the way never paid for twice, a refusal said in the shop
// with the numbers of now; and a withdrawal that asks for a purchase with money has no such row.
import { test, expect, type Page } from "@playwright/test";
import { RETRY_DELAYS_MS } from "../../src/services/retry";
import { home, installTelegram, json, mockServer, openGame, settle, stateBody, tapText, texts, watch, withdrawBody } from "./tg";
import { beside, BUY, comes, CRYPTO, goes, HUNDRED, invoices, LEFT, ONE, OWN, PRICE, returned, seen, shop, sold, STARS, SURE, TEN, toSure, type State } from "./shop";

test("«СО СЧЁТА» buys the pack after one more question: the pack's own price is sent, no invoice is opened, the tries come", async ({ page }) => {
  const { w, state } = await shop(page, { play: 30, out: 600 });
  await page.route(`**${BUY}`, (r) => {
    sold(state, 10, PRICE);
    return json(r, { url: "", method: "wallet" });
  });
  await toSure(page);
  expect(w.count(BUY), "the row alone buys nothing").toBe(0);
  expect(await beside(page, /^Спишем$/)).toEqual(["220 ★"]);
  expect(await beside(page, LEFT)).toEqual(["410 ★"]);
  await tapText(page, SURE);
  await expect.poll(() => w.count(BUY)).toBe(1);
  expect(w.of(BUY)[0].body).toMatchObject({ count: 10, method: "wallet", price: PRICE, request_id: expect.stringMatching(/^[\w-]{8,64}$/) });
  await goes(page, HUNDRED);
  await comes(page, /^12$/);
  await comes(page, /^410$/);
  expect(await invoices(page)).toEqual([]);
});

test("the ways to pay stand in one order, each with the stars it takes; crypto names no sum", async ({ page }) => {
  await shop(page, { play: 0, out: 600 });
  await tapText(page, TEN);
  await comes(page, OWN);
  await settle(page);
  const all = (await texts(page)).filter((t) => !t.off), y = (re: RegExp) => all.find((t) => re.test(t.text.replace(/\s+/g, " ")))!.y;
  expect(y(OWN), "the account, then crypto").toBeLessThan(y(CRYPTO));
  expect(y(CRYPTO), "then Telegram's stars").toBeLessThan(y(STARS));
  expect(await beside(page, OWN)).toEqual(["220"]);
  expect(await beside(page, STARS)).toEqual(["220"]);
  expect(await beside(page, CRYPTO)).toEqual([]);
});

test("too few stars: the row says how many are missing, a tap on it buys nothing and asks nothing", async ({ page }) => {
  const { w } = await shop(page, { play: 0, out: 219 });
  await tapText(page, TEN);
  await comes(page, /^не хватает 1 ★$/);
  await settle(page);
  await tapText(page, OWN);
  await page.waitForTimeout(800);
  expect(await seen(page, LEFT)).toBe(false);
  expect(await seen(page, STARS), "the ways to pay still stand").toBe(true);
  expect(w.count(BUY)).toBe(0);
});

test("the account is the only way that is on: it asks as ever; with the switch off too the packs take no tap", async ({ page }) => {
  const { w, state } = await shop(page, { play: 0, out: 600 }, { methods: [] });
  await toSure(page);
  expect(await seen(page, STARS)).toBe(false);
  state.tries.account = false;
  await returned(page);
  await goes(page, LEFT);
  await comes(page, HUNDRED);
  await settle(page);
  await tapText(page, TEN);
  await page.waitForTimeout(800);
  expect(await seen(page, OWN)).toBe(false);
  expect(w.count(BUY)).toBe(0);
});

test("the switch is off: no such row, the only way left is taken at once", async ({ page }) => {
  const { w } = await shop(page, { play: 0, out: 5000 }, { account: false, methods: ["stars"] });
  await page.route(`**${BUY}`, (r) => json(r, { url: "https://t.me/$own", id: 1, method: "stars" }));
  await tapText(page, TEN);
  await expect.poll(() => w.count(BUY)).toBe(1);
  expect(w.of(BUY)[0].body).toMatchObject({ count: 10, method: "stars", price: PRICE });
  expect(await seen(page, OWN)).toBe(false);
});

for (const [error, words, change] of [
  ["price_changed", "Цена изменилась.", (s: State) => void (s.tries.packs = s.tries.packs.map((p) => (p.count === 10 ? { ...p, stars: 300, wallet_stars: 300 } : p)))],
  ["no_stars", "Не хватает звёзд.", (s: State) => void Object.assign(s, { stars: 40, wallet: { play: 0, out: 40 } })],
  ["account_off", "Оплата со счёта сейчас закрыта.", (s: State) => void (s.tries.account = false)],
] as const)
  test(`the server refuses with ${error}: said in the shop, and the next tap has the numbers of now`, async ({ page }) => {
    const { w, state } = await shop(page, { play: 0, out: 600 });
    await page.route(`**${BUY}`, (r) => {
      change(state);
      return json(r, { error, message: words }, error === "no_stars" ? 400 : 409);
    });
    await toSure(page);
    await tapText(page, SURE);
    await comes(page, new RegExp(words));
    await comes(page, HUNDRED);
    expect(await seen(page, /^2$/), "no tries came").toBe(true);
    await settle(page);
    await tapText(page, TEN);
    await comes(page, STARS);
    await settle(page);
    if (error === "price_changed") expect(await beside(page, OWN)).toEqual(["300"]);
    if (error === "no_stars") expect(await seen(page, /^не хватает 180 ★$/)).toBe(true);
    if (error === "account_off") expect(await seen(page, OWN)).toBe(false);
    expect(w.count(BUY), "a refusal is not asked again").toBe(1);
  });

/** the answers one asking waits for */
const LOST = RETRY_DELAYS_MS.length + 1;
/** a server that charges a request once, whatever became of its answer; `lost`: this answer never comes back */
async function charging(page: Page, state: State, lost: (asks: number) => boolean) {
  const paid = new Set<string>();
  let asks = 0;
  await page.route(`**${BUY}`, (r) => {
    const { request_id, price, count: n } = r.request().postDataJSON() as { request_id: string; price: number; count: number };
    if (!paid.has(request_id)) {
      paid.add(request_id);
      sold(state, n, price);
    }
    return lost(++asks) ? r.abort("connectionreset") : json(r, { url: "", method: "wallet" });
  });
  return paid;
}

test("the answers to «СО СЧЁТА» are lost: the page asks again by itself with the same request, paid once", async ({ page }) => {
  const { w, state } = await shop(page, { play: 0, out: 500 }), paid = await charging(page, state, (n) => n <= LOST);
  await toSure(page);
  await tapText(page, SURE);
  await goes(page, HUNDRED);
  await comes(page, /^12$/);
  expect(w.count(BUY)).toBe(LOST + 1);
  expect(paid.size).toBe(1);
  expect(state.stars).toBe(280);
});

test("the connection is gone with the answer: the next tap sends the same request, paid once", async ({ page }) => {
  let away = true;
  const { state } = await shop(page, { play: 0, out: 500 }), paid = await charging(page, state, () => away);
  await page.route("**/api/state", (r) => (away && paid.size > 0 ? r.abort("internetdisconnected") : json(r, state)));
  await toSure(page);
  await tapText(page, SURE);
  await comes(page, /нет связи/i); // said in the shop, over its packs
  expect(paid.size, "the server has it all the same").toBe(1);
  await settle(page);
  away = false;
  await toSure(page);
  await tapText(page, SURE);
  await goes(page, HUNDRED);
  expect(paid.size).toBe(1);
  expect(state.stars).toBe(280);
  expect(state.tries.balance).toBe(12);
});

test("a withdrawal that asks for a purchase: its shop takes money only, the player's own stars are no way to pay", async ({ page }) => {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ tries: 0, account: true, wallet: { play: 0, out: 5600 }, withdraw: withdrawBody({ state: "ready", available: 5600, wager_left: 40 }) }));
  await page.route(`**${BUY}`, (r) => json(r, { url: "https://t.me/$own", id: 1, method: "stars" }));
  await openGame(page);
  await home(page);
  await tapText(page, /^5 600$/);
  await tapText(page, /^Купить попытки$/);
  await tapText(page, TEN);
  await expect.poll(() => w.count(BUY)).toBe(1);
  expect(w.of(BUY)[0].body).toMatchObject({ count: 10, method: "stars" });
  expect(await seen(page, OWN)).toBe(false);
});

test("a discount of the player's is Telegram's price: the account pays the pack's, and says so", async ({ page }) => {
  const packs = stateBody().tries.packs.map((p) => ({ ...p, stars: Math.round(p.stars / 2) }));
  const { w } = await shop(page, { play: 0, out: 25 }, { packs });
  await page.route(`**${BUY}`, (r) => json(r, { url: "", method: "wallet" }));
  await tapText(page, ONE);
  await comes(page, OWN);
  await settle(page);
  expect(await beside(page, STARS)).toEqual(["13"]);
  expect(await beside(page, OWN)).toEqual(["25"]);
  await tapText(page, OWN);
  await comes(page, /^Скидка и промокод со счёта не действуют\.$/);
  expect(await beside(page, LEFT)).toEqual(["0 ★"]);
  await settle(page);
  await tapText(page, SURE);
  await expect.poll(() => w.count(BUY)).toBe(1);
  expect(w.of(BUY)[0].body).toMatchObject({ count: 1, method: "wallet", price: 25 });
});

test("«НЕТ ПОПЫТОК» asks how to pay too, in the same order, and the account buys there", async ({ page }) => {
  const w = watch(page);
  await installTelegram(page);
  const state = stateBody({ tries: 0, free: false, account: true, wallet: { play: 0, out: 600 } });
  await mockServer(page, state);
  await page.route(`**${BUY}`, (r) => {
    sold(state, 5, 115);
    return json(r, { url: "", method: "wallet" });
  });
  await openGame(page);
  await home(page);
  await page.mouse.click(195, 376);
  await comes(page, /^5 попыток$/i);
  await settle(page);
  await tapText(page, /^Оплатить$/i);
  await comes(page, OWN);
  await comes(page, STARS);
  await settle(page);
  await tapText(page, OWN);
  await comes(page, LEFT);
  await settle(page);
  await tapText(page, SURE);
  await expect.poll(() => w.count(BUY)).toBe(1);
  expect(w.of(BUY)[0].body).toMatchObject({ count: 5, method: "wallet", price: 115 });
  await goes(page, /^5 попыток$/i);
  expect(await invoices(page)).toEqual([]);
});

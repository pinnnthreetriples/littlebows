// «ПОПЫТКИ» paid with the player's own stars of the game (owner 2026-12-24: the days in a row give stars, tries are bought with them):
// the row «МОИ ЗВЁЗДЫ» is there only while the stars to play with cover the pack, nothing goes to Telegram, an answer lost on the way is
// never paid for twice, and a withdrawal that asks for a purchase with money has no such row; and the shop opened by quick taps, on a slow
// network, and again while it still closes (docs/CODE-RULES.md, rule 7).
import { test, expect, type Page } from "@playwright/test";
import { RETRY_DELAYS_MS } from "../../src/services/retry";
import { errors, home, homeAtRest, installTelegram, json, mockServer, openGame, settle, stateBody, tapText, texts, tgCalls, watch, withdrawBody } from "./tg";

const BUY = "/api/tries/buy", MINE = /^МОИ ЗВЁЗДЫ$/, STARS = /^ЗВЁЗДАМИ$/, ONE = /^×\s?1$/, TEN = /^×\s?10$/, HUNDRED = /^×\s?100$/;
const seen = async (page: Page, re: RegExp) => (await texts(page)).some((t) => !t.off && re.test(t.text.replace(/\s+/g, " ").trim()));
const comes = (page: Page, re: RegExp) => expect.poll(() => seen(page, re), { timeout: 20_000, message: `${re} on the screen` }).toBe(true);

const back = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
const invoices = async (page: Page) => (await tgCalls(page)).filter(([name]) => name === "openInvoice");
type Node = { label?: string; children?: Node[] };
/** how many containers with this label stand on the stage */
const count = (page: Page, label: string) => page.evaluate((label) => {
  const seek = (n: Node): number => (n.label === label ? 1 : 0) + (n.children ?? []).reduce((a, k) => a + seek(k), 0);
  return seek((window as unknown as { __probe: { stage(): Node } }).__probe.stage());
}, label);

type Wallet = { play: number; out: number };
async function shop(page: Page, wallet: Wallet, methods = ["stars"]) {
  const w = watch(page);
  await installTelegram(page);
  const state = stateBody({ tries: 2, free: false, wallet });
  state.tries.methods = methods;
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
  expect(w.of(BUY)[0].body).toMatchObject({ count: 10, method: "wallet", price: 220, request_id: expect.stringMatching(/^[\w-]{8,64}$/) });
  await expect.poll(() => seen(page, HUNDRED), { timeout: 20_000, message: "the shop closes" }).toBe(false);
  await comes(page, /^12$/);
  expect(await invoices(page)).toEqual([]);
});

test("the pay window says what each way takes: the game's stars, Telegram's stars, dollars", async ({ page }) => {
  await shop(page, { play: 230, out: 0 }, ["stars", "cryptobot"]);
  await tapText(page, TEN);
  await comes(page, MINE);
  await settle(page);
  const all = (await texts(page)).filter((t) => !t.off).map((t) => ({ y: t.y + t.h / 2, x: t.x, text: t.text.replace(/\s+/g, " ").trim() }));
  const beside = (word: RegExp) => {
    const at = all.find((t) => word.test(t.text))!;
    return all.filter((t) => t.x > at.x && Math.abs(t.y - at.y) < 16 && /\d/.test(t.text)).map((t) => t.text);
  };
  expect(beside(MINE)).toEqual(["220"]);
  expect(beside(STARS)).toEqual(["220"]);
  expect(beside(/^КРИПТО$/)).toEqual(["4,40 $"]);
});

/** the answers one asking waits for */
const LOST = RETRY_DELAYS_MS.length + 1;
/** a server that charges a request once, whatever became of its answer; `lost`: this answer never comes back */
async function charging(page: Page, state: ReturnType<typeof stateBody>, lost: (asks: number) => boolean) {
  const paid = new Set<string>();
  let asks = 0;
  await page.route(`**${BUY}`, (r) => {
    const { request_id, price, count: n } = r.request().postDataJSON() as { request_id: string; price: number; count: number };
    if (!paid.has(request_id)) {
      paid.add(request_id);
      state.wallet.play -= price;
      state.stars -= price;
      state.tries.balance += n;
    }
    return lost(++asks) ? r.abort("connectionreset") : json(r, { url: "", method: "wallet" });
  });
  return paid;
}

test("the answers to «МОИ ЗВЁЗДЫ» are lost: the page asks again by itself with the same request, paid once", async ({ page }) => {
  const { w, state } = await shop(page, { play: 500, out: 0 }), paid = await charging(page, state, (n) => n <= LOST);
  await tapText(page, TEN);
  await comes(page, MINE);
  await settle(page);
  await tapText(page, MINE);
  await expect.poll(() => seen(page, HUNDRED), { timeout: 20_000, message: "the shop closes" }).toBe(false);
  await comes(page, /^12$/);
  expect(w.count(BUY)).toBe(LOST + 1);
  expect(paid.size).toBe(1);
  expect(state.wallet.play).toBe(280);
});

test("the connection is gone with the answer: the next tap sends the same request, paid once", async ({ page }) => {
  let away = true;
  const { state } = await shop(page, { play: 500, out: 0 }), paid = await charging(page, state, () => away);
  await page.route("**/api/state", (r) => (away && paid.size > 0 ? r.abort("internetdisconnected") : json(r, state)));
  await tapText(page, TEN);
  await comes(page, MINE);
  await settle(page);
  await tapText(page, MINE);
  await comes(page, /нет связи/i); // said in the shop, over its packs
  expect(paid.size, "the server has it all the same").toBe(1);
  await settle(page);
  away = false;
  await tapText(page, TEN);
  await comes(page, MINE);
  await settle(page);
  await tapText(page, MINE);
  await expect.poll(() => seen(page, HUNDRED), { timeout: 20_000, message: "the shop closes" }).toBe(false);
  expect(paid.size).toBe(1);
  expect(state.wallet.play).toBe(280);
  expect(state.tries.balance).toBe(12);
});

test("a withdrawal that asks for a purchase: its shop takes money only, the player's own stars are no way to pay", async ({ page }) => {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ tries: 0, wallet: { play: 5000, out: 600 }, withdraw: withdrawBody({ state: "ready", available: 600, need_deposit: true }) }));
  await page.route(`**${BUY}`, (r) => json(r, { url: "https://t.me/$own", id: 1, method: "stars" }));
  await openGame(page);
  await home(page);
  await tapText(page, /^5 600$/);
  await tapText(page, /^КУПИТЬ ПОПЫТКИ$/);
  await tapText(page, TEN);
  await expect.poll(() => w.count(BUY)).toBe(1);
  expect(w.of(BUY)[0].body).toMatchObject({ count: 10, method: "stars" });
  expect(await seen(page, MINE)).toBe(false);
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

test("several taps while the shop's pictures are on their way open one shop", async ({ page }) => {
  const errs = errors(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ tries: 2, free: false }));
  let free!: () => void;
  const held = new Promise<void>((r) => (free = r));
  await page.route(/\/assets\/shop\/|\/assets\/shop-[^/]*\.(webp|png|avif|json)/, async (r) => {
    await held;
    await r.continue();
  });
  await openGame(page);
  await home(page);
  for (let i = 0; i < 4; i++) {
    await page.mouse.click(367, 37);
    await page.waitForTimeout(250);
  }
  expect(await count(page, "sheet"), "its pictures are not here yet").toBe(0);
  free();
  await comes(page, HUNDRED);
  await settle(page);
  expect(await count(page, "sheet")).toBe(1);
  await back(page);
  await expect.poll(() => count(page, "sheet"), { timeout: 10_000 }).toBe(0);
  await page.waitForTimeout(500);
  expect(await seen(page, HUNDRED), "no other shop stood under it").toBe(false);
  expect(errs).toEqual([]);
});

/** both windows of the wallet: the chip that opens it, and a line only it has */
const WINDOWS = [["the shop", 367, HUNDRED], ["the withdrawal", 195, /^НАКОПЛЕНО$/]] as const;
for (const [name, x, line] of WINDOWS)
  test(`${name} opened again 0, 50, 150 and 300 ms after it began to close stands whole each time`, async ({ page }) => {
    const errs = errors(page);
    await installTelegram(page);
    await mockServer(page, stateBody({ tries: 2, free: false, wallet: { play: 0, out: 600 }, withdraw: withdrawBody({ state: "run", left: 12 * 86400, min: 500 }) }));
    await openGame(page);
    await homeAtRest(page);
    await page.mouse.click(x, 37);
    await comes(page, line);
    await settle(page);
    const whole = (await texts(page)).filter((t) => !t.off).length;
    for (const ms of [0, 50, 150, 300]) {
      await back(page);
      if (ms) await page.waitForTimeout(ms);
      await page.mouse.click(x, 37);
      await page.waitForTimeout(900);
      await comes(page, line);
      await settle(page);
      expect(await count(page, "sheet"), `one window, ${ms} ms after`).toBe(1);
      expect((await texts(page)).filter((t) => !t.off).length, `all its lines, ${ms} ms after`).toBe(whole);
    }
    expect(errs).toEqual([]);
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

// Too few stars at the chests: the top-up sheet, and the purchase goes on by itself once the paid stars show in the wallet.
// The server shows them late (the first read of the state after the payment is still the old one), as it does for real: the
// demo gives them at once and hid that the page asked the wallet once, too early, and gave the purchase up.
import { test, expect, type Page } from "@playwright/test";
import sharp from "sharp";
import { peekLook } from "../../src/design/parts/peek";
import { INVOICE_URL, home, installTelegram, json, mockServer, openGame, playBody, spinOnce, stateBody, tapText, texts, watch, type InvoiceOutcome } from "./tg";

const NO_STARS = { error: "no_stars", message: "Не хватает звёзд. Пополните счёт." };
const SALE = { percent: 20, price: 80, unit: 64, state: "held", chest: null, bought: 0, taken: [], count: 3, peeks: ["", "", ""] };
const hook = <T,>(page: Page, name: string) => page.evaluate((n) => (window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook(n), name) as Promise<T | undefined>;
const bought = async (page: Page) => (await hook<{ bought: number }>(page, "sale"))?.bought;

/** The server with `had` stars; a top-up adds 250 to it, which the page reads from the second look on (`hold`: not yet). */
async function server(page: Page, invoice: InvoiceOutcome, method: "stars" | "cryptobot" = "stars") {
  const w = watch(page), at = { paid: false, looks: 0, hold: false, had: 30 };
  const state = (stars: number) => {
    const s = stateBody({ stars, sapper: true });
    s.tries.methods = [method];
    const tier = s.games[0].tiers[0];
    s.games[0].tiers = [{ ...tier, sectors: tier.sectors.map((x) => (x.index === 2 ? { ...x, videos: 0, discount: 20 } : x)) }];
    return s;
  };
  await installTelegram(page, { invoice });
  await mockServer(page, state(30));
  await page.route("**/api/state", (r) => json(r, state(at.paid && !at.hold && ++at.looks > 1 ? at.had + 250 : at.had)));
  await page.route("**/api/wallet/topup", (r) => ((at.paid = invoice !== "cancelled"), json(r, { url: INVOICE_URL })));
  return { w, at };
}

/** The sale's rules on that server: a purchase it has no stars for is refused. */
async function saleServer(page: Page, invoice: InvoiceOutcome, method: "stars" | "cryptobot" = "stars") {
  const s = await server(page, invoice, method);
  let taken: number[] = [];
  await page.route("**/api/play", (r) => json(r, playBody({ videos: 0, discount: 20, coupon: false, held: false, cards: undefined, product_name: "", sale: SALE })));
  await page.route("**/api/play/sale", (r) => {
    const { action, chest } = r.request().postDataJSON() as { action: string; chest: number | null };
    if (action === "skip") return json(r, { ...SALE, state: "done", bought: taken.length, taken });
    const more = action === "one" ? [chest!] : [0, 1, 2].filter((i) => !taken.includes(i)), stars = s.at.had + (s.at.paid ? 250 : 0);
    if (stars < SALE.unit * more.length) return json(r, NO_STARS, 400);
    s.at.had -= SALE.unit * more.length;
    taken = [...taken, ...more].sort();
    return json(r, { ...SALE, state: taken.length === 3 ? "done" : "rest", chest, bought: taken.length, taken, stars_balance: stars - SALE.unit * more.length });
  });
  return s;
}
const saleOpen = (page: Page) => expect.poll(async () => !!(await hook(page, "sale")), { timeout: 30_000 }).toBe(true);
async function toSale(page: Page, invoice: InvoiceOutcome, method: "stars" | "cryptobot" = "stars", had = 30) {
  const s = await saleServer(page, invoice, method);
  s.at.had = had;
  await openGame(page);
  await home(page);
  await spinOnce(page, () => s.w.count("/api/play") > 0);
  await tapText(page, /^ОТКРЫТЬ СУНДУКИ$/, 60_000);
  await saleOpen(page);
  return s;
}
/** «ЗАБРАТЬ ВСЕ 3», the payment, and the sheet gone while the server still shows no stars: the chests wait. */
async function toWaiting(page: Page, invoice: InvoiceOutcome = "paid") {
  const s = await toSale(page, invoice);
  s.at.hold = true;
  await tapText(page, /^ЗАБРАТЬ ВСЕ 3$/);
  await tapText(page, /^ОПЛАТИТЬ$/);
  await expect.poll(() => s.w.count("/api/wallet/topup"), { timeout: 10_000 }).toBe(1);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "ПОПОЛНИТЬ"), { timeout: 10_000 }).toBe(false);
  return s;
}
type SaleHook = { asking: boolean; cross: { x: number; y: number }; tags: { x: number; y: number }[] };
const cross = async (page: Page) => {
  const c = (await hook<SaleHook>(page, "sale"))!.cross;
  await page.mouse.click(c.x, c.y);
};
/** the stars show at last: the wallet's next read has them */
async function release(page: Page, s: Awaited<ReturnType<typeof toSale>>): Promise<void> {
  s.at.looks = 1;
  s.at.hold = false;
  const before = s.w.count("/api/state");
  await expect.poll(() => s.w.count("/api/state"), { timeout: 10_000 }).toBeGreaterThan(before);
  await page.waitForTimeout(500);
}
const asked = (w: ReturnType<typeof watch>) => w.of("/api/play/sale").map((h) => [h.body?.action, h.body?.chest]);

test("«ЗАБРАТЬ ВСЕ 3» with too few stars: paid, the three are bought with no second tap", async ({ page }) => {
  const { w } = await toSale(page, "paid");
  await tapText(page, /^ЗАБРАТЬ ВСЕ 3$/);
  await tapText(page, /^ОПЛАТИТЬ$/);
  await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(3);
  expect(asked(w), "the refused request and the one after the stars").toEqual([["all", null], ["all", null]]);
});

test("the price under a chest with too few stars: paid, that very chest is bought", async ({ page }) => {
  const { w } = await toSale(page, "paid");
  await tapText(page, /^ЗАБРАТЬ ВСЕ 3$/); // the bar stands still: so do the prices under the chests
  await expect.poll(() => w.count("/api/play/sale"), { timeout: 10_000 }).toBe(1);
  await page.waitForTimeout(800);
  await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
  await page.waitForTimeout(800);
  const tag = (await hook<SaleHook>(page, "sale"))!.tags[2];
  await page.mouse.click(tag.x, tag.y);
  await tapText(page, /^ОПЛАТИТЬ$/);
  await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(1);
  expect(asked(w)).toEqual([["all", null], ["one", 2], ["one", 2]]);
});

test("the payment is cancelled: nothing is asked again and the button works", async ({ page }) => {
  const { w } = await toSale(page, "cancelled");
  await tapText(page, /^ЗАБРАТЬ ВСЕ 3$/);
  await tapText(page, /^ОПЛАТИТЬ$/);
  await expect.poll(() => w.count("/api/wallet/topup"), { timeout: 10_000 }).toBe(1);
  await page.waitForTimeout(800);
  await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
  // measures that nothing is sent by itself: a fixed wait on purpose
  await page.waitForTimeout(2500);
  expect(w.count("/api/play/sale")).toBe(1);
  await tapText(page, /^ЗАБРАТЬ ВСЕ 3$/);
  await expect.poll(() => w.count("/api/play/sale"), { timeout: 10_000 }).toBe(2);
});

test("CryptoBot: stars that come later buy nothing by themselves", async ({ page }) => {
  const { w, at } = await toSale(page, "paid", "cryptobot");
  await tapText(page, /^ЗАБРАТЬ ВСЕ 3$/);
  await tapText(page, /^ОПЛАТИТЬ$/);
  await expect.poll(() => w.count("/api/wallet/topup"), { timeout: 10_000 }).toBe(1);
  await page.waitForTimeout(800);
  at.looks = 1;
  const before = w.count("/api/state");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => w.count("/api/state"), { timeout: 10_000 }).toBeGreaterThan(before);
  await page.waitForTimeout(1500);
  expect(w.count("/api/play/sale")).toBe(1);
  await tapText(page, /^ЗАБРАТЬ ВСЕ 3$/);
  await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(3);
});

test("«ЗАБРАТЬ ЕЩЁ 2» after one chest with too few stars: paid, the two are bought", async ({ page }) => {
  const { w } = await toSale(page, "paid", "stars", 70);
  await page.waitForTimeout(3000); // the prices have come in under the chests
  const tag = (await hook<SaleHook>(page, "sale"))!.tags[0];
  await page.mouse.click(tag.x, tag.y);
  await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(1);
  await tapText(page, /^ЗАБРАТЬ ЕЩЁ 2$/);
  await tapText(page, /^ОПЛАТИТЬ$/);
  await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(3);
  expect(asked(w)).toEqual([["one", 0], ["rest", null], ["rest", null]]);
});

test("closed while the stars are on their way: nothing is bought, the chests go back", async ({ page }) => {
  const s = await toWaiting(page);
  await cross(page);
  await tapText(page, /^ЗАКРЫТЬ$/);
  await expect.poll(async () => !!(await hook(page, "sale")), { timeout: 10_000 }).toBe(false);
  await release(page, s);
  await page.waitForTimeout(1500);
  expect(asked(s.w)).toEqual([["all", null], ["skip", null]]);
});

test("the stars come while «точно закрыть?» is asked: nothing is bought under it; «ОСТАТЬСЯ», and the button works", async ({ page }) => {
  const s = await toWaiting(page);
  await cross(page);
  await expect.poll(async () => (await hook<SaleHook>(page, "sale"))?.asking).toBe(true);
  await release(page, s);
  expect(asked(s.w)).toEqual([["all", null]]);
  await tapText(page, /^ОСТАТЬСЯ$/);
  await tapText(page, /^ЗАБРАТЬ ВСЕ 3$/);
  await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(3);
  expect(asked(s.w)).toEqual([["all", null], ["all", null]]);
});

test("«ОСТАТЬСЯ» before the stars come: they come, and the three are bought by themselves", async ({ page }) => {
  const s = await toWaiting(page);
  await cross(page);
  await tapText(page, /^ОСТАТЬСЯ$/);
  await release(page, s);
  await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(3);
  expect(asked(s.w)).toEqual([["all", null], ["all", null]]);
});

test("the stars never come: no tap buys twice meanwhile, then the button works again", async ({ page }) => {
  const s = await toWaiting(page);
  await tapText(page, /^ЗАБРАТЬ ВСЕ 3$/);
  expect(s.w.count("/api/play/sale"), "a tap while the stars are waited for").toBe(1);
  // the watch reads the wallet 8 times over ~15 s
  await page.waitForTimeout(16_000);
  expect(s.w.count("/api/play/sale")).toBe(1);
  s.at.paid = false;
  await tapText(page, /^ЗАБРАТЬ ВСЕ 3$/);
  await expect.poll(() => s.w.count("/api/play/sale"), { timeout: 10_000 }).toBe(2);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "ПОПОЛНИТЬ"), { timeout: 10_000 }).toBe(true);
});

for (const how of ["pending", "failed"] as const)
  test(`the invoice is «${how}» and is paid a moment later: the three are bought`, async ({ page }) => {
    const s = await toWaiting(page, how);
    await release(page, s);
    await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(3);
    expect(asked(s.w)).toEqual([["all", null], ["all", null]]);
  });

test("the invoice opened in the chat is paid later than the page waits: nothing is bought by itself, the button works", async ({ page }) => {
  const s = await toWaiting(page, "failed");
  await page.waitForTimeout(16_000);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await release(page, s);
  expect(s.w.count("/api/play/sale")).toBe(1);
  await tapText(page, /^ЗАБРАТЬ ВСЕ 3$/);
  await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(3);
});

test("the sale won in «Сапёр»: paid, the three are bought with no second tap", async ({ page }) => {
  const { w } = await saleServer(page, "paid");
  await page.route("**/api/play", (r) => json(r, playBody({ game_id: 3, tier_id: 3, sector: 2, params: { reveal: [2, 2, 2], bomb: false }, videos: 0, discount: 20, coupon: false, held: false, cards: undefined, product_name: "", sale: SALE })));
  await openGame(page);
  await home(page);
  await tapText(page, /^САПЁР$/);
  await tapText(page, /^ИГРАТЬ$/);
  type Hats = { busy: boolean; win: boolean; hats: { x: number; y: number; state: string }[] };
  const field = () => hook<Hats>(page, "sapper");
  await expect.poll(() => page.evaluate(() => (window as unknown as { __probe: { busy(): boolean } }).__probe.busy()), { timeout: 20_000 }).toBe(false);
  await page.waitForTimeout(1500);
  for (const i of [0, 4, 8]) {
    const h = (await field())!.hats[i];
    await page.mouse.click(h.x, h.y);
    await expect.poll(async () => ((f) => f.hats[i].state === "open" && (!f.busy || f.win))((await field())!), { timeout: 20_000 }).toBe(true);
  }
  await tapText(page, /^ОТКРЫТЬ СУНДУКИ$/, 30_000);
  await saleOpen(page);
  await tapText(page, /^ЗАБРАТЬ ВСЕ 3$/);
  await tapText(page, /^ОПЛАТИТЬ$/);
  await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(3);
  expect(asked(w)).toEqual([["all", null], ["all", null]]);
});

test("the newbie's two other chests with too few stars: paid, they are bought with no second tap", async ({ page }) => {
  const { w, at } = await server(page, "paid");
  const S = peekLook.sheet;
  const sheet = await sharp({ create: { width: S.cell * S.cols, height: S.cell * Math.ceil(S.frames / S.cols), channels: 3, background: "#777" } }).webp().toBuffer();
  await page.route("**/next/peek/**", (r) => r.fulfill({ status: 200, contentType: "image/webp", body: sheet }));
  const PEEKS = [1, 2, 3].map((n) => `/next/peek/piece-${n}.webp`);
  await page.route("**/api/plays/last", (r) => json(r, playBody({ videos: 1, product_name: "1 видео", cards: undefined, chests: { count: 3, price: 120, left: 840, peeks: PEEKS } })));
  await page.route("**/api/play/chest", (r) => {
    const { action, chest } = r.request().postDataJSON() as { action: string; chest: number | null };
    if (action === "one") return json(r, { outcome: "one", chest, keys: 0, stars_balance: 30, rest: "held" });
    return at.paid ? json(r, { outcome: "one", chest: 0, keys: 0, stars_balance: 160, rest: "taken" }) : json(r, NO_STARS, 400);
  });
  await openGame(page);
  await home(page);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "ОТКРЫТЬ ВСЕ"), { timeout: 40_000 }).toBe(true);
  await page.waitForTimeout(1500);
  const first = (await hook<{ chests: { x: number; y: number }[] }>(page, "trio"))!.chests[0];
  await page.mouse.click(first.x, first.y);
  await tapText(page, /^ЗАБРАТЬ ВСЕ$/, 30_000);
  await tapText(page, /^ОПЛАТИТЬ$/);
  await expect.poll(() => w.of("/api/play/chest").map((h) => h.body?.action), { timeout: 20_000 }).toEqual(["one", "rest", "rest"]);
});

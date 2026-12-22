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

/** The server with 30 stars; a top-up adds 250 to it, which the page reads from the second look on. */
async function server(page: Page, invoice: InvoiceOutcome, method: "stars" | "cryptobot" = "stars") {
  const w = watch(page), at = { paid: false, looks: 0 };
  const state = (stars: number) => {
    const s = stateBody({ stars });
    s.tries.methods = [method];
    const tier = s.games[0].tiers[0];
    s.games[0].tiers = [{ ...tier, sectors: tier.sectors.map((x) => (x.index === 2 ? { ...x, videos: 0, discount: 20 } : x)) }];
    return s;
  };
  await installTelegram(page, { invoice });
  await mockServer(page, state(30));
  await page.route("**/api/state", (r) => json(r, state(at.paid && ++at.looks > 1 ? 280 : 30)));
  await page.route("**/api/wallet/topup", (r) => ((at.paid = invoice === "paid"), json(r, { url: INVOICE_URL })));
  return { w, at };
}

async function toSale(page: Page, invoice: InvoiceOutcome, method: "stars" | "cryptobot" = "stars") {
  const s = await server(page, invoice, method);
  await page.route("**/api/play", (r) => json(r, playBody({ videos: 0, discount: 20, coupon: false, held: false, cards: undefined, product_name: "", sale: SALE })));
  await page.route("**/api/play/sale", (r) => {
    const { action, chest } = r.request().postDataJSON() as { action: string; chest: number | null };
    if (action === "skip") return json(r, { ...SALE, state: "done" });
    if (!s.at.paid) return json(r, NO_STARS, 400);
    return json(r, action === "one" ? { ...SALE, state: "rest", chest, bought: 1, taken: [chest], stars_balance: 216 } : { ...SALE, state: "done", bought: 3, taken: [0, 1, 2], stars_balance: 88 });
  });
  await openGame(page);
  await home(page);
  await spinOnce(page, () => s.w.count("/api/play") > 0);
  await tapText(page, /^ОТКРЫТЬ СУНДУКИ$/, 60_000);
  await expect.poll(async () => !!(await hook(page, "sale")), { timeout: 30_000 }).toBe(true);
  return s;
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
  const tag = (await hook<{ tags: { x: number; y: number }[] }>(page, "sale"))!.tags[2];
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

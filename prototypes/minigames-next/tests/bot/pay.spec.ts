// Paying with Stars (contract C6, rows "Stars purchase (pay())", "openInvoice → failed, or missing" and "Purchase
// toast": no number in it).
// No real payment: the invoice link is a fake one and openInvoice is the fake Telegram's.
import { test, expect, type Page } from "@playwright/test";
import { INVOICE_URL, home, installTelegram, json, mockServer, openGame, stateBody, tapText, texts, tgCalls, toasts, watch, type TgOptions } from "./tg";

/** the top-up's pay button: the word «ОПЛАТИТЬ» (the chosen pack's amount hangs on a tag under it) */
const PAY = /^ОПЛАТИТЬ$/;

/** Opens the game, the profile (through the probe), «ПОПОЛНИТЬ», and taps «ОПЛАТИТЬ». */
async function topUp(page: Page, invoice: TgOptions["invoice"]): Promise<ReturnType<typeof watch>> {
  const w = watch(page);
  await installTelegram(page, { invoice });
  await mockServer(page);
  await page.route("**/api/wallet/topup", (r) => json(r, { url: INVOICE_URL }));
  await openGame(page);
  await home(page);
  await page.evaluate(() => (window as unknown as { __probe: { go(id: string): Promise<void> } }).__probe.go("profile"));
  await tapText(page, /^ПОПОЛНИТЬ$/);
  await tapText(page, PAY);
  await expect.poll(() => w.count("/api/wallet/topup"), { timeout: 10_000 }).toBe(1);
  return w;
}

const linked = async (page: Page) => (await tgCalls(page)).some((c) => c[0] === "openTelegramLink" && c[1] === INVOICE_URL);

test("«КРИПТОЙ» in the top-up (the bot has CryptoBot on): the invoice is asked for by that method and opened as a Telegram link", async ({ page }) => {
  const w = watch(page);
  await installTelegram(page, { invoice: "paid" });
  const state = stateBody();
  state.tries.methods = ["stars", "cryptobot"];
  await mockServer(page, state);
  await page.route("**/api/wallet/topup", (r) => json(r, { url: INVOICE_URL }));
  await openGame(page);
  await home(page);
  await page.evaluate(() => (window as unknown as { __probe: { go(id: string): Promise<void> } }).__probe.go("profile"));
  await tapText(page, /^ПОПОЛНИТЬ$/);
  await tapText(page, /^КРИПТОЙ$/);
  await expect.poll(() => w.of("/api/wallet/topup").map((h) => h.body?.method), { timeout: 10_000 }).toEqual(["cryptobot"]);
  await expect.poll(() => linked(page), { timeout: 10_000 }).toBe(true);
  // CryptoBot's invoice is not Telegram's own: openInvoice is not used for it
  expect((await tgCalls(page)).some((c) => c[0] === "openInvoice")).toBe(false);
});

test("no «КРИПТОЙ» in the top-up while the bot offers Stars only", async ({ page }) => {
  await installTelegram(page, { invoice: "paid" });
  await mockServer(page);
  await openGame(page);
  await home(page);
  await page.evaluate(() => (window as unknown as { __probe: { go(id: string): Promise<void> } }).__probe.go("profile"));
  await tapText(page, /^ПОПОЛНИТЬ$/);
  const words = async () => (await texts(page)).filter((t) => !t.off).map((t) => t.text);
  await expect.poll(words, { timeout: 20_000 }).toContain("ОПЛАТИТЬ");
  expect(await words()).not.toContain("КРИПТОЙ");
});

test("openInvoice reports «failed»: the invoice is opened as a Telegram link instead", async ({ page }) => {
  await topUp(page, "failed");
  await expect.poll(() => linked(page), { timeout: 10_000 }).toBe(true);
});

test("openInvoice is missing (old client): the invoice is opened as a Telegram link", async ({ page }) => {
  await topUp(page, null);
  await expect.poll(() => linked(page), { timeout: 10_000 }).toBe(true);
});

test("openInvoice reports «pending»: the balance is polled (/api/state several times)", async ({ page }) => {
  const w = await topUp(page, "pending");
  const before = w.count("/api/state");
  // ~8 reads over ~15 s while the balance does not change (it never does here)
  await expect.poll(() => w.count("/api/state") - before, { timeout: 16_000 }).toBeGreaterThanOrEqual(5);
});

test("a paid pack of tries: the purchase toast has no number in it", async ({ page }) => {
  const w = watch(page);
  let paid = false;
  await installTelegram(page, { invoice: "paid" });
  await mockServer(page);
  // the server settles the payment: the next state reads give the bought tries
  await page.route("**/api/state", (r) => json(r, stateBody(paid ? { tries: 7 } : {})));
  await page.route("**/api/tries/buy", (r) => ((paid = true), json(r, { url: INVOICE_URL, method: "stars" })));
  await openGame(page);
  await home(page);
  // the tries chip (top right; its place on a 390×844 screen, as tests/e2e/nav.spec.ts) → «ПОПЫТКИ»; its pay button
  // reads «ОПЛАТИТЬ» (the chosen pack's stars on a tag under it)
  await page.mouse.click(367, 37);
  await tapText(page, PAY);
  await expect.poll(() => w.count("/api/tries/buy"), { timeout: 10_000 }).toBe(1);
  await expect.poll(async () => (await toasts(page)).length, { timeout: 15_000, message: "a purchase toast" }).toBeGreaterThan(0);
  expect((await toasts(page)).filter((t) => /\d/.test(t)), "a number in the purchase toast").toEqual([]);
  expect((await toasts(page)).join(" | ")).toContain("Оплачено");
});

test("a paid Stars top-up: the purchase toast has no number in it", async ({ page }) => {
  let paid = false;
  await installTelegram(page, { invoice: "paid" });
  await mockServer(page);
  await page.route("**/api/state", (r) => json(r, stateBody(paid ? { stars: 130 } : {})));
  await page.route("**/api/wallet/topup", (r) => ((paid = true), json(r, { url: INVOICE_URL })));
  await openGame(page);
  await home(page);
  await page.evaluate(() => (window as unknown as { __probe: { go(id: string): Promise<void> } }).__probe.go("profile"));
  await tapText(page, /^ПОПОЛНИТЬ$/);
  await tapText(page, PAY);
  await expect.poll(async () => (await toasts(page)).length, { timeout: 15_000, message: "a purchase toast" }).toBeGreaterThan(0);
  expect((await toasts(page)).filter((t) => /\d/.test(t)), "a number in the purchase toast").toEqual([]);
  expect((await toasts(page)).join(" | ")).toContain("Оплачено");
});

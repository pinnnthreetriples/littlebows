// What the player pays, owns and is told when the way there is not smooth (owner 2026-12-24, before the opening): the invoice is the
// one on the card, a withdrawal whose answer was lost is found, a list that did not come says so, a game that did not come
// says so, and a page without a connection waits instead of starting over into nothing. No real payment: the invoice link is a fake one.
import { test, expect, type Page } from "@playwright/test";
import { HASH, BILL, INVOICE_URL, QUERY, TOPUP, downShown, entries, go, home, installTelegram, json, mockServer, openGame, settle, stateBody, tapText, texts, watch, withdrawBody, type TgOptions } from "./tg";

// the words of the loading screen go by the phone's language when Telegram names none
test.use({ locale: "ru-RU" });

const LONG = { timeout: 30_000 };
const clean = (s: string) => s.replace(/\s+/g, " ");
const shows = async (page: Page, re: RegExp) => (await texts(page)).some((t) => !t.off && re.test(clean(t.text)));
const sees = (page: Page, re: RegExp, what?: string) => expect.poll(() => shows(page, re), { ...LONG, message: what ?? `${re} on the stage` }).toBe(true);
/** taps the wheel of the home: with nothing to spin it opens the window that sells */
const toWheel = (page: Page) => page.mouse.click(195, 330);

const PACKS = (one: number, five: number) => [{ count: 1, cents: 50, stars: one }, { count: 5, cents: 250, stars: five }, { count: 10, cents: 500, stars: 2 * five }].map((p) => ({ ...p, was_stars: p.count * one }));

async function broke(page: Page, invoice: TgOptions["invoice"], packs = PACKS(25, 125)) {
  const w = watch(page), state = stateBody({ tries: 0, stars: 10, free: false, packs });
  await installTelegram(page, { invoice });
  await mockServer(page, state);
  await openGame(page);
  await home(page);
  await settle(page);
  return { w, state };
}

test("«НЕТ ПОПЫТОК»: the invoice is for the tries and the price on the card, and the bought tries come", async ({ page }) => {
  const { w, state } = await broke(page, "paid");
  await page.route("**/api/tries/buy", (r) => ((state.tries.balance = 5), json(r, { url: INVOICE_URL, id: BILL, method: "stars" })));
  await toWheel(page);
  await sees(page, /^НЕТ ПОПЫТОК$/);
  await settle(page);
  await sees(page, /^125$/, "the pack's price");
  await tapText(page, /^Оплатить$/i);
  await expect.poll(() => w.count("/api/tries/buy"), LONG).toBe(1);
  expect(w.of("/api/tries/buy")[0].body).toMatchObject({ count: 5, price: 125, method: "stars" });
  expect(w.count("/api/wallet/topup"), "no stars are sold in its place").toBe(0);
  await sees(page, /^5$/, "the tries on the chip");
  await expect.poll(() => shows(page, /^НЕТ ПОПЫТОК$/), { ...LONG, message: "the window goes" }).toBe(false);
});

test("«НЕТ ПОПЫТОК»: the price went up meanwhile: nothing is billed, the window comes again with the new one", async ({ page }) => {
  const { w, state } = await broke(page, "paid");
  await toWheel(page);
  await sees(page, /^НЕТ ПОПЫТОК$/);
  await settle(page);
  await page.route("**/api/tries/buy", (r) => {
    state.tries.packs = PACKS(30, 150);
    return json(r, { error: "price_changed", message: "Цена попытки изменилась. Проверь новую цену и нажми ещё раз." }, 409);
  });
  await tapText(page, /^Оплатить$/i);
  await sees(page, /^150$/, "the new price");
  await sees(page, /Цена попытки изменилась/, "why");
  expect(w.count("/api/tries/buy")).toBe(1);
});

test("«СВОЯ СУММА»: a press that itself raised the typed number to the least does not pay, the next one does", async ({ page }) => {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ topup: TOPUP }));
  await page.route("**/api/wallet/topup", (r) => json(r, { url: INVOICE_URL, id: BILL }));
  await openGame(page);
  await home(page);
  await go(page, "profile");
  await tapText(page, /^ПОПОЛНИТЬ$/);
  await tapText(page, /^СВОЯ СУММА$/);
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe("INPUT");
  await page.keyboard.type("5");
  await tapText(page, /^Оплатить$/i);
  await sees(page, /^10$/, "the least amount");
  await page.waitForTimeout(1000);
  expect(w.count("/api/wallet/topup"), "a sum the player has not seen").toBe(0);
  await tapText(page, /^Оплатить$/i);
  await expect.poll(() => w.count("/api/wallet/topup"), LONG).toBe(1);
  expect(w.of("/api/wallet/topup")[0].body?.stars).toBe(10);
});

test("a withdrawal whose answer never came: once the server is back the window says it was taken", async ({ page }) => {
  test.slow();
  const w = watch(page), state = stateBody({ stars: 600, withdraw: withdrawBody({ available: 600 }) });
  let away = false;
  await installTelegram(page);
  await mockServer(page, state);
  await page.route("**/api/state", (r) => (away ? r.abort("internetdisconnected") : json(r, state)));
  await page.route("**/api/withdraw**", (r) => {
    if (r.request().method() === "GET") {
      return away ? r.abort("internetdisconnected") : json(r, { status: "new", amount: 600, stars_balance: 0, stars_out: 0, withdraw: withdrawBody({ pending: 600 }) });
    }
    away = true;
    return r.abort("internetdisconnected");
  });
  await openGame(page);
  await home(page);
  await go(page, "profile");
  await sees(page, /^ВЫВОД ЗВЁЗД$/);
  await settle(page);
  await tapText(page, /^ВЫВОД ЗВЁЗД$/);
  await sees(page, /^Вывести 600/);
  await settle(page);
  await tapText(page, /^Вывести 600/);
  // the first request and its two repeats, all lost on the way back; the server has taken the stars
  await expect.poll(() => w.of("/api/withdraw").filter((h) => h.method === "POST").length, LONG).toBe(3);
  Object.assign(state, stateBody({ stars: 0, withdraw: withdrawBody({ pending: 600 }) }));
  away = false;
  await sees(page, /^ЗАЯВКА ПРИНЯТА$/);
  expect(new Set(w.of("/api/withdraw").filter((h) => h.method === "POST").map((h) => h.body?.request_id)).size, "one request").toBe(1);
});

test("the history that did not come says so, and «ПОВТОРИТЬ» brings it", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  let ok = false;
  await page.route("**/api/wallet/history**", (r) => (ok ? json(r, { items: [{ id: "s1", kind: "bought_tries", amount: 5, at: "2026-12-24T01:00:00Z" }], next: null }) : r.abort("failed")));
  await openGame(page);
  await home(page);
  await go(page, "profile");
  await settle(page);
  await page.mouse.move(195, 500);
  await page.mouse.wheel(0, 3000);
  await sees(page, /^НЕ ЗАГРУЗИЛОСЬ$/i);
  expect(await shows(page, /^ПОКА ПУСТО$/i), "not «empty»").toBe(false);
  ok = true;
  await settle(page);
  await tapText(page, /^ПОВТОРИТЬ$/);
  await sees(page, /^Куплены попытки$/);
});

test("the game's script does not come: the loading screen says so, its button starts over", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  let blocked = true;
  await page.route("**/assets/main-*.js", (r) => (blocked ? r.abort("failed") : r.continue()));
  await openGame(page);
  const said = page.locator("#lb-boot .stuck");
  await expect(said).toBeVisible(LONG);
  await expect(said).toContainText(/Игра не\sзагрузилась/);
  blocked = false;
  await Promise.all([page.waitForEvent("load", LONG), said.locator("button").click()]);
  await home(page);
  await expect(page.locator("#lb-boot")).toHaveCount(0);
});

test("a script that only hangs: the same words after a while, gone by themselves once it comes", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  let come = (): void => undefined;
  const held = new Promise<void>((r) => (come = r));
  await page.route("**/assets/main-*.js", async (r) => {
    await held;
    await r.continue();
  });
  // (the page's own load waits for that script)
  await page.goto(`next/${QUERY}${HASH}`, { waitUntil: "commit" });
  const said = page.locator("#lb-boot .stuck");
  await expect(said).toBeVisible(LONG);
  come();
  await home(page);
  await expect(page.locator("#lb-boot")).toHaveCount(0);
});

test("a piece is lost without a connection: «Нет связи», and the page starts over only once it is back", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page, stateBody({ keys: 0 }));
  let away = true;
  await page.route("**/assets/room/**", (r) => (away ? r.abort("internetdisconnected") : r.continue()));
  await page.route("**/next/**", (r) => (away && r.request().method() === "HEAD" ? r.abort("internetdisconnected") : r.fallback()));
  await openGame(page);
  await expect(downShown(page)).toBeVisible(LONG);
  await expect(downShown(page)).toContainText("Нет связи");
  const opened = entries(page);
  await page.waitForTimeout(6000);
  expect(opened.length, "no start over into nothing").toBe(0);
  away = false;
  await expect.poll(() => opened.length, LONG).toBe(1);
  await home(page);
  await expect(page.locator(".dm-down")).toHaveCount(0);
});

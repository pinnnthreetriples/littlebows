// The withdrawal of stars against the server's contract (webapp/api_withdraw.py): /api/state's `withdraw`, POST
// /api/withdraw { request_id } (eligible balance up to the wagering cap; refusals below_min / deposit_required / wager_required
// in the server's words; a lost answer resent with the same request_id), partial withdrawal, and the 4 terms with clickable Telegram rules.
import { test, expect, type Page } from "@playwright/test";
import { HASH, QUERY, go, home, installTelegram, json, mockServer, openGame, settle, stateBody, tapText, texts, tgCalls, toasts, watch, withdrawBody } from "./tg";

const READY = withdrawBody({ available: 600 });
const shows = async (page: Page, re: RegExp) => (await texts(page)).some((t) => re.test(t.text.replace(/\s+/g, " ")) && !t.off);
/** a tap on a text once it stands still: a sheet's button is tapped after the sheet came in (tapped on its way in, the
 *  tap went by it now and then) */
async function press(page: Page, re: RegExp): Promise<void> {
  await expect.poll(() => shows(page, re), { timeout: 20_000, message: `a text ${re} on the stage` }).toBe(true);
  await settle(page);
  await tapText(page, re);
}

async function profile(page: Page, withdraw: Record<string, unknown>, stars = 600): Promise<ReturnType<typeof watch>> {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ stars, withdraw }));
  await openGame(page);
  await home(page);
  await go(page, "profile");
  await press(page, /^ВЫВОД ЗВЁЗД$/);
  return w;
}

test("«ВЫВЕСТИ 600 ★»: one request with a request_id, the result from the server's answer", async ({ page }) => {
  const w = await profile(page, READY);
  await page.route("**/api/withdraw", (r) => json(r, { amount: 600, stars_balance: 0, stars_out: 0, withdraw: withdrawBody({ pending: 600 }) }));
  await press(page, /^Вывести 600/);
  await expect.poll(() => shows(page, /^ЗАЯВКА ПРИНЯТА$/), { timeout: 15_000 }).toBe(true);
  const hits = w.of("/api/withdraw");
  expect(hits.length).toBe(1);
  expect(hits[0].body?.request_id, "a request_id").toBeTruthy();
  await expect.poll(() => shows(page, /^Звёзды придут в Telegram после проверки/), { timeout: 15_000 }).toBe(true);
});

test("partial withdrawal: shows available sum, button for available sum, and remaining balance notice", async ({ page }) => {
  const w = await profile(page, withdrawBody({ min: 100, available: 700 }), 1200);
  await expect.poll(() => shows(page, /^700$/), { timeout: 15_000 }).toBe(true);
  await expect.poll(() => shows(page, /^Вывести 700/), { timeout: 15_000 }).toBe(true);
  await expect.poll(() => shows(page, /^Остаток 500.*останется на счёте/), { timeout: 15_000 }).toBe(true);
  await page.route("**/api/withdraw", (r) => json(r, { amount: 700, stars_balance: 500, stars_out: 500, withdraw: withdrawBody({ min: 100, available: 0, wager_left: 500, pending: 700 }) }));
  await press(page, /^Вывести 700/);
  await expect.poll(() => shows(page, /^ЗАЯВКА ПРИНЯТА$/), { timeout: 15_000 }).toBe(true);
  expect(w.count("/api/withdraw")).toBe(1);
});

test("a lost answer: resent with the same request_id, the stars are taken out once", async ({ page }) => {
  const w = await profile(page, READY);
  let n = 0;
  await page.route("**/api/withdraw", (r) => (++n === 1 ? r.abort("internetdisconnected") : json(r, { amount: 600, stars_balance: 0, stars_out: 0, withdraw: withdrawBody({ pending: 600 }) })));
  await press(page, /^Вывести 600/);
  await expect.poll(() => shows(page, /^ЗАЯВКА ПРИНЯТА$/), { timeout: 20_000 }).toBe(true);
  const ids = w.of("/api/withdraw").map((h) => h.body?.request_id);
  expect(ids.length).toBe(2);
  expect(new Set(ids).size, "one request_id for the resend").toBe(1);
});

test("lost answer recovery via GET /api/withdraw?request_id=...: new is accepted, rejected is not shown as accepted", async ({ page }) => {
  test.slow();
  // Case 1: POST fails with 500 (undecided), GET ?request_id=... returns "new" -> accepted
  const w1 = await profile(page, READY);
  let polledNew = "";
  await page.route("**/api/withdraw**", (r) => {
    if (r.request().method() === "GET") {
      polledNew = new URL(r.request().url()).searchParams.get("request_id") ?? "";
      return json(r, { status: "new", amount: 600, stars_balance: 0, stars_out: 0, withdraw: withdrawBody({ pending: 600 }) });
    }
    return json(r, { error: "server" }, 500);
  });
  await press(page, /^Вывести 600/);
  await expect.poll(() => shows(page, /^ЗАЯВКА ПРИНЯТА$/), { timeout: 20_000 }).toBe(true);
  const postId = String(w1.of("/api/withdraw").find((h) => h.method === "POST")?.body?.request_id ?? "");
  expect(polledNew).toBe(postId);

  // Case 2: POST fails with 500 (undecided), GET ?request_id=... returns "rejected" -> NOT shown as accepted
  const w2 = await profile(page, READY);
  let polledRejected = "";
  await page.route("**/api/withdraw**", (r) => {
    if (r.request().method() === "GET") {
      polledRejected = new URL(r.request().url()).searchParams.get("request_id") ?? "";
      return json(r, { status: "rejected", amount: 600, stars_balance: 600, stars_out: 600, withdraw: READY });
    }
    return json(r, { error: "server" }, 500);
  });
  await press(page, /^Вывести 600/);
  await expect.poll(() => polledRejected, { timeout: 20_000 }).not.toBe("");
  const postId2 = String(w2.of("/api/withdraw").find((h) => h.method === "POST")?.body?.request_id ?? "");
  expect(polledRejected).toBe(postId2);
  await page.waitForTimeout(1000);
  expect(await shows(page, /^ЗАЯВКА ПРИНЯТА$/)).toBe(false);
  expect(await shows(page, /^Вывести 600/)).toBe(true);
});

test("a refusal: the server's words in the sheet, nothing taken out", async ({ page }) => {
  await profile(page, READY);
  await page.route("**/api/withdraw", (r) => json(r, { error: "below_min", message: "До вывода не хватает 40 ★" }, 400));
  await press(page, /^Вывести 600/);
  await expect.poll(async () => (await shows(page, /не хватает 40/)) || (await toasts(page)).some((t) => /не хватает 40/.test(t)), { timeout: 15_000 }).toBe(true);
  expect(await shows(page, /^ЗАЯВКА ПРИНЯТА$/)).toBe(false);
  expect((await toasts(page)).filter((t) => /Error/i.test(t))).toEqual([]);
});

const joined = async (page: Page): Promise<string> => (await texts(page)).filter((t) => !t.off).map((t) => t.text).join(" ").replace(/\s+/g, " ");

test("under minimum: shows progress toward min and no «ВЫВЕСТИ» button", async ({ page }) => {
  await profile(page, withdrawBody({ min: 500, available: 0 }), 180);
  await expect.poll(() => shows(page, /^НАКОПЛЕНО$/), { timeout: 15_000 }).toBe(true);
  await expect.poll(() => joined(page), { timeout: 15_000 }).toContain("не хватает 320");
  expect(await shows(page, /^Вывести/)).toBe(false);
});

test("the terms under the button: four concise terms with clickable Telegram rules, «НАЗАД» to the window", async ({ page }) => {
  await profile(page, withdrawBody({ min: 500, available: 0 }), 180);
  await press(page, /^Условия$/);
  await expect.poll(() => joined(page), { timeout: 15_000 }).toContain("Вывести можно только выигранные звёзды");
  const words = await joined(page);
  expect(words).toContain("Telegram Stars или криптовалюту. Покупки со счёта не учитываются.");
  expect(words).toContain("Используй купленные попытки в игре.");
  expect(words).not.toContain("Звёзды сверх лимита вывода");
  expect(words).toContain("от 24ч до 21 дня по правилам Telegram");
  await press(page, /^правилам$/);
  expect((await tgCalls(page)).filter(([name]) => name === "openLink")).toContainEqual(["openLink", "https://telegram.org/tos/content-creator-rewards#4-1-balance"]);
  await press(page, /^Назад$/);
  await expect.poll(() => shows(page, /^НАКОПЛЕНО$/), { timeout: 15_000 }).toBe(true);
});

test("tries are still to play: uses exact server wager_tries over nominal division, the button buys them", async ({ page }) => {
  await profile(page, withdrawBody({ min: 500, available: 0, wager_left: 100, wager_tries: 6 }));
  await expect.poll(() => shows(page, /^ОСТАЛОСЬ СЫГРАТЬ$/), { timeout: 15_000 }).toBe(true);
  await expect.poll(() => shows(page, /^6$/), { timeout: 15_000 }).toBe(true);
  expect(await shows(page, /^Вывести/)).toBe(false);
  expect(await shows(page, /^Купить попытки$/)).toBe(true);
});

test("the bot's «Вывести» (?open=withdraw): opens the sheet in its current state", async ({ page }) => {
  await installTelegram(page);
  const state = stateBody({ stars: 600, withdraw: READY, events: true });
  await mockServer(page, state);
  const opened = page.waitForRequest("**/api/state?open=withdraw");
  await page.route("**/api/state?open=withdraw", (r) => json(r, state));
  await page.route("**/api/events", (r) => r.fulfill({ status: 204 }));
  await page.goto(`next/${QUERY}&open=withdraw${HASH}`);
  await home(page);
  await expect.poll(() => shows(page, /^ВЫВОД ЗВЁЗД$/), { timeout: 20_000 }).toBe(true);
  await opened;
  await expect.poll(() => shows(page, /^Можно вывести$/i), { timeout: 15_000 }).toBe(true);
});

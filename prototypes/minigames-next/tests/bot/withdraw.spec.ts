// The withdrawal of stars against the server's contract (webapp/api_withdraw.py): /api/state's `withdraw`, POST
// /api/withdraw { request_id } (the whole balance; refusals not_ready / below_min in the server's words; a lost answer
// resent with the same request_id), POST /api/room/enter (the window starts: «ОКНО ОТКРЫТО» once), POST
// /api/withdraw/seen (the last day's sheet on the home, once).
import { test, expect, type Page } from "@playwright/test";
import { HASH, QUERY, go, home, installTelegram, json, mockServer, openGame, settle, stateBody, tapText, texts, toasts, watch, withdrawBody } from "./tg";

const READY = withdrawBody({ state: "ready", available: 600 });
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
  // the way to the withdrawal: the chip «К ВЫВОДУ» (its tag says «ВЫВЕСТИ» only when the stars can be taken out)
  await press(page, /^к выводу$/i);
  return w;
}

test("«ВЫВЕСТИ 600 ★»: one request with a request_id, the result from the server's answer", async ({ page }) => {
  const w = await profile(page, READY);
  await page.route("**/api/withdraw", (r) => json(r, { amount: 600, stars_balance: 0, withdraw: withdrawBody() }));
  await press(page, /^ВЫВЕСТИ 600/);
  await expect.poll(() => shows(page, /^ЗАЯВКА ПРИНЯТА$/), { timeout: 15_000 }).toBe(true);
  const hits = w.of("/api/withdraw");
  expect(hits.length).toBe(1);
  expect(hits[0].body?.request_id, "a request_id").toBeTruthy();
  await expect.poll(() => shows(page, /^Звёзды придут в Telegram после проверки/), { timeout: 15_000 }).toBe(true);
});

test("a lost answer: resent with the same request_id, the stars are taken out once", async ({ page }) => {
  const w = await profile(page, READY);
  let n = 0;
  await page.route("**/api/withdraw", (r) => (++n === 1 ? r.abort("internetdisconnected") : json(r, { amount: 600, stars_balance: 0, withdraw: withdrawBody() })));
  await press(page, /^ВЫВЕСТИ 600/);
  await expect.poll(() => shows(page, /^ЗАЯВКА ПРИНЯТА$/), { timeout: 20_000 }).toBe(true);
  const ids = w.of("/api/withdraw").map((h) => h.body?.request_id);
  expect(ids.length).toBe(2);
  expect(new Set(ids).size, "one request_id for the resend").toBe(1);
});

test("a refusal: the server's words in the sheet, nothing taken out", async ({ page }) => {
  await profile(page, READY);
  await page.route("**/api/withdraw", (r) => json(r, { error: "below_min", message: "До вывода не хватает 40 ★" }, 400));
  await press(page, /^ВЫВЕСТИ 600/);
  await expect.poll(async () => (await shows(page, /не хватает 40/)) || (await toasts(page)).some((t) => /не хватает 40/.test(t)), { timeout: 15_000 }).toBe(true);
  expect(await shows(page, /^ЗАЯВКА ПРИНЯТА$/)).toBe(false);
  expect((await toasts(page)).filter((t) => /Error/i.test(t))).toEqual([]);
});

test("the window runs: days left from the server, no «ВЫВЕСТИ 600 ★»", async ({ page }) => {
  await profile(page, withdrawBody({ state: "run", left: 14 * 86400 }));
  await expect.poll(() => shows(page, /^14 ДНЕЙ$/), { timeout: 15_000 }).toBe(true);
  expect(await shows(page, /^ВЫВЕСТИ 600/)).toBe(false);
});

test("the terms under the button: the bought tries left for this player, «НАЗАД» to the window", async ({ page }) => {
  // 1 000 ★ still to play at 25 ★ a try
  await profile(page, withdrawBody({ state: "run", left: 14 * 86400, min: 500, need_deposit: true, wager_left: 1000 }), 180);
  await press(page, /^Условия$/);
  await expect.poll(() => shows(page, /^Накопи от 500/), { timeout: 15_000 }).toBe(true);
  // a line with words set apart is laid word by word
  const words = (await texts(page)).map((t) => t.text).join(" ").replace(/\s+/g, " ");
  expect(words).toContain("Тебе осталось сыграть 40 купленных попыток");
  expect(words).not.toMatch(/отыгр/i);
  await press(page, /^НАЗАД$/);
  await expect.poll(() => shows(page, /^14 ИЗ 21 ДНЯ$/), { timeout: 15_000 }).toBe(true);
});

test("the days are over, tries are still to play: said in tries, the button buys them", async ({ page }) => {
  await profile(page, withdrawBody({ state: "ready", min: 500, wager_left: 60 }));
  await expect.poll(() => shows(page, /^ОСТАЛОСЬ СЫГРАТЬ$/), { timeout: 15_000 }).toBe(true);
  expect(await shows(page, /^3$/), "60 ★ are three tries of 25 ★").toBe(true);
  expect(await shows(page, /^ВЫВЕСТИ/)).toBe(false);
  expect(await shows(page, /^КУПИТЬ ПОПЫТКИ$/)).toBe(true);
});

test("the room tells the server it was opened; «ОКНО ОТКРЫТО» only when the window starts now", async ({ page }) => {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ keys: 2 }));
  let opened = true;
  await page.route("**/api/room/enter", (r) => {
    const now = opened;
    opened = false;
    json(r, { withdraw: withdrawBody({ state: "run", left: 21 * 86400 }), opened_now: now });
  });
  await openGame(page);
  await home(page);
  await go(page, "room");
  await expect.poll(() => shows(page, /^ОКНО ОТКРЫТО$/), { timeout: 20_000 }).toBe(true);
  await tapText(page, /^ПОЕХАЛИ$/);
  await expect.poll(() => shows(page, /^ОКНО ОТКРЫТО$/), { timeout: 20_000 }).toBe(false);
  expect(w.count("/api/room/enter")).toBe(1);
  await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
  // the way home (through the portal) has ended
  await expect.poll(() => shows(page, /^САПЁР$/), { timeout: 20_000 }).toBe(true);
  await settle(page);
  await go(page, "room");
  await expect.poll(() => w.count("/api/room/enter"), { timeout: 10_000 }).toBe(2);
  await page.waitForTimeout(3000);
  expect(await shows(page, /^ОКНО ОТКРЫТО$/), "not a second time").toBe(false);
});

test("the window started and the answer was lost: «ОКНО ОТКРЫТО» comes all the same", async ({ page }) => {
  await installTelegram(page);
  const state = stateBody({ keys: 2 });
  await mockServer(page, state);
  await page.route("**/api/room/enter", (r) => {
    state.withdraw = withdrawBody({ state: "run", left: 21 * 86400 });
    return r.abort("connectionreset");
  });
  await openGame(page);
  await home(page);
  await go(page, "room");
  await expect.poll(() => shows(page, /^ОКНО ОТКРЫТО$/), { timeout: 20_000 }).toBe(true);
});

test("the last day: the festive sheet on the home, /api/withdraw/seen once", async ({ page }) => {
  const w = watch(page);
  await installTelegram(page);
  await page.route("**/api/withdraw/seen", (r) => json(r, { ok: true }));
  await mockServer(page, stateBody({ stars: 600, withdraw: { ...READY, ask: true } }));
  await openGame(page);
  await home(page);
  await expect.poll(() => shows(page, /^21 ДЕНЬ ПРОШЁЛ$/), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => w.count("/api/withdraw/seen"), { timeout: 10_000 }).toBe(1);
});

test("the bot's «Вывести» (?open=withdraw): the sheet in the window's state, no /seen without the last day", async ({ page }) => {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ stars: 600, withdraw: withdrawBody({ state: "run", left: 14 * 86400 }) }));
  await page.goto(`next/${QUERY}&open=withdraw${HASH}`);
  await home(page);
  await expect.poll(() => shows(page, /^ВЫВОД ЗВЁЗД$/), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => shows(page, /^14 ИЗ 21 ДНЯ$/), { timeout: 15_000 }).toBe(true);
  expect(w.count("/api/withdraw/seen")).toBe(0);
});

// What the audit of the payments found (2026-12-24): a payment is told by its own invoice, not by the numbers; a window with a refusal in
// it still works; chests left undecided come before anything new is paid for; and a play whose answer was lost shows its prize.
import { test, expect, type Page } from "@playwright/test";
import { noticeLook } from "../../src/design/parts/notice";
import { BILL, HASH, INVOICE_URL, QUERY, downShown, entries, go, holdable, home, installTelegram, json, mockServer, openGame, playBody, roomSpinBody, settle, spinOnce, stateBody, tapText, texts, toasts, watch, withdrawBody } from "./tg";

test.use({ locale: "ru-RU" });
const LONG = { timeout: 30_000 };
const clean = (s: string) => s.replace(/\s+/g, " ");
const shows = async (page: Page, re: RegExp) => (await texts(page)).some((t) => !t.off && re.test(clean(t.text)));
const sees = (page: Page, re: RegExp, what?: string) => expect.poll(() => shows(page, re), { ...LONG, message: what ?? `${re} on the stage` }).toBe(true);
const said = async (page: Page) => clean((await toasts(page)).join(" | "));
const back = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
const hook = <T,>(page: Page, name: string) => page.evaluate((n) => (window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook(n), name) as Promise<T | undefined>;
const PAY = /^ОПЛАТИТЬ$/;
/** the page is back from the background: it reads the state again */
const wake = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));

/** The home's look at the server every 45 s (scenes/home.ts `idle`) never comes: it opens chests left undecided by itself, as it should,
 *  and on a slow machine it did so in the middle of a test about the player's own taps (CI 2026-12-24). The returned check says that the
 *  look was really found and held: with another period this would hold nothing, without a word. */
async function withoutLooks(page: Page): Promise<() => Promise<void>> {
  await page.addInitScript(() => {
    const w = window as unknown as { __looksHeld: number }, every = window.setInterval.bind(window) as (...a: unknown[]) => number;
    w.__looksHeld = 0;
    window.setInterval = ((...a: unknown[]) => (a[1] === 45_000 ? (w.__looksHeld++, 0) : every(...a))) as typeof window.setInterval;
  });
  return async () => expect(await page.evaluate(() => (window as unknown as { __looksHeld: number }).__looksHeld), "the home's look every 45 s is held").toBeGreaterThan(0);
}

/** The wheel is back in its place in the game and takes a tap: after a prize it moves there for a moment with nothing written on the
 *  screen, so `settle` alone let the test tap where the wheel only passed by. Its wallet (`stars`) comes once it stands. */
async function wheelWaits(page: Page, stars: RegExp): Promise<void> {
  await expect.poll(async () => (await hook<{ z: number }>(page, "spinShow"))?.z === 0 && (await shows(page, stars)), { ...LONG, message: "the wheel stands and waits for a tap" }).toBe(true);
  await settle(page);
}

/** «ПОПОЛНИТЬ» of the profile, paid; the server has not heard of it yet */
async function topUp(page: Page) {
  const w = watch(page), state = stateBody({ stars: 30 });
  let id = BILL;
  await installTelegram(page, { invoice: "paid" });
  await mockServer(page, state);
  await page.route("**/api/wallet/topup", (r) => json(r, { url: INVOICE_URL, id: id++ }));
  await openGame(page);
  await home(page);
  await go(page, "profile");
  const pay = async (n: number) => {
    await tapText(page, /^ПОПОЛНИТЬ$/);
    await settle(page);
    await tapText(page, PAY);
    await expect.poll(() => w.count("/api/wallet/topup"), LONG).toBe(n);
    await expect.poll(() => shows(page, PAY), LONG).toBe(false);
  };
  await pay(1);
  return { w, state, pay };
}

test("a gift of stars is not the payment; the payment is told even when its stars are spent already", async ({ page }) => {
  const { state } = await topUp(page);
  Object.assign(state, { stars: 40, wallet: { play: 10, out: 30 } });
  await wake(page);
  await page.waitForTimeout(4000);
  expect(await said(page), "the stars of a gift").not.toMatch(/Оплачено/);
  Object.assign(state, { stars: 30, wallet: { play: 0, out: 30 }, settled: [BILL] });
  await wake(page);
  await expect.poll(() => said(page), LONG).toMatch(/Оплачено/);
});

test("two payments one after another: each says that it came", async ({ page }) => {
  const { state, pay } = await topUp(page);
  await pay(2);
  state.settled = [BILL];
  await expect.poll(async () => (await said(page)).split("Оплачено").length - 1, LONG).toBe(1);
  // (the list of the plates' words keeps one of two equal ones in a row)
  await page.evaluate(() => void (window as unknown as { __toasts: string[] }).__toasts.push("—"));
  state.settled = [BILL + 1, BILL];
  await expect.poll(() => said(page), LONG).toMatch(/Оплачено.*—.*Оплачено/);
});

test("a message comes just as the one before it is to go: the game goes on", async ({ page }) => {
  const hold = await holdable(page), errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const { state, pay } = await topUp(page);
  await pay(2);
  state.settled = [BILL];
  await wake(page);
  await expect.poll(() => said(page), LONG).toMatch(/Оплачено/);
  // no frame from here: the first message's time runs out (a timer) and its way out has not begun when the second one takes its place
  const life = noticeLook.life * 1000;
  // (they come back only once the second one is here: a slow machine took more than the 2.5 seconds given before, CI 2026-12-25)
  await hold(life + LONG.timeout);
  await page.waitForTimeout(life);
  await page.evaluate(() => void (window as unknown as { __toasts: string[] }).__toasts.push("—"));
  state.settled = [BILL + 1, BILL];
  await wake(page);
  await expect.poll(() => said(page), LONG).toMatch(/—.*Оплачено/);
  expect(await hold.on(), "the second message came before the first one's way out").toBe(true);
  await hold(0);
  await tapText(page, /^ПОПОЛНИТЬ$/);
  await sees(page, PAY, "the window opens: the game's clock goes on");
  expect(errors).toEqual([]);
});

test("the lose window: a payment that comes while it stands is counted in it", async ({ page }) => {
  test.slow();
  const { w, state } = await topUp(page);
  await page.route("**/api/play", (r) => {
    state.tries.balance = 0;
    return json(r, playBody({ videos: 0, held: false, cards: undefined, won_tries: 0, tries: 0, product_name: "Пусто", order_id: null, free: false, stars_balance: 30 }));
  });
  // (no free spin of the day: it counts as a try)
  Object.assign(state, stateBody({ tries: 1, stars: 30, free: false }));
  await wake(page);
  await back(page);
  await home(page);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await expect.poll(() => shows(page, /^Попыток осталось: 0$/), { timeout: 60_000 }).toBe(true);
  state.tries.balance = 5;
  state.settled = [BILL];
  await wake(page);
  await sees(page, /^Попыток осталось: 5$/);
});

test("the lose window: a payment that came during the spin is counted in it", async ({ page }) => {
  test.slow();
  const { w, state } = await topUp(page);
  await page.route("**/api/play", (r) => json(r, playBody({ videos: 0, held: false, cards: undefined, won_tries: 0, tries: 0, product_name: "Пусто", order_id: null, free: false, stars_balance: 30 })));
  Object.assign(state, stateBody({ tries: 1, stars: 30, free: false }));
  await wake(page);
  await back(page);
  await home(page);
  await spinOnce(page, () => w.count("/api/play") > 0);
  // credited after the play: its answer is older than this state
  state.tries.balance = 5;
  state.settled = [BILL];
  const read = w.count("/api/state");
  await wake(page);
  await expect.poll(() => w.count("/api/state"), LONG).toBeGreaterThan(read);
  await expect.poll(() => shows(page, /^Попыток осталось: \d+$/), { timeout: 60_000 }).toBe(true);
  expect(await shows(page, /^Попыток осталось: 5$/)).toBe(true);
});

test("the same sum bought again before the first is credited: the server is told which invoice is paid", async ({ page }) => {
  const { w, pay } = await topUp(page);
  await pay(2);
  expect(w.of("/api/wallet/topup").map((h) => h.body?.paid)).toEqual([undefined, [BILL]]);
});

test("the chests: a top-up smaller than what is missing came, nothing says it is late, and the button works", async ({ page }) => {
  test.slow();
  const w = watch(page), state = stateBody({ tries: 1, stars: 0, free: false });
  await installTelegram(page, { invoice: "paid" });
  await mockServer(page, state);
  await page.route("**/api/play", (r) => json(r, playBody({ videos: 1, product_name: "1 видео", cards: undefined, tries: 0, free: false, stars_balance: 0, chests: { count: 3, price: 180, left: 840 } })));
  await page.route("**/api/play/chest", (r) => json(r, { error: "no_stars", message: "Не хватает звёзд. Пополните счёт." }, 400));
  await page.route("**/api/wallet/topup", (r) => {
    Object.assign(state, { stars: 50, wallet: { play: 50, out: 0 }, settled: [BILL] });
    return json(r, { url: INVOICE_URL, id: BILL });
  });
  await openGame(page);
  await home(page);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await tapText(page, /^ОТКРЫТЬ СУНДУК/, 60_000);
  await tapText(page, /^ОТКРЫТЬ ВСЕ$/, 60_000);
  await sees(page, PAY);
  await settle(page);
  await tapText(page, /^50$/);
  await tapText(page, PAY);
  await expect.poll(() => said(page), LONG).toMatch(/Оплачено/);
  await page.waitForTimeout(17_000);
  expect(await said(page)).not.toMatch(/задержал/i);
  await tapText(page, /^ОТКРЫТЬ ВСЕ$/);
  await sees(page, PAY, "the top-up again");
});

test("«НЕ ХВАТАЕТ ЗВЁЗД» with a new price: the refusal stands over the button, and the button pays", async ({ page }) => {
  const w = watch(page), packs = (five: number) => [{ count: 1, cents: 50, stars: five / 5 }, { count: 5, cents: 250, stars: five }], state = stateBody({ tries: 0, stars: 10, free: false, packs: packs(125) });
  await installTelegram(page, { invoice: "paid" });
  await mockServer(page, state);
  let asks = 0;
  await page.route("**/api/tries/buy", (r) => {
    if (++asks > 1) return json(r, { url: INVOICE_URL, id: BILL, method: "stars" });
    state.tries.packs = packs(150);
    return json(r, { error: "price_changed", message: "Цена попытки изменилась. Проверь новую цену и нажми ещё раз." }, 409);
  });
  await openGame(page);
  await home(page);
  await settle(page);
  await page.mouse.click(195, 330);
  await sees(page, /^НЕ ХВАТАЕТ ЗВЁЗД$/);
  await settle(page);
  await tapText(page, PAY);
  await sees(page, /Цена попытки изменилась/);
  await settle(page);
  const at = await texts(page), words = at.find((t) => /Цена попытки/.test(clean(t.text)))!, pay = at.find((t) => PAY.test(clean(t.text)))!;
  expect(words.y + words.h, "the words end above the button").toBeLessThanOrEqual(pay.y);
  await tapText(page, PAY);
  await expect.poll(() => w.count("/api/tries/buy"), LONG).toBe(2);
  expect(w.of("/api/tries/buy")[1].body).toMatchObject({ count: 5, price: 150 });
});

test("a withdrawal refused because the stars went elsewhere: the window has the new numbers and keeps the words", async ({ page }) => {
  const state = stateBody({ stars: 600, withdraw: withdrawBody({ state: "ready", available: 600 }) });
  await installTelegram(page);
  await mockServer(page, state);
  await page.route("**/api/withdraw", (r) => {
    Object.assign(state, stateBody({ stars: 20, withdraw: withdrawBody({ state: "ready", available: 20 }) }));
    return json(r, { error: "below_min", message: "Для вывода нужно не меньше 100 звёзд." }, 400);
  });
  await openGame(page);
  await home(page);
  await go(page, "profile");
  await sees(page, /^к выводу$/i);
  await settle(page);
  await tapText(page, /^к выводу$/i);
  await sees(page, /^ВЫВЕСТИ 600/);
  await settle(page);
  await tapText(page, /^ВЫВЕСТИ 600/);
  await expect.poll(() => shows(page, /^ВЫВЕСТИ 600/), LONG).toBe(false);
  await sees(page, /Для вывода нужно не меньше/);
});

test("a refusal over the tallest window of the withdrawal: its title and cross stay on the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await installTelegram(page);
  await mockServer(page, stateBody({ stars: 12700, withdraw: withdrawBody({ state: "ready", available: 12700, min: 500, pending: 12700 }) }));
  await page.route("**/api/withdraw", (r) => json(r, { error: "notice", message: "Не сейчас" }, 400));
  await openGame(page);
  await home(page);
  await go(page, "profile");
  await sees(page, /^к выводу$/i);
  await settle(page);
  await tapText(page, /^к выводу$/i);
  await sees(page, /^ВЫВЕСТИ/);
  await settle(page);
  // (the profile under the window has a small «ВЫВЕСТИ» too: the button is the larger one)
  const cta = (await texts(page)).filter((t) => /^ВЫВЕСТИ/.test(t.text) && !t.off).sort((a, b) => b.px - a.px)[0];
  await page.mouse.click(cta.x + cta.w / 2, cta.y + cta.h / 2);
  await sees(page, /^Не сейчас$/);
  await settle(page);
  expect((await texts(page)).find((t) => t.text === "ВЫВОД ЗВЁЗД")!.y).toBeGreaterThan(20);
});

test("the profile left before its history came and opened again: the history is there", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  let n = 0;
  await page.route("**/api/wallet/history**", async (r) => {
    if (++n === 1) await new Promise((done) => setTimeout(done, 5000));
    await json(r, { items: [{ id: "s1", kind: "bought_tries", amount: 5, at: "2026-12-24T01:00:00Z" }], next: null }).catch(() => undefined);
  });
  await openGame(page);
  await home(page);
  await go(page, "profile");
  await settle(page);
  await back(page);
  await home(page);
  await settle(page);
  await go(page, "profile");
  await settle(page);
  await page.mouse.move(195, 500);
  await page.mouse.wheel(0, 3000);
  await sees(page, /^Куплены попытки$/);
});

test("chests left with Back: the next tap on the wheel opens them again and pays for nothing, and no price stands meanwhile", async ({ page }) => {
  test.slow();
  const w = watch(page), state = stateBody({ tries: 1, stars: 50, free: false });
  await installTelegram(page);
  await mockServer(page, state);
  const won = playBody({ videos: 1, product_name: "1 видео", cards: undefined, tries: 0, free: false, stars_balance: 50, chests: { count: 3, price: 120, left: 840 } });
  await page.route("**/api/play", (r) => ((state.tries.balance = 0), json(r, won)));
  const held = await withoutLooks(page);
  await openGame(page);
  await home(page);
  await held();
  await spinOnce(page, () => w.count("/api/play") > 0);
  await page.route("**/api/plays/last", (r) => json(r, won));
  await tapText(page, /^ОТКРЫТЬ СУНДУК/, 60_000);
  await sees(page, /^ОТКРЫТЬ ВСЕ$/);
  await settle(page);
  await back(page);
  await expect.poll(() => shows(page, /^ОТКРЫТЬ ВСЕ$/), LONG).toBe(false);
  await wheelWaits(page, /^50$/);
  expect(await shows(page, /^25$/), "the next tap costs nothing").toBe(false);
  const hub = (await hook<{ wheel: { x: number; y: number } }>(page, "spinShow"))!.wheel;
  await page.mouse.click(hub.x, hub.y);
  await sees(page, /^ОТКРЫТЬ ВСЕ$/, "the same chests");
  expect(w.count("/api/play"), "no new spin").toBe(1);
  expect(await shows(page, /^НЕ ХВАТАЕТ ЗВЁЗД$/), "nothing is sold over them").toBe(false);
  await settle(page);
  await back(page);
  await expect.poll(() => shows(page, /^ОТКРЫТЬ ВСЕ$/), LONG).toBe(false);
  await wheelWaits(page, /^50$/);
  await back(page);
  await home(page);
  await sees(page, /^ПРИЗ ЖДЁТ$/, "the home's button says it too");
});

test("the wheel: the answer of the last spin was lost and nothing is left; a tap on the home's wheel shows its prize and sells nothing", async ({ page }) => {
  test.slow();
  const w = watch(page), state = stateBody({ tries: 1, stars: 0, free: false });
  await installTelegram(page);
  await mockServer(page, state);
  let away = false;
  await page.route("**/api/state", (r) => (away ? r.abort("internetdisconnected") : json(r, state)));
  await page.route("**/api/play", (r) => ((away = true), r.abort("internetdisconnected")));
  await openGame(page);
  await home(page);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await expect.poll(() => w.count("/api/play"), LONG).toBe(3);
  state.tries.balance = 0;
  away = false;
  await page.route("**/api/play", (r) => json(r, playBody({ videos: 0, held: false, cards: undefined, won_tries: 2, tries: 2, sector: 1, product_name: "2 попытки", order_id: null, free: false, stars_balance: 0 })));
  await settle(page);
  await wake(page);
  await back(page);
  await home(page);
  await settle(page);
  await page.mouse.click(195, 376);
  await expect.poll(() => w.count("/api/play"), LONG).toBe(4);
  expect(new Set(w.of("/api/play").map((h) => h.body?.request_id)).size, "one spin").toBe(1);
  await expect.poll(() => shows(page, /ПОПЫТ/), { timeout: 60_000, message: "the window of its prize" }).toBe(true);
  expect(await shows(page, /^НЕ ХВАТАЕТ ЗВЁЗД$/)).toBe(false);
});

test("a lost answer that won a deck, with a gift of the days waiting: the deck comes, and the gift's window does not stand over it", async ({ page }) => {
  test.slow();
  const w = watch(page), state = stateBody({ tries: 1, stars: 0, free: false });
  await installTelegram(page);
  await mockServer(page, state);
  let last: object | null = null, asks = 0;
  await page.route("**/api/plays/last", (r) => (asks++, json(r, last)));
  await page.route("**/api/play", (r) => {
    last = playBody({ videos: 2, free: false, stars_balance: 0 });
    state.tries.balance = 0;
    return r.abort("connectionreset");
  });
  await openGame(page);
  await home(page);
  await page.mouse.click(195, 376);
  await expect.poll(() => shows(page, /^КОСТИ$/), LONG).toBe(false);
  await settle(page);
  // the gift of a play on another phone, not shown yet: the return check finds it, and it waits for the home
  last = playBody({ play_id: 5, held: false, cards: [], streak_days: 3, streak_gift: { kind: "try", amount: 1 } });
  const before = asks;
  // a return is not looked at while the lost spin is still asked for (services/game/sync.ts `onReturn`): the player comes back again (CI 2026-12-24)
  await expect.poll(async () => {
    if (asks === before) await wake(page);
    return asks;
  }, { ...LONG, intervals: [1000] }).toBeGreaterThan(before);
  await settle(page);
  const hub = (await hook<{ wheel: { x: number; y: number } }>(page, "spinShow"))!.wheel;
  await page.mouse.click(hub.x, hub.y);
  await expect.poll(() => w.count("/api/play"), LONG).toBeGreaterThan(0);
  await expect.poll(() => shows(page, /^ОСТАВИТЬ$/), { timeout: 60_000, message: "the deck" }).toBe(true);
  await page.waitForTimeout(3000);
  expect(await shows(page, /^ЗАБРАТЬ$/), "the gift's window over the deck").toBe(false);
});

test("the room: a spin whose answer was lost plays by itself once the server is back", async ({ page }) => {
  test.slow();
  const w = watch(page), state = stateBody({ keys: 1 });
  let away = false;
  await installTelegram(page);
  await mockServer(page, state);
  await page.route("**/api/state", (r) => (away ? r.abort("internetdisconnected") : json(r, state)));
  await page.route("**/api/room/spin", (r) => ((away = true), r.abort("internetdisconnected")));
  await openGame(page);
  await home(page);
  await go(page, "room");
  await page.waitForTimeout(2500);
  const hub = (await hook<{ x: number; y: number }>(page, "roomHub"))!;
  await page.mouse.click(hub.x, hub.y);
  await expect.poll(() => w.count("/api/room/spin"), LONG).toBe(3);
  await page.route("**/api/room/spin", (r) => json(r, { ...roomSpinBody, keys: 0, stars_balance: 40 }));
  Object.assign(state, { keys: 0, stars: 40, wallet: { play: 0, out: 40 } });
  away = false;
  await expect.poll(() => w.count("/api/room/spin"), LONG).toBe(4);
  expect(new Set(w.of("/api/room/spin").map((h) => h.body?.request_id)).size, "one spin").toBe(1);
  await expect.poll(() => shows(page, /ЗВЁЗД|ЗВЕЗДЫ|ЗВЕЗДА/i), { timeout: 60_000, message: "the window of its prize" }).toBe(true);
});

test("«ПОВТОРИТЬ» of the loading screen without a connection: the page stays and starts over once it is back", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  let away = true;
  await page.route("**/assets/main-*.js", (r) => (away ? r.abort("internetdisconnected") : r.continue()));
  await page.route("**/next/**", (r) => (away && r.request().method() === "HEAD" ? r.abort("internetdisconnected") : r.fallback()));
  await openGame(page);
  const words = page.locator("#lb-boot .stuck");
  await expect(words).toBeVisible(LONG);
  const opened = entries(page);
  await words.locator("button").click();
  await page.waitForTimeout(3000);
  expect(opened.length, "no start over into nothing").toBe(0);
  await expect(words).toBeVisible();
  const over = page.waitForEvent("load", LONG);
  away = false;
  await over;
  await home(page);
  expect(opened.length).toBe(1);
});

test("the connection is lost while the start's pictures come: «Нет связи», and the game starts by itself once it is back", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  let away = true;
  await page.route("**/next/assets/**", (r) => (away && /\.(webp|png|jpg|avif)(\?|$)/.test(r.request().url()) ? r.abort("internetdisconnected") : r.fallback()));
  await page.route("**/next/**", (r) => (away && r.request().method() === "HEAD" ? r.abort("internetdisconnected") : r.fallback()));
  await page.goto(`next/${QUERY}${HASH}`);
  await expect(downShown(page)).toBeVisible(LONG);
  await expect(downShown(page)).toContainText("Нет связи", LONG);
  const over = page.waitForEvent("load", LONG);
  away = false;
  await over;
  await home(page);
  await expect(page.locator(".dm-down")).toHaveCount(0);
});

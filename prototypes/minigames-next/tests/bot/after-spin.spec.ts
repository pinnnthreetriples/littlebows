// What follows a spin on the home, in the one order the player's prize and money need: the wheel stands, the window of the win, the
// chest, the gift of the day, its number in the counter, and only then the shop or the next spin. And what happens when it is broken
// off in the middle: a chest that cannot open, an answer that was lost, Back while the wheel turns.
import { test, expect, type Page } from "@playwright/test";
import { allFrames, errors, home, installTelegram, json, mockServer, openGame, playBody, settle, spinOnce, stateBody, tapText, texts, tgCalls, toasts, watch } from "./tg";

const LONG = { timeout: 60_000 };
const GIFT = { streak_bonus: 1, streak_days: 3, streak_gift: { kind: "try", amount: 1 } };
/** one video, held for the choice on its card */
const VIDEO = { videos: 1, product_name: "1 видео", cards: [{ id: 1, name: "Видео №1", peek: null }] };
/** nothing to choose: the window alone */
const TRIES = { videos: 0, won_tries: 2, order_id: null, held: false, cards: [], product_name: "" };
type Node = { label?: string; addChild(...c: Node[]): Node; children: Node[] };
type Page_ = { __probe: { hook(n: string): unknown; stage(): Node; texts(): { text: string; off: boolean; y: number }[]; back(): void; depth(): number }; __order: string[]; __chests: number };

const sees = (page: Page, re: RegExp) => async () => (await texts(page)).some((t) => !t.off && re.test(t.text.replace(/\s+/g, " ")));
const depth = (page: Page) => page.evaluate(() => (window as unknown as Page_).__probe.depth());
const back = (page: Page) => page.evaluate(() => (window as unknown as Page_).__probe.back());
const spins = (w: ReturnType<typeof watch>) => () => w.count("/api/play");

/** Writes down what is on the screen each time it changes: the window of the win, the card, the gift's window, the tries in the
 *  wheel's counter (the only number alone in the top line when the player has no stars). */
const follow = (page: Page) => page.evaluate(() => {
  const w = window as unknown as Page_;
  w.__order = [];
  setInterval(() => {
    const all = w.__probe.texts().filter((t) => !t.off).map((t) => ({ ...t, text: t.text.replace(/\s+/g, " ") }));
    const has = (re: RegExp) => all.some((t) => re.test(t.text));
    const tries = all.filter((t) => t.y < 60 && /^\d+$/.test(t.text)).map((t) => t.text);
    const now = has(/^ДНИ ПОДРЯД$/) ? "the gift" : has(/^Продать$/i) || w.__probe.hook("summary") ? "the chest" : has(/^(Открыть( сундук)?|Крутить ещё|Сколько видео\?)$/i) ? "the window" : tries.length === 2 ? `tries ${tries[1]}` : "";
    if (now && w.__order.at(-1) !== now) w.__order.push(now);
  }, 40);
});
const order = (page: Page) => page.evaluate(() => (window as unknown as Page_).__order);

async function start(page: Page, state = stateBody({ tries: 0, stars: 0 })): Promise<ReturnType<typeof watch>> {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page, state);
  return w;
}

test("the window, the chest, the gift of the day, its try in the counter: one after another, and nothing spins by itself", async ({ page }) => {
  await allFrames(page);
  test.slow();
  // the gift is two tries, so that its number is not taken for the day's free try: that one stands in the counter as «1» until the
  // answer of the play is read, and on a slow machine `follow` is there before it
  const state = stateBody({ tries: 0, stars: 0 }), w = await start(page, state), errs = errors(page);
  await page.route("**/api/play", (r) => {
    // the home asks for the state again every 45 s
    state.tries.balance = 2;
    state.games[0].free_available = false;
    return json(r, playBody({ ...VIDEO, ...GIFT, streak_gift: { kind: "try", amount: 2 }, tries: 2, stars_balance: 0 }));
  });
  await page.route("**/api/play/choose", (r) => json(r, { keys: 2 }));
  await openGame(page);
  await home(page);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await follow(page);
  await tapText(page, /^Открыть( сундук)?$/i, 60_000);
  await tapText(page, /^Продать$/i, 40_000);
  await tapText(page, /^К колесу$/i, 40_000);
  await expect.poll(sees(page, /^ДНИ ПОДРЯД$/), LONG).toBe(true);
  // read under the window that stands: between two windows the counter can be alone for less than a frame, and `follow` misses it
  const top = async () => (await texts(page)).filter((t) => !t.off && t.y < 60 && /^\d+$/.test(t.text)).map((t) => t.text);
  await expect.poll(async () => (await top()).length, LONG).toBe(2);
  await settle(page);
  expect((await top())[1], "the tries in the counter before the gift is taken").toBe("0");
  await tapText(page, /^Забрать$/);
  await expect.poll(async () => (await order(page)).at(-1), LONG).toBe("tries 2");
  // the tries of the gift are not in the counter before its window has given them (the old numbers flash by between the windows)
  expect((await order(page)).filter((x) => x !== "tries 0" && x !== "tries 1")).toEqual(["the window", "the chest", "the gift", "tries 2"]);
  // measures that nothing follows by itself: a fixed wait on purpose
  await page.waitForTimeout(2500);
  expect(w.count("/api/play"), "one press, one play").toBe(1);
  expect(await depth(page), "the wheel waits, nothing over it").toBe(2);
  expect(errs).toEqual([]);
});

test("«КРУТИТЬ ЕЩЁ»: the next spin waits for the gift of the day, then starts by itself, once", async ({ page }) => {
  test.slow();
  const w = await start(page);
  let n = 0;
  await page.route("**/api/play", (r) => json(r, ++n === 1 ? playBody({ ...TRIES, ...GIFT, tries: 3 }) : playBody({ ...TRIES, play_id: 42, tries: 4 })));
  await openGame(page);
  await home(page);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await tapText(page, /^Крутить ещё$/, 60_000);
  await expect.poll(sees(page, /^ДНИ ПОДРЯД$/), LONG).toBe(true);
  await page.waitForTimeout(1500);
  expect(w.count("/api/play"), "no spin under the gift's window").toBe(1);
  await tapText(page, /^Забрать$/);
  await expect.poll(spins(w), LONG).toBe(2);
  expect(new Set(w.of("/api/play").map((h) => h.body?.request_id)).size, "a play of its own").toBe(2);
  await expect.poll(sees(page, /^Крутить ещё$/), LONG).toBe(true);
  expect(w.count("/api/play"), "and no third").toBe(2);
});

test("a coupon's «КУПИТЬ»: the gift of the day first, the shop after it", async ({ page }) => {
  test.slow();
  const url = "https://t.me/shop_test_bot?start=videos", offer = { percent: 30, left: 86_400, scope: "video", won: true, options: [], tip: null, videos_url: url };
  const state = structuredClone(stateBody());
  for (const list of [state.games[0].tiers[0].sectors, state.games[0].tiers[0].prizes]) Object.assign(list[2], { videos: 0, discount: 30, coupon: true, name: "Купон 30%" });
  const w = await start(page, state);
  await page.route("**/api/play", (r) => json(r, playBody({ videos: 0, order_id: null, held: false, cards: [], discount: 30, coupon: true, product_name: "Купон 30%", offer, ...GIFT })));
  await openGame(page);
  await home(page);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await expect.poll(sees(page, /^Купить$/i), LONG).toBe(true);
  await page.waitForTimeout(1500);
  await tapText(page, /^Купить$/i);
  await expect.poll(sees(page, /^ДНИ ПОДРЯД$/), LONG).toBe(true);
  const left = async () => (await tgCalls(page)).filter((c) => c[0] === "openTelegramLink" || c[0] === "close").map((c) => c[0]);
  expect(await left(), "the game is not closed under the gift's window").toEqual([]);
  await tapText(page, /^Забрать$/);
  await expect.poll(left, LONG).toEqual(["openTelegramLink", "close"]);
});

/** The home looks every 45 s whether a deck waits on the server: that check is off here, so what comes back comes by itself. */
const noReturnCheck = (page: Page) => page.addInitScript(() => {
  const every = window.setInterval.bind(window) as (f: TimerHandler, ms?: number) => number;
  window.setInterval = ((f: TimerHandler, ms?: number) => (ms === 45_000 ? 0 : every(f, ms))) as typeof window.setInterval;
});

/** A sale's window closed with Back: its chests open all the same; closing them asks first, and only then they go back. */
test("a discount's window closed unopened opens its chests, and they ask before the discount burns", async ({ page }) => {
  const sale = { percent: 20, price: 3, unit: 2, state: "held", chest: null, bought: 0, taken: [], count: 3, peeks: ["", "", ""] };
  const state = structuredClone(stateBody());
  for (const list of [state.games[0].tiers[0].sectors, state.games[0].tiers[0].prizes]) Object.assign(list[2], { videos: 0, discount: 20, name: "Скидка 20%" });
  const w = await start(page, state);
  await page.route("**/api/play", (r) => json(r, playBody({ videos: 0, discount: 20, coupon: false, held: false, cards: undefined, product_name: "", sale })));
  await page.route("**/api/play/sale", (r) => json(r, { ...sale, state: "done" }));
  await openGame(page);
  await home(page);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await expect.poll(sees(page, /^Открыть сундуки$/), LONG).toBe(true);
  await page.waitForTimeout(1500);
  await back(page);
  await expect.poll(() => page.evaluate(() => !!(window as unknown as Page_).__probe.hook("sale")), LONG).toBe(true);
  await page.waitForTimeout(2500);
  expect(w.count("/api/play/sale"), "nothing is given up yet").toBe(0);
  const asking = () => page.evaluate(() => (window as unknown as Page_).__probe.hook("sale") as { answers: boolean; asking: boolean; buttons: { name: string; x: number; y: number }[] } | undefined);
  await expect.poll(async () => (await asking())?.answers, LONG).toBe(true);
  await back(page);
  await expect.poll(async () => (await asking())?.asking, LONG).toBe(true);
  await page.waitForTimeout(1500);
  const close = (await asking())!.buttons.find((b) => b.name === "closeSale")!;
  await page.mouse.click(close.x, close.y);
  await expect.poll(() => w.of("/api/play/sale").map((h) => h.body?.action), LONG).toEqual(["skip"]);
  await page.waitForTimeout(2500);
  expect(w.count("/api/play/sale")).toBe(1);
  expect(await page.evaluate(() => !!(window as unknown as Page_).__probe.hook("sale")), "no chests").toBe(false);
  expect(await depth(page)).toBe(2);
});

/** The chest cannot open `times` times (its host is not taken into the home's picture); the tries of it are counted. */
const breakChest = (page: Page, times: number) => page.evaluate((times) => {
  const w = window as unknown as Page_;
  const find = (n: Node): Node | null => (n.label === "home" ? n : n.children.map(find).find((x) => x) ?? null);
  const at = find(w.__probe.stage())!, add = at.addChild.bind(at);
  w.__chests = 0;
  at.addChild = (...c) => {
    // (Pixi adds several children by calling itself for each: only the call with the shade and the host is a chest)
    if (c.length > 1 && c.some((x) => x?.label === "chestHost") && ++w.__chests <= times) throw new Error("the chest broke (the test)");
    return add(...c);
  };
}, times);
const chests = (page: Page) => page.evaluate(() => (window as unknown as Page_).__chests);

for (const [times, what] of [[1, "it opens by itself a moment later"], [9, "it is tried once more, not without end"]] as const)
  test(`a won video's chest cannot open: the player is told, the server is asked what he has, and ${what}`, async ({ page }) => {
    test.slow();
    const w = await start(page);
    await noReturnCheck(page);
    const play = playBody({ ...VIDEO, tries: 0 });
    await page.route("**/api/play", (r) => json(r, play));
    await openGame(page);
    await home(page);
    await breakChest(page, times);
    await spinOnce(page, () => w.count("/api/play") > 0);
    // the server holds the video until its card is decided
    await page.route("**/api/plays/last", (r) => json(r, play));
    await expect.poll(sees(page, /^Открыть( сундук)?$/i), LONG).toBe(true);
    await page.waitForTimeout(1500);
    const [state0, last0] = [w.count("/api/state"), w.count("/api/plays/last")];
    await tapText(page, /^Открыть( сундук)?$/i);
    await expect.poll(async () => (await toasts(page)).length, LONG).toBeGreaterThan(0);
    await expect.poll(() => w.count("/api/state"), LONG).toBeGreaterThan(state0);
    await expect.poll(() => w.count("/api/plays/last"), LONG).toBeGreaterThan(last0);
    await expect.poll(() => chests(page), LONG).toBe(2);
    if (times === 1) return void (await expect.poll(sees(page, /^Продать$/i), LONG).toBe(true));
    // measures that a chest that never opens is not tried again and again: a fixed wait on purpose
    await page.waitForTimeout(6000);
    expect(await chests(page)).toBe(2);
    expect(await depth(page), "the wheel waits").toBe(2);
    expect(w.count("/api/play"), "nothing is paid again").toBe(1);
  });

test("the answer to the spin was lost but the server has played it: the video's chest opens by itself", async ({ page }) => {
  test.slow();
  const w = await start(page);
  await noReturnCheck(page);
  await page.route("**/api/play", (r) => r.abort("internetdisconnected"));
  await openGame(page);
  await home(page);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await page.route("**/api/plays/last", (r) => json(r, playBody(VIDEO)));
  await expect.poll(async () => (await toasts(page)).join(" | "), LONG).toMatch(/Нет связи/);
  await expect.poll(sees(page, /^Продать$/i), LONG).toBe(true);
});

test("Back while the wheel turns: the player stays with his spin, gets its window, and Back closes that alone", async ({ page }) => {
  test.slow();
  const w = await start(page);
  await page.route("**/api/play", (r) => json(r, playBody({ ...TRIES, tries: 2 })));
  await openGame(page);
  await home(page);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await expect.poll(() => page.evaluate(() => ((window as unknown as Page_).__probe.hook("spinShow") as { z: number }).z), LONG).toBeGreaterThan(0.5);
  for (let i = 0; i < 3; i++) {
    await back(page);
    await page.waitForTimeout(400);
    expect(await depth(page), "still in the wheel's game").toBe(2);
  }
  await expect.poll(sees(page, /^Крутить ещё$/), LONG).toBe(true);
  await page.waitForTimeout(1500);
  await back(page);
  await expect.poll(sees(page, /^Крутить ещё$/), LONG).toBe(false);
  expect(await depth(page)).toBe(2);
  // the wheel comes back to its place; the next Back is the way home
  await expect.poll(async () => {
    if ((await depth(page)) === 2) await back(page);
    return depth(page);
  }, { ...LONG, intervals: [700] }).toBe(1);
  await expect.poll(sees(page, /^Сапёр$/), LONG).toBe(true);
  expect(w.count("/api/play")).toBe(1);
});

test("a tap on the ruby while the camera still comes in: the wheel spins once it stands, with no second tap", async ({ page }) => {
  const w = await start(page);
  await page.route("**/api/play", (r) => json(r, playBody({ ...TRIES, tries: 2 })));
  await openGame(page);
  await home(page);
  await page.mouse.click(195, 376);
  await page.waitForTimeout(250);
  // in one go: a frame drawn between the look and the tap moves the ruby from under it
  await page.evaluate(() => {
    const at = ((window as unknown as Page_).__probe.hook("spinShow") as { wheel: { x: number; y: number } }).wheel, cv = document.querySelector("canvas")!;
    for (const [type, buttons] of [["pointerdown", 1], ["pointerup", 0]] as const)
      cv.dispatchEvent(new PointerEvent(type, { clientX: at.x, clientY: at.y, buttons, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true, bubbles: true }));
  });
  await expect.poll(spins(w), LONG).toBe(1);
  await expect.poll(sees(page, /^Крутить ещё$/), LONG).toBe(true);
  expect(w.count("/api/play")).toBe(1);
});

test("a second tap on the ruby while the server has not answered the first: it is not kept, and the next way into the wheel starts no spin", async ({ page }) => {
  test.slow();
  const state = stateBody({ tries: 5, stars: 0, free: false }), w = await start(page, state);
  let answer = (): void => {};
  const answered = new Promise<void>((go) => (answer = go));
  await page.route("**/api/play", async (r) => {
    await answered;
    state.tries.balance = 4;
    await json(r, playBody({ videos: 0, won_tries: 0, order_id: null, held: false, cards: [], product_name: "Пусто", free: false, tries: 4, stars_balance: 0 }));
  });
  await openGame(page);
  await home(page);
  await spinOnce(page, () => w.count("/api/play") > 0);
  const show = await page.evaluate(() => (window as unknown as Page_).__probe.hook("spinShow") as { z: number; wheel: { x: number; y: number } });
  expect(show.z, "the wheel still waits for the answer").toBe(0);
  await page.mouse.click(show.wheel.x, show.wheel.y);
  answer();
  const left = sees(page, /^Попыток осталось: 4$/);
  await expect.poll(left, LONG).toBe(true);
  await settle(page);
  await back(page);
  await expect.poll(left, LONG).toBe(false);
  // the wheel comes back to its place; the next Back is the way home
  await expect.poll(async () => {
    if ((await depth(page)) === 2) await back(page);
    return depth(page);
  }, { ...LONG, intervals: [700] }).toBe(1);
  await expect.poll(sees(page, /^Сапёр$/), LONG).toBe(true);
  await home(page);
  await page.mouse.click(195, 376);
  await expect.poll(() => depth(page), LONG).toBe(2);
  await expect.poll(sees(page, /^Сапёр$/), LONG).toBe(false);
  await settle(page);
  // measures that nothing starts by itself once the camera stands: a fixed wait on purpose
  await page.waitForTimeout(3000);
  expect(w.count("/api/play"), "no spin without a tap").toBe(1);
  // and the wheel does wait for a tap: the next one spins
  await page.mouse.click(show.wheel.x, show.wheel.y);
  await expect.poll(spins(w), LONG).toBe(2);
});

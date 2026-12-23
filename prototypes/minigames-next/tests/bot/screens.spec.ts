// The editor's tab «ЭКРАНЫ» (owner 2026-12-23): every state of every screen a tap away, «Всегда как новичок», the crown that brings the
// list back. What it promises: a made-up player is on the page alone, so nothing that changes anything reaches the server.
import { test, expect, type Page } from "@playwright/test";
import { adminServer } from "./owner";
import { HASH, QUERY, backHome, errors, go, home, installTelegram, json, mockServer, openGame, playBody, settle, spinOnce, stateBody, tapText, texts, watch } from "./tg";

const LONG = { timeout: 30_000 };
const shows = async (page: Page, re: RegExp): Promise<boolean> => (await texts(page)).some((t) => re.test(t.text.replace(/\s+/g, " ")));
const sees = (page: Page, re: RegExp, what = String(re)) => expect.poll(() => shows(page, re), { ...LONG, message: what }).toBe(true);
/** the crown at the left edge, on a 390×844 screen */
async function list(page: Page): Promise<void> {
  await page.mouse.click(14, 253);
  await sees(page, /^ЭКРАНЫ$/, "the list of screens");
  await settle(page);
}
/** scrolls the list to the button and taps it */
async function open(page: Page, re: RegExp): Promise<void> {
  await expect.poll(async () => {
    const t = (await texts(page)).find((x) => re.test(x.text));
    if (!t) return false;
    if (t.y > 60 && t.y + t.h < 780) return true;
    await page.mouse.move(195, 420);
    await page.mouse.wheel(0, t.y - 420);
    await settle(page);
    return false;
  }, { ...LONG, message: `the button ${re}` }).toBe(true);
  await tapText(page, re);
}
async function start(page: Page, storage: Record<string, string>, state = stateBody({ admin: true, tries: 7, stars: 30, free: false })): Promise<void> {
  await page.addInitScript((o) => Object.entries(o).forEach(([k, v]) => localStorage.getItem(k) ?? localStorage.setItem(k, v)), storage);
  await adminServer(page, state);
  await page.route("**/api/admin/practice", (r) => json(r, { peeks: [], chest_price: 120, video_stars: 60 }));
  await openGame(page);
  await home(page);
}

test("screens: the days in a row, a purchase and a withdrawal are seen and pressed, and nothing reaches the server", async ({ page }) => {
  test.slow();
  const w = watch(page), errs = errors(page);
  await start(page, { lbPractice: "1" });
  await list(page);
  expect(w.count("/api/admin/editor"), "the list needs nothing of the server").toBe(0);

  await open(page, /^День 7$/);
  await sees(page, /^\+1 КЛЮЧ$/, "the seventh day's gift");
  await tapText(page, /^ЗАБРАТЬ$/);
  await expect.poll(() => shows(page, /^ЗАБРАТЬ$/), LONG).toBe(false);
  await list(page);

  await open(page, /^Купить попытки$/);
  await tapText(page, /^ОПЛАТИТЬ$/);
  await page.waitForTimeout(1500);
  await list(page);

  await open(page, /^Можно вывести$/);
  await tapText(page, /^ВЫВЕСТИ$/);
  await page.waitForTimeout(1500);
  await list(page);

  await open(page, /^Супер-приз: готов$/);
  await tapText(page, /^ЗАБРАТЬ$/);
  await page.waitForTimeout(1500);
  await list(page);

  await open(page, /^Окно открыто$/);
  await sees(page, /^ПОЕХАЛИ$/, "the withdrawal's window opens in the room");
  await list(page);

  expect(w.api.filter((h) => h.method !== "GET").map((h) => `${h.method} ${h.path}`), "no request that changes anything").toEqual([]);
  // his own numbers come back
  await page.mouse.move(195, 420);
  await page.mouse.wheel(0, -9000);
  await settle(page);
  await tapText(page, /^ВЕРНУТЬ МОИ ЧИСЛА$/);
  await backHome(page);
  await sees(page, /^7$/, "the server's tries");
  expect(errs).toEqual([]);
});

test("screens: «Всегда как новичок» opens the game as a newcomer sees it, each time, until it is switched off", async ({ page }) => {
  test.slow();
  const w = watch(page);
  await start(page, { lbPractice: "1" });
  await sees(page, /РЕЖИМ ВЛАДЕЛЬЦА/, "the owner's own practice says so");
  await list(page);
  const row = (await texts(page)).find((t) => t.text === "Всегда как новичок")!;
  await page.mouse.click(303, row.y + row.h / 2);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lbNewbie")), LONG).toBe("1");
  for (const time of ["first", "second"]) {
    await page.reload();
    await home(page);
    await sees(page, /^ДОБРО ПОЖАЛОВАТЬ$/, `the lesson, the ${time} time`);
    expect(await shows(page, /^БЕСПЛАТНО$/), "the day's free try").toBe(true);
    expect(await shows(page, /РЕЖИМ ВЛАДЕЛЬЦА/), "the page is a newcomer's").toBe(false);
  }
  await list(page);
  const off = (await texts(page)).find((t) => t.text.endsWith("Режим владельца"))!;
  await page.mouse.click(303, off.y + off.h / 2);
  await expect.poll(() => page.evaluate(() => [localStorage.getItem("lbNewbie"), localStorage.getItem("lbPractice")]), LONG).toEqual(["0", "0"]);
  expect(w.api.filter((h) => h.method !== "GET").map((h) => `${h.method} ${h.path}`)).toEqual([]);
});

test("screens: a player who writes the switches on his device, or comes by a link with switches in it, gets the real game", async ({ page }) => {
  test.slow();
  const w = watch(page);
  await page.addInitScript(() => ["lbPractice", "lbNewbie", "lbOwner", "lbDemo"].forEach((k) => (localStorage.setItem(k, "1"), sessionStorage.setItem(k, "1"))));
  await installTelegram(page);
  await mockServer(page, stateBody({ tries: 7, free: false }));
  await page.goto(`next/${QUERY}&demo=1&owner=1&practice=1&newbie=1&lbPractice=1&tries=99&stars=999&keys=9&free=1&secret=1&sapper=1&edit=1&to=3${HASH}`);
  await home(page);
  expect(await shows(page, /^7$/), "his own tries").toBe(true);
  expect(await shows(page, /РЕЖИМ ВЛАДЕЛЬЦА/), "no owner's tag").toBe(false);
  expect((await texts(page)).filter((t) => /^СКОРО$/.test(t.text)), "both games the server did not open stay closed").toHaveLength(2);
  await spinOnce(page, () => w.count("/api/play") > 0);
  expect(Object.keys(w.of("/api/play")[0].body as object).sort(), "the play says nothing of its prize").toEqual(["deck", "game_id", "request_id", "tier_id"]);
  expect(w.api.filter((h) => h.path.startsWith("/api/admin/")), "the owner's side is not asked").toEqual([]);
});

test("screens: a player who alters the server's answer into an owner's gets a page of made-up numbers, no owner's file and nothing on the server", async ({ page }) => {
  test.slow();
  const w = watch(page), files: string[] = [];
  page.on("request", (r) => void (new URL(r.url()).pathname.includes("/owner/") && files.push(r.url())));
  await page.addInitScript(() => localStorage.getItem("lbPractice") ?? localStorage.setItem("lbPractice", "1"));
  await installTelegram(page);
  await mockServer(page, stateBody({ admin: true, tries: 0, stars: 0, free: false }));
  await page.route("**/api/admin/**", (r) => json(r, { error: "forbidden", message: "Это доступно только администратору." }, 403));
  await openGame(page);
  await home(page);
  // the wheel turns for him and shows a prize that nobody gave
  await page.mouse.click(195, 376);
  await expect.poll(async () => {
    const s = await show(page);
    if (!s.asked) await page.mouse.click(s.wheel.x, s.wheel.y);
    return !!(await show(page)).asked;
  }, { ...LONG, intervals: [1500] }).toBe(true);
  await sees(page, /^(ВИДЕО!|ПОПЫТКИ!|СКИДКА|НЕ ПОВЕЗЛО)$/, "the window of the prize");
  expect(files, "the owner's file is not even asked for without the server's key").toEqual([]);
  expect(w.api.filter((h) => h.method !== "GET").map((h) => h.path), "a made-up play asks for nothing").toEqual([]);
  await page.evaluate(() => localStorage.setItem("lbPractice", "0"));
  await page.reload();
  await home(page);
  expect(await shows(page, /^0 ПОПЫТОК$/), "the account is as it was").toBe(true);
});

interface Show { asked: boolean; wheel: { x: number; y: number }; pickAt: { x: number; y: number }; pick: number; under: number }
const show = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): Show } }).__probe.hook("spinShow"));
const top = async (page: Page): Promise<void> => {
  await page.mouse.move(195, 420);
  await page.mouse.wheel(0, -9000);
  await settle(page);
};

test("screens: «ВЕРНУТЬ МОИ ЧИСЛА» gives the owner his own numbers, also from «Всегда как новичок», and no sector stays picked unseen", async ({ page }) => {
  test.slow();
  await start(page, { lbPractice: "1" });
  // a sector picked on the owner's own wheel
  await tapText(page, /^КРУТИТЬ$/);
  await expect.poll(async () => {
    const s = await show(page);
    if (s.pick < 0) await page.mouse.click(s.pickAt.x, s.pickAt.y);
    return (await show(page)).pick;
  }, { ...LONG, intervals: [1500] }).toBeGreaterThanOrEqual(0);
  const picked = (await show(page)).pick;
  await list(page);
  const row = (await texts(page)).find((t) => t.text === "Всегда как новичок")!;
  await page.mouse.click(303, row.y + row.h / 2);
  await open(page, /^Крутить за звёзды$/);
  await sees(page, /^120$/, "the made-up player's stars");
  await list(page);
  await top(page);
  await tapText(page, /^ВЕРНУТЬ МОИ ЧИСЛА$/);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lbNewbie")), LONG).toBe("0");
  await backHome(page);
  await sees(page, /^7$/, "the server's tries");
  expect((await show(page)).pick, "no sector is marked").toBe(-1);
  // chance is pinned to another sector than the one picked before
  await page.evaluate((k) => (Math.random = () => k), picked === 4 ? 0.1 : 0.55);
  await tapText(page, /^КРУТИТЬ$/);
  await expect.poll(async () => {
    const s = await show(page);
    if (!s.asked) await page.mouse.click(s.wheel.x, s.wheel.y);
    return !!(await show(page)).asked;
  }, { ...LONG, intervals: [1500] }).toBe(true);
  await sees(page, /^(ВИДЕО!|ПОПЫТКИ!|СКИДКА|НЕ ПОВЕЗЛО)$/, "the window of the prize");
  expect((await show(page)).under, "the wheel does not go to the sector picked before").not.toBe(picked);
});

test("screens: what is not saved in the editor is asked about before a state opens", async ({ page }) => {
  test.slow();
  await start(page, { lbPractice: "1" });
  await list(page);
  await tapText(page, /^КОМНАТА$/);
  await sees(page, /^\+ СЕКТОР$/);
  await settle(page);
  await tapText(page, /^\+ СЕКТОР$/);
  await sees(page, /^5 из 8$/, "a change that is not saved");
  await tapText(page, /^ЭКРАНЫ$/);
  await settle(page);
  await open(page, /^Ничего нет$/);
  await sees(page, /^Изменения не сохранены/, "the question");
  await tapText(page, /^ОСТАТЬСЯ$/);
  await expect.poll(() => shows(page, /^Изменения не сохранены/), LONG).toBe(false);
  await tapText(page, /^КОМНАТА$/);
  await sees(page, /^5 из 8$/, "the change is still there");
  await settle(page);
  await tapText(page, /^ЭКРАНЫ$/);
  await settle(page);
  await open(page, /^Ничего нет$/);
  await tapText(page, /^ВЫЙТИ$/);
  await sees(page, /^0 ПОПЫТОК$/, "the state itself");
});

test("screens: a window whose code comes late never lands on the list", async ({ page }) => {
  test.slow();
  let come = (): void => undefined;
  const held = new Promise<void>((r) => (come = r));
  await page.route(/assets\/withdraw-.*\.js/, async (r) => {
    await held;
    await r.continue();
  });
  await start(page, { lbPractice: "1" });
  await list(page);
  await open(page, /^Осталось 14 дней$/);
  await page.waitForTimeout(1500);
  await page.mouse.click(14, 253); // the crown, if it is there already
  await page.waitForTimeout(2500);
  come();
  await sees(page, /^ОСТАЛОСЬ$/, "the window itself");
  expect(await shows(page, /^ЭКРАНЫ$/), "it stands over the home").toBe(false);
});

test("screens: a real game still unanswered is waited for: its answer does not change the made-up player", async ({ page }) => {
  test.slow();
  const w = watch(page);
  await start(page, {}, stateBody({ admin: true, tries: 7, stars: 30, free: false, sapper: true }));
  let answered = false;
  await page.route("**/api/play", async (r) => {
    await new Promise((x) => setTimeout(x, 8000));
    await json(r, playBody({ game_id: 3, tier_id: 3, params: { reveal: [0, 0, 0] }, sector: 0, tries: 6, stars_balance: 30 }));
    answered = true;
  });
  await tapText(page, /^САПЁР$/);
  await sees(page, /^КАК ИГРАТЬ$/);
  await tapText(page, /^ИГРАТЬ$/);
  await expect.poll(async () => {
    const h = await page.evaluate(() => (window as unknown as { __probe: { hook(n: string): { hats: { x: number; y: number }[] } } }).__probe.hook("sapper").hats[4]);
    await page.mouse.click(h.x, h.y);
    return w.count("/api/play");
  }, { ...LONG, intervals: [700] }).toBe(1);
  await backHome(page);
  await go(page, "profile");
  await expect.poll(async () => {
    if (!(await shows(page, /^ЭКРАНЫ$/))) await page.mouse.click(353, 41); // the gear
    return shows(page, /^ЭКРАНЫ$/);
  }, { ...LONG, intervals: [1500] }).toBe(true);
  await settle(page);
  await tapText(page, /^ЭКРАНЫ$/);
  await settle(page);
  expect(answered, "the server has not answered yet").toBe(false);
  await open(page, /^Ничего нет$/);
  await sees(page, /^0 ПОПЫТОК$/, "the made-up player");
  expect(answered, "the answer came before him").toBe(true);
  const before = w.api.filter((h) => h.method !== "GET").length;
  await page.waitForTimeout(3000);
  expect(await shows(page, /^0 ПОПЫТОК$/), "he keeps his numbers").toBe(true);
  expect(w.api.filter((h) => h.method !== "GET").length, "nothing goes to the server while he is on the screen").toBe(before);
});

test("screens: the owner's practice sends no events, not even the start's own; a coupon counts the shop's price", async ({ page }) => {
  test.slow();
  const w = watch(page);
  await page.route("**/api/events", (r) => r.fulfill({ status: 204 }));
  await start(page, { lbPractice: "1" }, stateBody({ admin: true, tries: 7, free: false, events: true }));
  await list(page);
  await open(page, /^Купон 25/);
  await sees(page, /^СКОЛЬКО ВИДЕО\?$/);
  await sees(page, /^180$/, "three videos of 60 stars");
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(500);
  expect(w.count("/api/events")).toBe(0);
});

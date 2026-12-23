// The editor's tab «ЭКРАНЫ» (owner 2026-12-23): every state of every screen a tap away, «Всегда как новичок», the crown that brings the
// list back. What it promises: a made-up player is on the page alone, so nothing that changes anything reaches the server.
import { test, expect, type Page } from "@playwright/test";
import { adminServer } from "./owner";
import { backHome, errors, home, installTelegram, json, mockServer, openGame, settle, stateBody, tapText, texts, watch } from "./tg";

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

test("screens: a player who writes the switches on his device gets the real game and nothing of the owner's", async ({ page }) => {
  const w = watch(page);
  await page.addInitScript(() => (localStorage.setItem("lbPractice", "1"), localStorage.setItem("lbNewbie", "1")));
  await installTelegram(page);
  await mockServer(page, stateBody({ tries: 7, free: false }));
  await openGame(page);
  await home(page);
  expect(await shows(page, /^7$/), "his own tries").toBe(true);
  expect(w.count("/api/admin/module"), "the owner's file is not asked for").toBe(0);
});

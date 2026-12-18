// Every way into the Mini App: the old address, the previews («Пробники») and their owner's tools, the web version's session, the
// editor (its file comes by a signed address). The game's own start is in start.spec.ts.
import { test, expect, type Page } from "@playwright/test";
import { HASH, QUERY, UNAUTHORIZED, downShown, errors, go, home, installBrowser, installTelegram, isReady, json, mockServer, openGame, settle, stateBody, tapText, texts, tgCalls, watch } from "./tg";
import { adminServer, openSamples, samplesBody } from "./owner";

const bought = async (page: Page) => (await tgCalls(page)).filter((c) => c[0] === "openTelegramLink" || c[0] === "close");
const signIns = (page: Page): string[] => {
  const out: string[] = [];
  page.on("request", (r) => new URL(r.url()).pathname.startsWith("/api/") && out.push(r.headers().authorization ?? ""));
  return out;
};

for (const path of ["", "index.html"]) {
  test(`the old address /${path} opens the game, query and hash kept`, async ({ page }) => {
    await installTelegram(page);
    await mockServer(page);
    await page.goto(`${path}${QUERY}${HASH}`);
    await home(page);
    const u = new URL(page.url());
    expect([u.pathname, u.search, u.hash]).toEqual(["/next/v/test/index.html", QUERY, HASH]);
  });
}

test("the previews: a player watches one and goes to buy, without a word to the game, which is closed", async ({ page }) => {
  const errs = errors(page);
  const w = watch(page);
  const videos: string[] = [];
  page.on("request", (r) => r.url().includes("/media/") && r.url().endsWith(".mp4") && videos.push(r.url()));
  await installTelegram(page);
  await page.route("**/api/**", (r) => json(r, { error: "not_found" }, 404));
  await page.route("**/api/samples", (r) => json(r, samplesBody({ game: false })));
  await openSamples(page);
  await expect(page.locator(".sm-tile")).toHaveCount(2);
  expect(w.api.map((h) => h.path)).toEqual(["/api/samples"]);
  expect(videos, "no video before its sheet opens").toEqual([]);
  await page.locator(".sm-tile").first().click();
  const sheet = page.locator(".dm-sheet");
  await expect(sheet).toContainText("Описание первого");
  await expect.poll(() => videos.length).toBeGreaterThan(0);
  await sheet.getByRole("button", { name: "КУПИТЬ ВИДЕО" }).click();
  await expect.poll(() => bought(page)).toEqual([["openTelegramLink", "https://t.me/bottest?start=videos"], ["close"]]);
  await expect(page.locator("video"), "the video is dropped with its sheet").toHaveCount(0);
  expect(errs).toEqual([]);
});

test("the previews: the arrow goes to the game when there is one, an empty list says so", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  await page.route("**/api/samples", (r) => json(r, samplesBody({ samples: [] })));
  await openSamples(page);
  await expect(page.getByText("Пробники скоро появятся")).toBeVisible();
  await page.getByRole("button", { name: "Назад" }).click();
  await page.waitForURL((u) => !u.searchParams.has("p"), { timeout: 15_000 });
  await home(page);
  const u = new URL(page.url());
  expect([u.search, u.hash]).toEqual([QUERY, HASH]);
});

test("the previews: the owner edits, moves, hides, deletes and adds them; «edit» in the address opens its sheet", async ({ page }) => {
  const w = watch(page);
  const asked = await adminServer(page);
  await openSamples(page, "&edit=2");
  const sheet = page.locator(".dm-sheet.on");
  await expect(sheet.getByLabel("НАЗВАНИЕ")).toHaveValue("Второй");
  await sheet.getByLabel("НАЗВАНИЕ").fill("Новое имя");
  await sheet.getByRole("radio", { name: "ВЫКЛ" }).click();
  await sheet.getByRole("button", { name: "СОХРАНИТЬ" }).click();
  await expect.poll(() => w.of("/api/admin/samples/2").map((h) => [h.method, h.body])).toEqual([["PATCH", { title: "Новое имя", description: "", visible: false }]]);
  await expect(page.locator(".sm-item").nth(1)).toContainText("СКРЫТ");
  await expect(page.locator(".dm-sheet")).toHaveCount(0);
  await page.locator(".sm-item").first().getByRole("button", { name: "Ниже" }).click();
  await expect.poll(() => w.of("/api/admin/samples/1/move").map((h) => h.body)).toEqual([{ direction: "down" }]);
  await page.getByRole("button", { name: "+ ПРОБНИК" }).click();
  await expect(page.locator(".dm-sheet.on")).toContainText("ПРИШЛИ ВИДЕО БОТУ");
  expect(w.of("/api/admin/samples/wait").map((h) => h.body)).toEqual([{ kind: "new" }]);
  await page.getByRole("button", { name: "В ЧАТ С БОТОМ" }).click();
  await expect.poll(() => bought(page)).toEqual([["close"]]);
  expect(asked.files, "the owner's file came once, with its key").toEqual(["?k=test-key"]);
});

test("the web version: the session in the address signs every call, leaves the address, stays for the next visit", async ({ page }) => {
  const signed = signIns(page);
  await installBrowser(page);
  await mockServer(page);
  await page.goto("next/#dc=web.1-a_b");
  await home(page);
  expect(new URL(page.url()).hash).toBe("");
  await page.goto("next/");
  await home(page);
  expect([...new Set(signed)]).toEqual(["dcs web.1-a_b"]);
});

test("the web version: a session the server ended says so and is forgotten", async ({ page }) => {
  await installBrowser(page);
  await page.route("**/api/**", (r) => json(r, UNAUTHORIZED, 401));
  await page.goto("next/#dc=web.1-a_b");
  await expect(downShown(page)).toContainText("Открой игру из бота", { timeout: 30_000 });
  expect(await page.evaluate(() => localStorage.getItem("lb_dc_session"))).toBeNull();
});

// The editor is drawn on the canvas: the checks read its texts through the probe and tap where they stand.
const shows = async (page: Page, re: RegExp): Promise<boolean> => (await texts(page)).some((t) => re.test(t.text));
/** from the home: the profile, its gear (it has no text: its place on a 390×844 screen), the editor with its tabs */
async function openEditor(page: Page): Promise<void> {
  await go(page, "profile");
  await settle(page);
  await page.waitForTimeout(1000);
  await page.mouse.click(353, 41);
  await expect.poll(() => shows(page, /^НАСТРОЙКИ$/), { timeout: 30_000, message: "the editor's tabs" }).toBe(true);
  await settle(page);
}
/** the line of the setting named `name`: its name, and the «?» at the end of the line */
async function line(page: Page, name: RegExp): Promise<{ y: number; end: number }> {
  let found: { y: number; end: number } | undefined;
  await expect.poll(async () => {
    const all = await texts(page);
    const t = all.find((x) => name.test(x.text) && !x.off);
    const q = t && all.find((x) => x.text === "?" && Math.abs(x.y + x.h / 2 - (t.y + t.h / 2)) < 12);
    if (t && q) found = { y: t.y + t.h / 2, end: q.x + q.w / 2 };
    return !!found;
  }, { timeout: 20_000, message: `a setting ${name}` }).toBe(true);
  return found!;
}
/** taps the control of a setting (the value's box or the switch: it ends 20 px before the «?»'s middle) and waits for what it does */
async function tapControl(page: Page, name: RegExp): Promise<void> {
  const l = await line(page, name);
  await page.mouse.click(l.end - 40, l.y);
  await page.waitForTimeout(900);
}
/** types a number on the open keys' sheet and takes it */
async function typeNumber(page: Page, n: string): Promise<void> {
  await expect.poll(() => shows(page, /^ГОТОВО$/), { message: "the keys' sheet" }).toBe(true);
  await page.keyboard.type(n);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(900);
}

test("the editor: its file comes by the signed address; a scenario and a setting are saved", async ({ page }) => {
  const errs = errors(page);
  const w = watch(page);
  const asked = await adminServer(page);
  await openGame(page);
  await home(page);
  expect(asked.files, "nobody asks for the owner's file before the gear").toEqual([]);
  await openEditor(page);
  for (const re of [/^КОЛЕСО$/, /^КОМНАТА$/, /^НОВИЧКИ$/, /^0,40$/, /^за попытку$/, /^Не выпадает: мало видео$/]) expect(await shows(page, re), String(re)).toBe(true);
  expect(asked.files).toEqual(["?k=test-key"]);

  await tapText(page, /^НОВИЧКИ$/);
  await tapText(page, /^Короткий/);
  await tapText(page, /^Пусто$/);
  await expect.poll(() => shows(page, /^На шаге 2 у игрока не останется попыток/)).toBe(true);
  await tapText(page, /^\+3$/);
  await page.waitForTimeout(500);
  await tapText(page, /^\+ ШАГ$/);
  await page.waitForTimeout(500);
  await tapText(page, /^СОХРАНИТЬ$/);
  await expect.poll(() => w.of("/api/admin/scenarios/2").map((h) => h.body)).toEqual([{ title: "Короткий", steps: ["try3", "try1", "video"] }]);
  await page.waitForTimeout(900);
  await tapText(page, /^Первый день$/);
  await expect.poll(() => shows(page, /^КОПИРОВАТЬ$/)).toBe(true);
  expect(await shows(page, /^УДАЛИТЬ$/), "a played one is only switched and copied").toBe(false);

  await tapText(page, /^НАСТРОЙКИ$/);
  await tapControl(page, /^С какого часа/);
  await typeNumber(page, "20");
  await expect.poll(() => w.of("/api/admin/settings").map((h) => h.body)).toEqual([{ reminder_hour: 20 }]);
  await tapControl(page, /^Сапёр для игроков$/);
  await expect.poll(() => w.of("/api/admin/settings").map((h) => h.body)).toEqual([{ reminder_hour: 20 }, { sapper_enabled: true }]);
  expect(errs).toEqual([]);
});

test("the wheel tab: a prize opens on a tap; a number saves once, a number past the range saves nothing", async ({ page }) => {
  const errs = errors(page);
  const w = watch(page);
  await adminServer(page);
  await openGame(page);
  await home(page);
  await openEditor(page);
  expect(await shows(page, /^Вес за купленную$/), "closed: no settings of a prize").toBe(false);
  await tapText(page, /^1 попытка$/);
  await tapControl(page, /^Вес$/);
  await typeNumber(page, "26");
  await expect.poll(() => w.of("/api/admin/prizes/2").map((h) => h.body)).toEqual([{ weight: 26 }]);
  await tapControl(page, /^Вес за купленную$/);
  await typeNumber(page, "100");
  await expect.poll(() => w.of("/api/admin/prizes/2").map((h) => h.body)).toEqual([{ weight: 26 }, { paid_weight: 100 }]);
  await tapControl(page, /^Вес за купленную$/);
  await typeNumber(page, "0101"); // the fourth digit does not fit: 101 is past the range
  expect((await texts(page)).filter((t) => /^От 0 до 100$/.test(t.text)), "the range under the value, and the refusal").toHaveLength(2);
  expect(w.of("/api/admin/prizes/2"), "101 is past the most: nothing sent").toHaveLength(2);
  expect(errs).toEqual([]);
});

test("the editor, room: the withdrawal's days and least balance are shown, bounded and saved with the rest", async ({ page }) => {
  const w = watch(page);
  await adminServer(page);
  await openGame(page);
  await home(page);
  await openEditor(page);
  await tapText(page, /^КОМНАТА$/);
  await expect.poll(() => shows(page, /^ВЫВОД ЗВЁЗД$/)).toBe(true);
  const puts = () => w.of("/api/admin/room").filter((h) => h.method === "PUT");
  await page.mouse.move(195, 500);
  await page.mouse.wheel(0, 400);
  await settle(page);
  await tapText(page, /^СОХРАНИТЬ$/);
  await page.waitForTimeout(900);
  expect(puts(), "nothing changed: nothing to save").toHaveLength(0);
  await tapControl(page, /^Срок, дней$/);
  await typeNumber(page, "0");
  expect(await shows(page, /^От 1 до 365$/), "out of bounds: the keys say the range and stay").toBe(true);
  await typeNumber(page, "30");
  await tapControl(page, /^Минимум, звёзд$/);
  await typeNumber(page, "250");
  await tapText(page, /^СОХРАНИТЬ$/);
  await expect.poll(() => puts().length).toBe(1);
  const sent = puts()[0].body as Record<string, unknown>;
  expect([sent.withdraw_days, sent.withdraw_min, sent.spin_price, sent.packs]).toEqual([30, 250, 25, [50, 100]]);
});

test("an empty wheel: the owner opens the editor from the «nothing to win» screen", async ({ page }) => {
  const w = watch(page);
  await adminServer(page, stateBody({ admin: true, wheel: "none" }));
  await openGame(page);
  await expect(downShown(page)).toContainText("Сейчас нечего выиграть", { timeout: 30_000 });
  await downShown(page).getByRole("button", { name: "РЕДАКТОР" }).click();
  // the game has not started, so the probe is not there: the editor is known by what it asks the server for
  await expect.poll(() => w.count("/api/admin/editor"), { timeout: 30_000, message: "the editor asked for its data" }).toBe(1);
  await expect(downShown(page), "the editor is on the canvas, the screen over it is gone").toBeHidden();
  await page.route("**/api/state", (r) => json(r, stateBody({ admin: true })));
  await page.waitForTimeout(3000); // the screen comes in
  await page.mouse.click(37, 65); // the back arrow
  // the page starts over: a look at it while it is leaving finds no page
  await expect.poll(() => isReady(page).catch(() => false), { timeout: 60_000 }).toBe(true);
});

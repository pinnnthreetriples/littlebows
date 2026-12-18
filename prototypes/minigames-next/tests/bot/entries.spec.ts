// Every way into the Mini App: the old address, the previews («Пробники») and their owner's tools, the web version's session, the
// editor (its file comes by a signed address). The game's own start is in start.spec.ts.
import { test, expect, type Page } from "@playwright/test";
import { HASH, QUERY, UNAUTHORIZED, downShown, errors, go, home, installBrowser, installTelegram, isReady, json, mockServer, openGame, settle, stateBody, tgCalls, watch } from "./tg";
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

test("the editor: its file comes by the signed address; a scenario and a setting are saved", async ({ page }) => {
  const errs = errors(page);
  const w = watch(page);
  const asked = await adminServer(page);
  await openGame(page);
  await home(page);
  expect(asked.files, "nobody asks for the owner's file before the gear").toEqual([]);
  await go(page, "profile");
  await settle(page);
  await page.waitForTimeout(1000);
  await page.mouse.click(353, 41); // the gear has no text: its place on a 390×844 screen
  const editor = page.getByRole("dialog", { name: "РЕДАКТОР" });
  await expect(editor.getByRole("tab")).toHaveCount(4);
  await expect(editor.locator(".ed-tile").first()).toContainText("0,40видео за попытку");
  await expect(editor).toContainText("Не выпадает: в архиве мало видео");
  expect(asked.files).toEqual(["?k=test-key"]);

  await editor.getByRole("tab", { name: "НОВИЧКИ" }).click();
  const card = editor.locator("[data-id='2']");
  const save = card.getByRole("button", { name: "СОХРАНИТЬ" });
  await expect(save).toBeDisabled();
  await card.getByRole("radio", { name: "Пусто" }).click();
  await expect(card).toContainText("На шаге 2 у игрока не останется попыток");
  await card.getByRole("radio", { name: "+3" }).click();
  await card.getByRole("button", { name: "+ ШАГ" }).click();
  await save.click();
  await expect.poll(() => w.of("/api/admin/scenarios/2").map((h) => h.body)).toEqual([{ title: "Короткий", steps: ["try3", "try1", "video"] }]);
  await expect(editor.locator("[data-id='1']").getByRole("button", { name: "УДАЛИТЬ" }), "a played one is only switched and copied").toHaveCount(0);

  await editor.getByRole("tab", { name: "НАСТРОЙКИ" }).click();
  const hour = editor.getByLabel("С КАКОГО ЧАСА");
  await hour.fill("20");
  await hour.blur();
  await expect.poll(() => w.of("/api/admin/settings").map((h) => h.body)).toEqual([{ reminder_hour: 20 }]);
  const open = editor.getByRole("radiogroup", { name: "САПЁР ДЛЯ ИГРОКОВ" }).getByRole("radio").first();
  await expect(open).not.toBeChecked();
  await open.click();
  await expect.poll(() => w.of("/api/admin/settings").map((h) => h.body)).toEqual([{ reminder_hour: 20 }, { sapper_enabled: true }]);
  await expect(open).toBeChecked();
  expect(errs).toEqual([]);
});

test("the wheel tab: a prize opens on a tap; a step saves once, a step past the end saves nothing", async ({ page }) => {
  const errs = errors(page);
  const w = watch(page);
  await adminServer(page);
  await openGame(page);
  await home(page);
  await go(page, "profile");
  await settle(page);
  await page.waitForTimeout(1000);
  await page.mouse.click(353, 41); // the gear
  const row = page.getByRole("dialog", { name: "РЕДАКТОР" }).locator(".ed-prize").nth(1);
  const head = row.getByRole("button", { name: "1 попытка" });
  await expect(head).toHaveAttribute("aria-expanded", "false");
  await head.click();
  await expect(head).toHaveAttribute("aria-expanded", "true");
  const weight = row.locator(".ed-fld", { has: page.getByLabel("Вес приза", { exact: true }) });
  await weight.getByRole("button", { name: "Больше" }).click();
  await expect.poll(() => w.of("/api/admin/prizes/2").map((h) => h.body)).toEqual([{ weight: 26 }]);
  const paidField = row.locator(".ed-fld", { has: page.getByLabel("Вес приза за купленную попытку") });
  const paid = paidField.getByRole("spinbutton");
  await paid.fill("100");
  await paid.blur();
  await expect.poll(() => w.of("/api/admin/prizes/2").map((h) => h.body)).toEqual([{ weight: 26 }, { paid_weight: 100 }]);
  await paidField.getByRole("button", { name: "Больше" }).click();
  await page.waitForTimeout(1000); // the step would be sent once the finger rests
  expect(w.of("/api/admin/prizes/2"), "100 is the most: nothing changed, nothing sent").toHaveLength(2);
  expect(errs).toEqual([]);
});

test("the editor, room: the withdrawal's days and least balance are shown, bounded and saved with the rest", async ({ page }) => {
  const w = watch(page);
  await adminServer(page);
  await openGame(page);
  await home(page);
  await go(page, "profile");
  await settle(page);
  await page.waitForTimeout(1000);
  await page.mouse.click(353, 41);
  const editor = page.getByRole("dialog", { name: "РЕДАКТОР" });
  await editor.getByRole("tab", { name: "КОМНАТА" }).click();
  await expect(editor).toContainText("ВЫВОД ЗВЁЗД");
  const days = editor.getByLabel("Дней в окне вывода");
  const least = editor.getByLabel("Минимальный вывод, звёзд");
  await expect(days).toHaveValue("21");
  await expect(least).toHaveValue("100");
  await expect(days).toHaveAttribute("min", "1");
  await expect(days).toHaveAttribute("max", "365");
  await expect(least).toHaveAttribute("min", "1");
  await expect(least).toHaveAttribute("max", "100000");
  const save = editor.getByRole("button", { name: "СОХРАНИТЬ" });
  await expect(save).toBeDisabled();
  await days.fill("0");
  await days.blur();
  await expect(save, "out of bounds: nothing to save").toBeDisabled();
  await days.fill("30");
  await least.fill("250");
  await expect(save).toBeEnabled();
  await save.click();
  const puts = () => w.of("/api/admin/room").filter((h) => h.method === "PUT");
  await expect.poll(() => puts().length).toBe(1);
  const sent = puts()[0].body as Record<string, unknown>;
  expect([sent.withdraw_days, sent.withdraw_min, sent.spin_price, sent.packs]).toEqual([30, 250, 25, [50, 100]]);
  await expect(save).toBeDisabled();
});

test("an empty wheel: the owner opens the editor from the «nothing to win» screen", async ({ page }) => {
  await adminServer(page, stateBody({ admin: true, wheel: "none" }));
  await openGame(page);
  await expect(downShown(page)).toContainText("Сейчас нечего выиграть", { timeout: 30_000 });
  await downShown(page).getByRole("button", { name: "РЕДАКТОР" }).click();
  await expect(page.getByRole("dialog", { name: "РЕДАКТОР" }).getByRole("tab")).toHaveCount(4);
  await page.route("**/api/state", (r) => json(r, stateBody({ admin: true })));
  await page.getByRole("button", { name: "Назад" }).click();
  await expect.poll(() => isReady(page), { timeout: 60_000 }).toBe(true);
});

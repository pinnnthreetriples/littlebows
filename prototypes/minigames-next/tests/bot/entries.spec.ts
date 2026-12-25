// Every way into the Mini App: the old address, the previews («Пробники») and their owner's tools, the web version's session, the
// editor (its file comes by a signed address). The game's own start is in start.spec.ts.
import { test, expect, type Page } from "@playwright/test";
import { HASH, QUERY, UNAUTHORIZED, downShown, errors, go, home, homeAtRest, installBrowser, installTelegram, isReady, json, mockServer, openGame, settle, stateBody, tapText, texts, tgCalls, toasts, watch } from "./tg";
import { adminServer, openEditor, openSamples, shows } from "./owner";
import { open as scrollAndTap } from "./ownerList";

const bought = async (page: Page) => (await tgCalls(page)).filter((c) => c[0] === "openTelegramLink" || c[0] === "close");
const has = async (page: Page, word: string): Promise<boolean> => (await texts(page)).some((t) => t.text.replace(/\s+/g, " ").toUpperCase() === word && !t.off);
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
    expect([u.pathname, u.search, u.hash]).toEqual(["/next/", QUERY, HASH]);
  });
}

test("«🎞 Пробники» (?p=samples, the old buttons too) open the game with «ВЫИГРАЙ ВИДЕО», not a list; «КРУТИТЬ» goes to the wheel", async ({ page }) => {
  const errs = errors(page);
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page);
  await openSamples(page);
  await home(page);
  await expect(page.locator(".sm-tile"), "no list of the previews for a player").toHaveCount(0);
  expect(w.api.map((h) => h.path), "the list is not asked").not.toContain("/api/samples");
  await expect.poll(() => has(page, "ВЫИГРАЙ ВИДЕО"), { timeout: 20_000 }).toBe(true);
  await settle(page);
  // two «КРУТИТЬ» on the stage: the home's wheel button under the sheet and the sheet's own, the lower one
  const spin = (await texts(page)).filter((t) => t.text.replace(/\s+/g, " ") === "КРУТИТЬ" && !t.off).sort((a, b) => b.y - a.y)[0];
  await page.mouse.click(spin.x + spin.w / 2, spin.y + spin.h / 2);
  await expect.poll(() => has(page, "ВЫИГРАЙ ВИДЕО"), { timeout: 15_000 }).toBe(false);
  expect(errs).toEqual([]);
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
  // the list is made anew with the answer (its arrows rest until then): a press between the two is lost with the old button
  await expect(page.locator(".sm-item").first().getByRole("button", { name: "Ниже" })).toBeEnabled();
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
  let l = await line(page, name);
  // a line near the screen's lower edge, or under it, is scrolled to the middle first
  const h = page.viewportSize()!.height;
  if (l.y > h - 80) {
    await page.mouse.move(page.viewportSize()!.width / 2, h / 2);
    await page.mouse.wheel(0, l.y - h / 2);
    await page.waitForTimeout(700);
    l = await line(page, name);
  }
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
  await homeAtRest(page);
  expect(asked.files, "nobody asks for the owner's file before the gear").toEqual([]);
  await openEditor(page);
  for (const re of [/^КОЛЕСО$/, /^КОМНАТА$/, /^НОВИЧКИ$/, /^0,40$/, /^за попытку$/, /^Не выпадает: мало видео$/]) await expect.poll(() => shows(page, re), { timeout: 15_000, message: String(re) }).toBe(true);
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
  await typeNumber(page, "500");
  await expect.poll(() => w.of("/api/admin/prizes/2").map((h) => h.body)).toEqual([{ weight: 26 }, { paid_weight: 500 }]);
  await tapControl(page, /^Вес за купленную$/);
  await typeNumber(page, "1001"); // 1001 is past the range
  expect((await texts(page)).filter((t) => /^От 0 до 1000$/.test(t.text)), "the range under the value, and the refusal").toHaveLength(2);
  expect(w.of("/api/admin/prizes/2"), "1001 is past the most: nothing sent").toHaveLength(2);
  expect(errs).toEqual([]);
});

test("the editor, room: the withdrawal's days and least balance are shown, bounded and saved with the rest", async ({ page }) => {
  const w = watch(page);
  const { room } = await adminServer(page);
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
  await expect.poll(() => shows(page, /^От 1 до 365$/), { timeout: 15_000, message: "out of bounds: the keys say the range and stay" }).toBe(true);
  await typeNumber(page, "30");
  await tapControl(page, /^Минимум, звёзд$/);
  await typeNumber(page, "250");
  // «СОХРАНИТЬ» stands under the gifts' settings now
  await page.mouse.move(195, 500);
  await page.mouse.wheel(0, 2000);
  await settle(page);
  Object.assign(room, { spin_price: 33, packs: [60, 120] }); // changed in the bot since the tab was opened
  await tapText(page, /^СОХРАНИТЬ$/);
  await expect.poll(() => puts().length).toBe(1);
  const sent = puts()[0].body as Record<string, unknown>;
  expect([sent.withdraw_days, sent.withdraw_min]).toEqual([30, 250]);
  expect(Object.keys(sent).filter((k) => k === "spin_price" || k === "packs"), "prices not touched here are not put back").toEqual([]);
  expect([sent.gift_super_stars, sent.gift_super_videos, sent.gift_full_stars, sent.gift_full_tariff], "the gifts go with the rest").toEqual([1000, 50, 3000, 0]);
});

/** «СОХРАНИТЬ» of the room: the last thing on the page */
async function saveRoom(page: Page): Promise<void> {
  await page.mouse.move(195, 500);
  await page.mouse.wheel(0, 2000);
  await settle(page);
  await tapText(page, /^СОХРАНИТЬ$/);
  await page.waitForTimeout(900);
}
/** a set as the owner's text has it (invented numbers); the prizes are the mock wheel's in another order */
const SET = {
  sectors: [5, 15, 25, 60].map((stars) => ({ stars, weight: 9 })), top_deposit: 210, free_cap: 350,
  prizes: [{ videos: 0, tries: 0, discount: 0, weight: 19, paid_weight: 20 }, { videos: 1, tries: 0, discount: 0, weight: 31, paid_weight: 30 }, { videos: 0, tries: 1, discount: 0, weight: 25, paid_weight: 25 },
    { videos: 0, tries: 0, discount: 10, weight: 20, paid_weight: 20 }, { videos: 5, tries: 0, discount: 0, weight: 5, paid_weight: 5 }],
  week_video_cap: 4, first_plays: 0, first_boost: 200,
};
test("«НАБОР ЦЕЛИКОМ»: a text is read, only what changes is listed, nothing is written before «ПРИМЕНИТЬ», and all of it comes back", async ({ page }) => {
  const errs = errors(page);
  const w = watch(page);
  await adminServer(page);
  await openGame(page);
  await home(page);
  await openEditor(page);
  await tapText(page, /^НАСТРОЙКИ$/);
  await expect.poll(() => shows(page, /^ВСТАВИТЬ НАБОР$/), { timeout: 15_000 }).toBe(true);
  expect(await shows(page, /^ВЕРНУТЬ КАК БЫЛО$/), "nothing to go back to yet").toBe(false);
  const puts = () => w.of("/api/admin/set").filter((h) => h.method === "PUT").map((h) => h.body);
  const sheet = page.getByRole("dialog"), field = sheet.locator("textarea"), rows = sheet.locator(".ed-change"), apply = sheet.getByRole("button", { name: "ПРИМЕНИТЬ" });
  const paste = async (): Promise<void> => {
    await tapText(page, /^ВСТАВИТЬ НАБОР$/);
    await expect(sheet).toBeVisible();
  };

  await paste();
  await expect(apply, "nothing to put yet").toBeDisabled();
  await field.fill('{"sectors": [');
  await expect(sheet.getByRole("alert")).toHaveText(/^Это не похоже на набор/);
  await expect(rows).toHaveCount(0);
  await expect(apply).toBeDisabled();
  await field.fill(JSON.stringify(SET, null, 2));
  await expect(sheet.getByRole("alert")).toBeHidden();
  const list = [...[[0, 5, 40], [5, 15, 30], [10, 25, 20], [50, 60, 10]].flatMap(([was, to, chance], i) => [`Сектор ${i + 1}, звёзд${was} → ${to}`, `Сектор ${i + 1}, шанс, %${chance} → 25`]),
    "Порог пополнений, звёзд200 → 210", "1 видео: шанс, %30 → 31", "Пусто: шанс, %20 → 19", "Насколько чаще, %180 → 200", "Видео игроку в неделю3 → 4"];
  await expect(rows).toHaveText(list);
  await sheet.getByRole("button", { name: "ОТМЕНА" }).click();
  await expect(sheet).toHaveCount(0);
  expect(puts(), "looked at, not written").toEqual([]);

  await paste();
  await field.fill(JSON.stringify(SET));
  await apply.click();
  await expect(sheet).toHaveCount(0);
  expect(puts()).toEqual([SET]);
  // the other tabs are built anew: no way out of the editor and back
  await expect.poll(() => shows(page, /^ВЕРНУТЬ КАК БЫЛО$/), { timeout: 15_000 }).toBe(true);
  await settle(page);
  await tapText(page, /^КОМНАТА$/);
  for (const re of [/^210$/, /^60$/]) await expect.poll(() => shows(page, re), { timeout: 15_000, message: `the room has ${re}` }).toBe(true);
  await tapText(page, /^КОЛЕСО$/);
  await tapText(page, /^1 видео$/);
  await expect.poll(() => shows(page, /^31$/), { timeout: 15_000, message: "the prize's new weight" }).toBe(true);

  await tapText(page, /^НАСТРОЙКИ$/);
  await tapText(page, /^ВЕРНУТЬ КАК БЫЛО$/);
  await expect(sheet).toBeVisible();
  await expect(field, "the set is there: nothing to paste").toHaveCount(0);
  await expect(rows).toHaveCount(list.length);
  await expect(rows.first()).toHaveText("Сектор 1, звёзд5 → 0");
  await page.route("**/api/admin/set", (r) => json(r, { error: "notice", message: "Отдача станет слишком большой." }, 400), { times: 1 });
  await apply.click();
  await expect(sheet.getByRole("alert"), "the server's own words, the sheet stays").toHaveText("Отдача станет слишком большой.");
  // the sheet closed while the server thinks: its refusal is not lost, and the tabs are asked for again
  let answer!: () => void;
  const sent = new Promise<void>((r) => (answer = r));
  await page.route("**/api/admin/set", async (r) => (await sent, json(r, { error: "notice", message: "Комната стала дороже." }, 400)), { times: 1 });
  await apply.click();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  answer();
  await expect.poll(() => toasts(page), { timeout: 15_000 }).toContain("Комната стала дороже.");
  await expect.poll(() => shows(page, /^ВЕРНУТЬ КАК БЫЛО$/), { timeout: 15_000 }).toBe(true);
  await settle(page);
  await tapText(page, /^ВЕРНУТЬ КАК БЫЛО$/);
  await expect(rows).toHaveCount(list.length);
  await apply.click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => puts().at(-1)).toMatchObject({ top_deposit: 200, sectors: [0, 5, 10, 50].map((stars, i) => ({ stars, weight: 40 - i * 10 })) });
  // (the browser itself logs the refused request)
  expect(errs.filter((e) => !/400/.test(e))).toEqual([]);
});

const WHY = /^Цены меняет только главный админ\.$/, WHY_TERMS = /^Подарки и условия вывода меняет только главный админ\.$/;
for (const [server, who] of [["says so", { main_admin: true }], ["says nothing (an old one)", {}]] as const) {
  test(`the editor, prices: the main admin changes them, the server ${server}`, async ({ page }) => {
    const w = watch(page);
    await adminServer(page, undefined, who);
    await openGame(page);
    await home(page);
    await openEditor(page);
    await tapText(page, /^НАСТРОЙКИ$/);
    await tapControl(page, /^Цена, центов$/);
    await typeNumber(page, "60");
    await expect.poll(() => w.of("/api/admin/settings").map((h) => h.body)).toEqual([{ price_cents: 60 }]);
    expect(await shows(page, WHY)).toBe(false);

    await tapText(page, /^КОМНАТА$/);
    await tapControl(page, /^Цена вращения, звёзд$/);
    await typeNumber(page, "30");
    expect(await shows(page, WHY)).toBe(false);
    await scrollAndTap(page, /^100$/); // the second pack goes
    await expect.poll(async () => (await texts(page)).filter((t) => t.text === "100"), { message: "only the least withdrawal is 100 now" }).toHaveLength(1);
    await settle(page);
    const last = (await texts(page)).filter((t) => t.text === "50").at(-2)!; // the pack: the videos of «СУПЕР-ПРИЗ» are 50 too
    await page.mouse.click(last.x + last.w / 2 + 72, last.y + last.h / 2); // «+», the next box
    await typeNumber(page, "250");
    await saveRoom(page);
    const puts = () => w.of("/api/admin/room").filter((h) => h.method === "PUT").map((h) => [h.body!.spin_price, h.body!.packs]);
    await expect.poll(puts).toEqual([[30, [50, 250]]]);
    await page.mouse.wheel(0, -2000); // back to the price: the packs stay as they are
    await settle(page);
    await tapControl(page, /^Цена вращения, звёзд$/);
    await typeNumber(page, "35");
    await saveRoom(page);
    await expect.poll(puts, { message: "only what was changed goes" }).toEqual([[30, [50, 250]], [35, undefined]]);
  });
}

test("the editor, prices, gifts and withdrawal: another admin sees them and why he cannot change them; his sectors are saved without them", async ({ page }) => {
  const errs = errors(page);
  const w = watch(page);
  const { room } = await adminServer(page, undefined, { main_admin: false });
  await openGame(page);
  await home(page);
  await openEditor(page);
  /** a tap on the value: it is there, and no keys open */
  const still = async (value: RegExp): Promise<void> => {
    await scrollAndTap(page, value);
    await page.waitForTimeout(900);
    expect(await shows(page, /^ГОТОВО$/), `no keys after a tap on ${value}`).toBe(false);
    expect(await shows(page, value), `${value} is still there`).toBe(true);
  };
  await tapText(page, /^НАСТРОЙКИ$/);
  await expect.poll(() => shows(page, /^Цена, центов$/)).toBe(true);
  await still(/^50$/);
  expect((await texts(page)).filter((t) => WHY.test(t.text)), "why, under the price").toHaveLength(1);

  await tapText(page, /^КОМНАТА$/);
  await expect.poll(() => shows(page, /^Цена вращения, звёзд$/)).toBe(true);
  await still(/^25$/);
  await still(/^50 · 100$/);
  expect((await texts(page)).filter((t) => WHY.test(t.text)), "why, under the price and under the packs").toHaveLength(2);
  await still(/^21$/); // the days of the withdrawal
  await still(/^1000$/); // the goal of «СУПЕР-ПРИЗ»
  expect((await texts(page)).filter((t) => WHY_TERMS.test(t.text)), "why, under the withdrawal and under the gifts").toHaveLength(2);
  await page.mouse.wheel(0, -4000);
  await settle(page);
  await saveRoom(page);
  const puts = () => w.of("/api/admin/room").filter((h) => h.method === "PUT").map((h) => h.body);
  expect(puts(), "nothing changed: nothing to save").toHaveLength(0);
  await scrollAndTap(page, /^40$/); // the first sector's weight
  await typeNumber(page, "45");
  Object.assign(room, { spin_price: 33, packs: [60, 120] }); // the main admin changes them meanwhile
  await saveRoom(page);
  await expect.poll(() => puts().length).toBe(1);
  expect(puts()[0]).toMatchObject({ sectors: [{ stars: 0, weight: 45 }, { stars: 5, weight: 30 }, { stars: 10, weight: 20 }, { stars: 50, weight: 10 }] });
  expect(Object.keys(puts()[0]!).filter((k) => /^(spin_price|packs|withdraw_|gift_)/.test(k)), "the prices, the gifts and the withdrawal are not his to send").toEqual([]);
  for (const now of [/^33$/, /^60 · 120$/]) await expect.poll(() => shows(page, now), { message: `the server's ${now} after the save` }).toBe(true);
  expect(w.of("/api/admin/settings"), "no price was sent").toHaveLength(0);
  expect(errs).toEqual([]);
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

// «БАРАБАНЫ» of the owner's editor when the table is changed elsewhere, the network is slow or gone and the screen is low: nothing the owner
// typed is lost, nothing changed elsewhere is put back, everything is in its place.
import { expect, test, type Page, type Route } from "@playwright/test";
import { adminServer } from "./owner";
import { sees, shows } from "./ownerList";
import { bring, chance, limit, openReels, sent, take } from "./reelsTabPage";
import { GONE, LIMITED, MOVED } from "./reelsServer";
import { errors, json, settle, tapText, texts, toasts, watch } from "./tg";

const PATH = "/api/admin/reels";
const words = async (page: Page): Promise<string> => (await texts(page)).map((t) => t.text).join(" | ");
/** the next requests of `method` to `path` wait for `go`; then the server of the test answers them */
async function held(page: Page, path: string, method: string): Promise<{ came(): boolean; go(): void }> {
  let came = false, go!: () => void;
  const wait = new Promise<void>((r) => (go = r));
  await page.route(`**${path}`, async (r: Route) => {
    if (r.request().method() === method) {
      came = true;
      await wait;
    }
    await r.fallback();
  });
  return { came: () => came, go };
}
/** another tab and back: the page reads the table again */
async function leave(page: Page): Promise<void> {
  await page.mouse.wheel(0, -9000);
  await settle(page);
  await tapText(page, /^КОЛЕСО$/);
  await sees(page, /^ПРИЗЫ КОЛЕСА$/);
  await settle(page);
}
async function openSheet(page: Page) {
  await bring(page, /^СОХРАНИТЬ$/);
  await tapText(page, /^СОХРАНИТЬ$/);
  const sheet = page.getByRole("dialog");
  await expect(sheet).toHaveCount(1);
  return { sheet, rows: sheet.locator(".ed-change"), yes: sheet.getByRole("button", { name: "СОХРАНИТЬ" }) };
}

test("chances changed elsewhere while «было → станет» stands open are not put back: the list is made anew, the owner's change stays", async ({ page }) => {
  const errs = errors(page), w = watch(page), { reels } = await adminServer(page);
  await openReels(page);
  await chance(page, /^100 звёзд$/, "bought", "6");
  await take(page);
  const { sheet, rows, yes } = await openSheet(page), mine = ["100 звёзд5 → 6"];
  await expect(rows).toHaveText([...mine, "Пусто50 → 49"]);
  reels.prizes[3].bought = 19_000; // in the bot
  reels.prizes[0].bought = 60_000;
  await yes.click();
  await expect(sheet.getByText(MOVED)).toBeVisible();
  await expect(rows, "from what is there now").toHaveText([...mine, "Пусто60 → 59"]);
  expect(reels.prizes[3].bought).toBe(19_000);
  await yes.click();
  await expect(sheet).toHaveCount(0);
  expect(reels.prizes.map((p) => p.bought)).toEqual([59_000, 15_000, 6_000, 19_000, 1_000]);
  expect(sent(w.of(PATH), "PUT")).toHaveLength(2);
  expect(errs.filter((e) => !e.includes("409"))).toEqual([]);
});

const OTHER = /^Призы тем временем изменили в боте\. Твои изменения остались, кроме шансов у призов, которые изменили или убрали\.$/;
test("a prize removed in the bot under the open sheet: the changes of the others stay", async ({ page }) => {
  const { reels } = await adminServer(page);
  await openReels(page);
  await chance(page, /^100 звёзд$/, "bought", "6");
  await take(page);
  const { sheet, rows, yes } = await openSheet(page);
  reels.prizes.splice(3, 1);
  await yes.click();
  await expect(sheet.getByText(GONE)).toBeVisible();
  await expect(rows, "«Пусто» has what the removed one had").toHaveText(["100 звёзд5 → 6", "Пусто79 → 78"]);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await bring(page, OTHER);
  expect(await words(page)).not.toContain("Купон 20 %");
  await (await openSheet(page)).yes.click();
  await expect.poll(() => toasts(page)).toContain("Сохранено");
  await expect.poll(() => words(page), { message: "it is said until the changes are saved" }).not.toContain("Призы тем временем изменили");
});

test("a prize added in the bot makes the changes too much: the page says both, what became of them and why they are not saved", async ({ page }) => {
  const { reels } = await adminServer(page);
  await openReels(page);
  await chance(page, /^5 звёзд$/, "free", "60");
  await take(page);
  await leave(page);
  reels.prizes.push({ ...reels.prizes[1], id: 6, amount: 7, free: 30_000, bought: 0 });
  await tapText(page, /^БАРАБАНЫ$/);
  await bring(page, OTHER);
  await bring(page, /^Нельзя: шансы призов вместе больше 100%\.$/);
});

test("the changed prize became another in the bot under the open sheet: the chance is not given to it, the sheet closes", async ({ page }) => {
  const { reels } = await adminServer(page);
  await openReels(page);
  await chance(page, /^100 звёзд$/, "bought", "6");
  await take(page);
  const { sheet, yes } = await openSheet(page);
  Object.assign(reels.prizes[2], { kind: "videos", amount: 1 });
  await yes.click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => toasts(page)).toContain(GONE);
  await bring(page, OTHER);
  await bring(page, /^1 видео$/);
  expect(reels.prizes[2].bought).toBe(5_000);
});

test("a limit changed elsewhere while «было → станет» stands open is not written over without a word", async ({ page }) => {
  const { reels } = await adminServer(page);
  await openReels(page);
  await tapText(page, /^ЛИМИТЫ$/);
  const { y } = await bring(page, /^Барабаны для игроков$/);
  await page.mouse.click(page.viewportSize()!.width - 90, y);
  await limit(page, /^Звёзд игроку за 7 дней$/, "150");
  await take(page);
  const { sheet, rows, yes } = await openSheet(page);
  await expect(rows).toHaveText(["Барабаны для игроковВЫКЛ → ВКЛ", "Звёзд игроку за 7 дней100 → 150"]);
  reels.settings.reels_week_stars_cap = 50; // in the bot
  await yes.click();
  await expect(sheet.getByText(LIMITED)).toBeVisible();
  await expect(rows, "from what is there now").toHaveText(["Барабаны для игроковВЫКЛ → ВКЛ", "Звёзд игроку за 7 дней50 → 150"]);
  expect(reels.settings).toMatchObject({ reels_enabled: false, reels_week_stars_cap: 50 });
  await yes.click();
  await expect(sheet).toHaveCount(0);
  expect(reels.settings).toMatchObject({ reels_enabled: true, reels_week_stars_cap: 150 });
});

test("a line is pressed as the answer about the last change comes: its keys still open", async ({ page }) => {
  await adminServer(page);
  await openReels(page);
  await tapText(page, /^ЛИМИТЫ$/);
  const slow = await held(page, `${PATH}/check`, "POST"), right = page.viewportSize()!.width;
  await page.mouse.click(right - 90, (await bring(page, /^Барабаны для игроков$/)).y);
  await expect.poll(slow.came).toBe(true);
  await page.mouse.move(right - 64, (await bring(page, /^Звёзд игроку за 7 дней$/)).y);
  await page.mouse.down();
  const answer = page.waitForResponse(`**${PATH}/check`);
  slow.go();
  await answer;
  await settle(page);
  await page.mouse.up();
  await sees(page, /^ГОТОВО$/, "the keys");
});

test("a chance typed while a slow save runs is kept", async ({ page }) => {
  const { reels } = await adminServer(page);
  await openReels(page);
  await chance(page, /^100 звёзд$/, "bought", "6");
  await take(page);
  const { sheet, yes } = await openSheet(page), slow = await held(page, PATH, "PUT");
  await yes.click();
  await expect.poll(slow.came).toBe(true);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await chance(page, /^5 звёзд$/, "free", "2,2");
  await take(page);
  slow.go();
  await expect.poll(() => toasts(page)).toContain("Сохранено");
  expect(reels.prizes[2].bought).toBe(6_000);
  await sees(page, /^2,2$/);
  await expect((await openSheet(page)).rows, "the first change is saved, the second is not yet").toHaveText(["5 звёзд20 → 2,2", "Пусто60 → 77,8"]);
});

test("the keys of a prize that was removed in the bot meanwhile change nothing", async ({ page }) => {
  const errs = errors(page), w = watch(page), { reels } = await adminServer(page);
  await openReels(page);
  await leave(page);
  reels.prizes.splice(4, 1);
  const slow = await held(page, PATH, "GET");
  await tapText(page, /^БАРАБАНЫ$/);
  await expect.poll(slow.came).toBe(true);
  await chance(page, /^5 видео$/, "free", "0");
  slow.go();
  await expect.poll(() => words(page)).not.toContain("5 видео");
  await page.keyboard.type(",5");
  await sees(page, /^Этот приз тем временем изменили или убрали в боте\.$/);
  const asked = w.of(`${PATH}/check`).length;
  await take(page);
  expect(await words(page)).not.toMatch(/не число|Некорректный/);
  expect(w.of(`${PATH}/check`), "there is nothing to judge").toHaveLength(asked);
  await chance(page, /^5 звёзд$/, "free", "21");
  await take(page);
  await expect((await openSheet(page)).rows).toHaveText(["5 звёзд20 → 21", "Пусто60,5 → 59,5"]);
  expect(errs).toEqual([]);
});

test("back without a network: «ПОВТОРИТЬ» reads the table again", async ({ page }) => {
  await adminServer(page);
  await openReels(page);
  await leave(page);
  const off = (r: Route) => r.abort();
  await page.route(`**${PATH}`, off);
  await tapText(page, /^БАРАБАНЫ$/);
  await bring(page, /^Нет связи\. Попробуй ещё раз$/);
  await page.unroute(`**${PATH}`, off);
  await tapText(page, /^ПОВТОРИТЬ$/);
  await expect.poll(() => words(page)).not.toMatch(/Нет связи|ПОВТОРИТЬ/);
});

test("ПРОКРУТЫ is read again each time it is shown, the old figures stay meanwhile", async ({ page }) => {
  const { spins } = await adminServer(page);
  await openReels(page);
  await tapText(page, /^ПРОКРУТЫ$/);
  const players = async () => (await texts(page)).filter((t) => /^(@lucky|Анна)$/.test(t.text)).length;
  await expect.poll(players).toBe(20);
  await bring(page, /^ПОКАЗАТЬ ЕЩЁ$/);
  await tapText(page, /^ПОКАЗАТЬ ЕЩЁ$/);
  await expect.poll(players, { timeout: 15_000 }).toBe(23);
  await leave(page);
  spins.made = 25;
  const slow = await held(page, `${PATH}/spins`, "GET"), report = await held(page, `${PATH}/report?*`, "GET");
  await tapText(page, /^БАРАБАНЫ$/);
  await expect.poll(() => slow.came() && report.came(), { message: "both are asked for" }).toBe(true);
  // nothing is answered yet; on a slow machine the tab is drawn some frames after it has asked
  await expect.poll(players, { message: "what was here is still here" }).toBe(23);
  await expect.poll(() => words(page)).toContain("Из них купленных");
  slow.go();
  report.go();
  await expect.poll(players, { message: "the new ones over the old ones, none twice" }).toBe(25);
});

test("the two strips of ПРОКРУТЫ are high enough for a finger", async ({ page }) => {
  await adminServer(page);
  await openReels(page);
  await tapText(page, /^ПРОКРУТЫ$/);
  const w = watch(page), days = () => w.all.filter((r) => r.url().includes("/report")).length;
  const at = async (re: RegExp) => {
    const t = (await texts(page)).find((x) => re.test(x.text))!;
    return { x: t.x + t.w / 2, y: t.y + t.h / 2 };
  };
  await sees(page, /^Из них купленных$/);
  await settle(page);
  let n = days();
  for (const [re, dy] of [[/^30 ДНЕЙ$/, 21], [/^ДЕНЬ$/, -21]] as const) {
    const { x, y } = await at(re);
    await page.mouse.click(x, y + dy);
    await expect.poll(days, { message: `${re} pressed ${dy} px from its middle` }).toBe(++n);
    await settle(page);
  }
  const { x, y } = await at(/^ЛИМИТЫ$/);
  await page.mouse.click(x, y + 21);
  await sees(page, /^Барабаны для игроков$/, "the strip over it");
});

// the longest refusal of the server's rules (services/games/reels/rules.py)
const LONG = "Нельзя: пока включены шестерёнки, нужен купон с шансом больше 0 для билетов даром. Его не закрывают лимиты, и «поймал все — приз точно» остаётся правдой.";
for (const [width, height] of [[320, 568], [360, 640], [375, 667], [390, 844]] as const) {
  test(`the keys of a chance on ${width}×${height}: the title, the longest refusal and every key have their places`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await adminServer(page);
    await openReels(page);
    await page.route(`**${PATH}/check`, (r) => json(r, { sides: null, refusal: LONG, never: {}, dollars: null }));
    await chance(page, /^5 звёзд$/, "bought", "99,125");
    await sees(page, new RegExp(`^${LONG}$`));
    await settle(page);
    const all = await texts(page), one = (re: RegExp) => all.filter((t) => re.test(t.text.replace(/\s+/g, " "))).at(-1)!;
    const title = one(/^ШАНС КУПЛЕННОГО, %$/), line = one(/^1 из 1 · перебор/), refusal = one(/^Нельзя: пока/), done = one(/^ГОТОВО$/);
    const mid = (re: RegExp) => one(re).y + one(re).h / 2, rows = mid(/^5$/) - mid(/^2$/);
    expect(title.y, "the title is on the screen").toBeGreaterThanOrEqual(0);
    expect(refusal.y).toBeGreaterThanOrEqual(line.y + line.h - 4);
    expect(refusal.y + refusal.h, "over the keys").toBeLessThanOrEqual(mid(/^2$/) - rows / 2);
    expect(rows, "a finger's height between two keys").toBeGreaterThanOrEqual(44);
    expect(done.y + done.h).toBeLessThan(height);
    await tapText(page, /^ГОТОВО$/);
    await expect.poll(() => shows(page, /^ГОТОВО$/)).toBe(false);
  });
}

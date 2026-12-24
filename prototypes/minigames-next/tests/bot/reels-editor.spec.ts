// «БАРАБАНЫ» of the owner's editor (src/screens/editor/reels.ts): the chances in percents with «Пусто» as the rest, the server's word on a
// draft before it is saved, «было → станет», what another admin sees, and the spins.
import { expect, test, type Page } from "@playwright/test";
import { errors, home, json, openGame, settle, tapText, texts, toasts, watch, type Hit } from "./tg";
import { adminServer, openEditor } from "./owner";
import { sees, shows } from "./ownerList";
import { REFUSAL } from "./reelsServer";

const PATH = "/api/admin/reels", CHECK = `${PATH}/check`;
const plain = (s: string): string => s.replace(/\s+/g, " ");
async function openReels(page: Page): Promise<void> {
  await openGame(page);
  await home(page);
  await openEditor(page);
  await tapText(page, /^БАРАБАНЫ$/);
  await sees(page, /^ПРИЗЫ И ШАНСЫ, %$/);
  await settle(page);
}
/** scrolls until the text stands well inside the screen */
async function bring(page: Page, re: RegExp): Promise<{ x: number; y: number }> {
  let at = { x: 0, y: 0 };
  const view = page.viewportSize()!;
  await expect.poll(async () => {
    const t = (await texts(page)).find((x) => re.test(plain(x.text)) && !x.off);
    if (!t) return false;
    at = { x: t.x + t.w / 2, y: t.y + t.h / 2 };
    if (at.y > 60 && at.y < view.height - 40) return true;
    await page.mouse.move(view.width / 2, view.height / 2);
    await page.mouse.wheel(0, at.y - view.height / 2);
    await settle(page);
    return false;
  }, { timeout: 30_000, message: `the line ${re}` }).toBe(true);
  return at;
}
/** taps the chance of the prize whose first line is `prize` and types: the boxes stand at the end of its line, 80 px apart */
async function chance(page: Page, prize: RegExp, side: "free" | "bought", n: string): Promise<void> {
  const { y } = await bring(page, prize);
  await page.mouse.click(page.viewportSize()!.width - 64 - (side === "free" ? 80 : 0), y);
  await sees(page, /^ГОТОВО$/, "the keys");
  await page.keyboard.type(n);
}
const take = async (page: Page): Promise<void> => {
  await page.keyboard.press("Enter");
  await expect.poll(() => shows(page, /^ГОТОВО$/), { timeout: 15_000, message: "the keys are gone" }).toBe(false);
  await settle(page);
};
const sent = (hits: Hit[], method: string) => hits.filter((h) => h.method === method).map((h) => h.body);

test("a chance is typed in percents: «Пусто» is what is left, the server judges every draft, too generous is not saved, the rest is after «было → станет»", async ({ page }) => {
  const errs = errors(page), w = watch(page);
  const { reels } = await adminServer(page);
  await openReels(page);
  for (const re of [/^40,0 %$/, /^45,0 %$/, /^46,0 %$/, /^Лошадь ×3$|^🐴 Лошадь ×3$/, /^1 из 6,7$/, /^🔮 Шар ×4, 2 ряда$/, /^Даром не выпадет: он больше лимита на игрока\.$/]) await sees(page, re);
  const puts = () => sent(w.of(PATH), "PUT");

  await chance(page, /^100 звёзд$/, "bought", "50,5");
  await sees(page, /^1 из 2 · «Пусто» — 4,5 %$/, "told while it is typed");
  await sees(page, new RegExp(`^${REFUSAL.replace(".", "\\.")}$`), "the server's word on it");
  expect(puts(), "asked, not written").toEqual([]);
  await take(page);
  await bring(page, /^СОХРАНИТЬ$/);
  await sees(page, new RegExp(`^${REFUSAL.replace(".", "\\.")}$`), "and on the page");
  await tapText(page, /^СОХРАНИТЬ$/);
  await page.waitForTimeout(700);
  await expect(page.getByRole("dialog"), "over the limit: nothing to save").toHaveCount(0);

  await chance(page, /^100 звёзд$/, "bought", "60");
  await sees(page, /^1 из 1,7 · «Пусто» — -5 %$/);
  await sees(page, /^Нельзя: шансы призов вместе больше 100%\.$/);
  await take(page);
  await chance(page, /^100 звёзд$/, "bought", "5,125");
  await sees(page, /^Купленный билет отдаёт до 46,1 % цены, можно до 85,0 %$/);
  await take(page);
  expect(w.of(CHECK).at(-1)!.body, "every chance and no setting").toEqual({
    prizes: [{ id: 2, free: 20_000, bought: 15_000 }, { id: 3, free: 0, bought: 5_125 }, { id: 4, free: 19_500, bought: 29_000 }, { id: 5, free: 500, bought: 1_000 }], settings: {},
  });
  await bring(page, /^49,875$/);

  await page.mouse.wheel(0, -5000);
  await settle(page);
  await tapText(page, /^ЛИМИТЫ$/);
  const { y } = await bring(page, /^Барабаны для игроков$/);
  await page.mouse.click(page.viewportSize()!.width - 90, y);
  await settle(page);
  reels.prizes[3].free = 19_000; // changed in the bot since the page was opened
  reels.prizes[0].free = 60_500;
  await bring(page, /^СОХРАНИТЬ$/);
  await tapText(page, /^СОХРАНИТЬ$/);
  const sheet = page.getByRole("dialog"), rows = sheet.locator(".ed-change");
  await expect(rows, "only what the owner changed").toHaveText(["100 звёзд5 → 5,125", "Пусто50 → 49,875", "Барабаны для игроковВЫКЛ → ВКЛ"]);
  expect(puts()).toEqual([]);
  await sheet.getByRole("button", { name: "СОХРАНИТЬ" }).click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => toasts(page)).toContain("Сохранено");
  expect(puts()).toEqual([{ prizes: [{ id: 2, free: 20_000, bought: 15_000 }, { id: 3, free: 0, bought: 5_125 }, { id: 4, free: 19_000, bought: 29_000 }, { id: 5, free: 500, bought: 1_000 }], settings: { reels_enabled: true } }]);
  await settle(page);
  await tapText(page, /^СОХРАНИТЬ$/);
  await page.waitForTimeout(700);
  await expect(sheet, "saved: nothing more to save").toHaveCount(0);
  expect(errs).toEqual([]);
});

test("what is not saved: Back asks first; an answer that did not come is asked for again", async ({ page }) => {
  await adminServer(page);
  await openReels(page);
  await chance(page, /^5 звёзд$/, "free", "21");
  await sees(page, /^Билет даром отдаёт до 13,0 % цены, можно до 25,0 %$/);
  await page.route(`**${CHECK}`, (r) => json(r, { error: "notice", message: "Сервер занят." }, 400), { times: 1 });
  await take(page);
  await bring(page, /^ПОВТОРИТЬ$/);
  await sees(page, /^Сервер занят\.$/);
  await tapText(page, /^ПОВТОРИТЬ$/);
  await expect.poll(() => shows(page, /^Сервер занят\.$/), { timeout: 15_000 }).toBe(false);
  await page.evaluate(() => history.back());
  await sees(page, /^ВЫЙТИ\?$/, "the question before leaving");
});

test("another admin sees all of it and has nothing to press", async ({ page }) => {
  const w = watch(page);
  await adminServer(page, undefined, { main_admin: false });
  await openReels(page);
  await sees(page, /^Здесь можно только смотреть: барабаны меняет только главный админ\.$/);
  const { y } = await bring(page, /^5 звёзд$/);
  await page.mouse.click(page.viewportSize()!.width - 64, y);
  await page.waitForTimeout(900);
  expect(await shows(page, /^ГОТОВО$/), "a chance is not a button").toBe(false);
  expect(await shows(page, /^СОХРАНИТЬ$/)).toBe(false);
  await page.mouse.wheel(0, -5000);
  await settle(page);
  await tapText(page, /^ЛИМИТЫ$/);
  await sees(page, /^без лимита$/);
  await sees(page, /^65,0 %$/, "given of what was spent");
  expect(await shows(page, /^СОХРАНИТЬ$/)).toBe(false);
  expect([w.of(CHECK).length, sent(w.of(PATH), "PUT").length]).toEqual([0, 0]);
});

test("the spins: the plan beside the fact with «рано судить», the latest ones a page at a time", async ({ page }) => {
  const errs = errors(page), w = watch(page);
  await adminServer(page);
  await openReels(page);
  expect(w.of(`${PATH}/report`), "asked for when they are opened").toHaveLength(0);
  await tapText(page, /^ПРОКРУТЫ$/);
  for (const re of [/^61,0 %$/, /^45,0 % ± 23,0 %$/, /^Рано судить: нужно хотя бы 1 000 купленных прокрутов\.$/, /^Рано судить: должны были выпасть меньше 5 раз$/, /^3,5$/]) await sees(page, re);
  await tapText(page, /^30 ДНЕЙ$/);
  await expect.poll(() => w.all.filter((r) => r.url().includes("/reels/report")).map((r) => new URL(r.url()).search)).toEqual(["?days=7", "?days=30"]);
  await sees(page, /^приз от шестерёнок: 8$/);
  const players = async () => (await texts(page)).filter((t) => /^(@lucky|Анна)$/.test(t.text)).length;
  await expect.poll(players).toBe(20);
  await bring(page, /^ПОКАЗАТЬ ЕЩЁ$/);
  await tapText(page, /^ПОКАЗАТЬ ЕЩЁ$/);
  await expect.poll(players, { timeout: 15_000 }).toBe(23);
  expect(await shows(page, /^ПОКАЗАТЬ ЕЩЁ$/), "that was all").toBe(false);
  expect(errs).toEqual([]);
});

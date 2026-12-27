// The owner's video editor of the previews («ПРЕВЬЮ»): the server works on after its answer, so the page asks again; what is not saved
// is not lost without a question.
import { test, expect, type Page } from "@playwright/test";
import { adminServer, shows } from "./owner";
import { openStudio, peekServer, type PeekServer } from "./peekServer";
import { home, openGame, watch } from "./tg";

const label = (page: Page) => page.locator(".pk-id");
const save = (page: Page) => page.getByRole("button", { name: "СОХРАНИТЬ ПРЕВЬЮ" });
const back = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
const blurTo = (page: Page, v: string) => page.locator(".pk-slider").fill(v);

async function studio(page: Page): Promise<PeekServer> {
  await adminServer(page);
  const server = await peekServer(page);
  await openGame(page);
  await home(page);
  await openStudio(page);
  await expect(label(page)).toHaveText("Видео №3 (1 из 3)");
  await expect(save(page), "the video is prepared after several answers").toBeEnabled({ timeout: 15_000 });
  await expect(page.locator(".pk-msg"), "nothing lies over the video").toBeHidden();
  return server;
}

test("the owner's moments are cut while the page waits, and the piece is his own then", async ({ page }) => {
  const server = await studio(page);
  await blurTo(page, "5");
  await save(page).click();
  await expect(page.getByRole("button", { name: "НАРЕЗАЮ ПРЕВЬЮ…" })).toBeVisible();
  await expect(page.locator(".pk-badge")).toHaveText("Ручное · 3,0 с · блюр 5,0", { timeout: 15_000 });
  expect(server.posts).toHaveLength(1);
  expect(server.posts[0].body.blur).toBe(5);
  // saved: the next video comes without a question
  await page.getByRole("button", { name: "Следующее видео" }).click();
  await expect(label(page)).toHaveText("Видео №2 (2 из 3)");
});

test("a failed cut says why and keeps the owner's work", async ({ page }) => {
  const server = await studio(page);
  server.failCut = "Не удалось нарезать превью.";
  await blurTo(page, "5");
  await save(page).click();
  await expect(page.locator(".pk-panel .dm-err")).toHaveText(server.failCut, { timeout: 15_000 });
  await expect(page.locator(".pk-slider")).toHaveValue("5");
});

test("leaving unsaved moments asks first: the arrows, a filter and Telegram's Back", async ({ page }) => {
  await studio(page);
  await blurTo(page, "6");
  const stay = page.getByRole("button", { name: "ОСТАТЬСЯ" }), sheet = page.locator(".dm-sheet");
  const ways = [() => page.keyboard.press("ArrowRight"), () => page.getByRole("button", { name: "Ручные" }).click(), () => back(page), () => page.keyboard.press("Escape")];
  await page.locator(".pk-id").click(); // the keys are the studio's, not the slider's
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (const go of ways) {
    await go();
    await expect(stay).toBeVisible();
    await stay.click();
    await expect(sheet).toHaveCount(0);
    await expect(label(page)).toHaveText("Видео №3 (1 из 3)");
    await expect(page.locator(".pk-slider")).toHaveValue("6");
  }
  await back(page);
  await page.getByRole("button", { name: "УЙТИ", exact: true }).click();
  await expect(page.locator(".pk-root")).toHaveCount(0);
  expect(await shows(page, /^ОТКРЫТЬ ВИДЕОРЕДАКТОР$/), "back in the editor").toBe(true);
});

test("the owner's own cut goes only after a question; the page asks for one video at a time", async ({ page }) => {
  const w = watch(page), server = await studio(page);
  await save(page).click();
  await expect(page.locator(".pk-badge")).toContainText("Ручное", { timeout: 15_000 });
  await page.getByRole("button", { name: "СБРОСИТЬ НА АВТО" }).click();
  await page.getByRole("button", { name: "УБРАТЬ", exact: true }).last().click();
  await expect(page.locator(".pk-badge")).toHaveText("Авто · 2,4 с", { timeout: 15_000 });
  expect(server.posts.map((p) => p.path)).toEqual(["3/cut", "3/action"]);
  // leafed past at once: the video left behind is not asked for again
  await page.getByRole("button", { name: "Следующее видео" }).click();
  await page.getByRole("button", { name: "Следующее видео" }).click();
  await expect(label(page)).toHaveText("Видео №1 (3 из 3)");
  await expect(save(page)).toBeEnabled({ timeout: 15_000 });
  expect(w.count("/api/admin/peeks/2")).toBe(1);
});

test("deleting a video asks first, handles refusal, and moves to the next video", async ({ page }) => {
  const server = await studio(page);
  const delBtn = page.getByRole("button", { name: "УДАЛИТЬ ВИДЕО ИЗ КАНАЛА" });
  await expect(delBtn).toBeVisible();
  // cancel keeps the video
  await delBtn.click();
  await page.getByRole("button", { name: "ОТМЕНА" }).click();
  await expect(label(page)).toHaveText("Видео №3 (1 из 3)");
  expect(server.deletes).toEqual([]);
  // server refusal shows error and stays on video
  server.failDelete = "Видео сейчас в очереди доставки покупателю.";
  await delBtn.click();
  await page.getByRole("button", { name: "УДАЛИТЬ НАВСЕГДА" }).click();
  await expect(page.locator(".pk-panel .dm-err")).toHaveText(server.failDelete, { timeout: 15_000 });
  await expect(label(page)).toHaveText("Видео №3 (1 из 3)");
  // confirmed delete removes it and opens the next video
  server.failDelete = "";
  await delBtn.click();
  await page.getByRole("button", { name: "УДАЛИТЬ НАВСЕГДА" }).click();
  await expect(label(page)).toHaveText("Видео №2 (1 из 2)", { timeout: 15_000 });
  expect(server.deletes).toEqual([3]);
});

test("delete button is hidden when the video cannot be deleted", async ({ page }) => {
  await adminServer(page);
  const server = await peekServer(page);
  server.items[0].can_delete = false;
  await openGame(page);
  await home(page);
  await openStudio(page);
  await expect(label(page)).toHaveText("Видео №3 (1 из 3)");
  await expect(save(page)).toBeEnabled({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "УДАЛИТЬ ВИДЕО ИЗ КАНАЛА" })).toBeHidden();
});

test("deleting the last remaining video shows empty state and hides delete button", async ({ page }) => {
  await adminServer(page);
  const server = await peekServer(page);
  server.items = [server.items[0]];
  await openGame(page);
  await home(page);
  await openStudio(page);
  await expect(label(page)).toHaveText("Видео №3 (1 из 1)");
  await expect(save(page)).toBeEnabled({ timeout: 15_000 });
  const delBtn = page.getByRole("button", { name: "УДАЛИТЬ ВИДЕО ИЗ КАНАЛА" });
  await delBtn.click();
  await page.getByRole("button", { name: "УДАЛИТЬ НАВСЕГДА" }).click();
  await expect(label(page)).toHaveText("—", { timeout: 15_000 });
  await expect(delBtn).toBeHidden();
  expect(server.deletes).toEqual([3]);
});

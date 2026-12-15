// The newbie's three chests in the bot's own build: the server holds a one-video play as three closed chests (no card,
// no name, no address reaches the page); a tap on a chest sends that chest's number, the page shows what the server
// answered; «ОТКРЫТЬ ВСЕ» refused for too few stars opens the top-up sheet and asks the server nothing more by itself.
import { test, expect, type Page } from "@playwright/test";
import { home, installTelegram, json, mockServer, openGame, playBody, texts, watch } from "./tg";

const CHESTS = playBody({ videos: 1, product_name: "1 видео", cards: undefined, chests: { count: 3, price: 120, left: 840 } });
const NO_STARS = { error: "no_stars", message: "Не хватает звёзд. Пополните счёт." };
type Hook = { chests: { x: number; y: number }[]; outcome: string | null };
const hook = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook("trio") as Hook | undefined);
const has = async (page: Page, word: string) => (await texts(page)).some((t) => t.text.replace(/\s+/g, " ").toUpperCase() === word);

async function toTrio(page: Page): Promise<ReturnType<typeof watch>> {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page);
  // the chests left undecided: the home opens them by itself
  await page.route("**/api/plays/last", (r) => json(r, CHESTS));
  await openGame(page);
  await home(page);
  await expect.poll(async () => !!(await hook(page)), { timeout: 40_000 }).toBe(true);
  await expect.poll(() => has(page, "ОТКРЫТЬ ВСЕ"), { timeout: 20_000 }).toBe(true);
  await page.waitForTimeout(1500);
  return w;
}

test("a tap on a chest sends its number; the page opens the chest the server named", async ({ page }) => {
  await page.route("**/api/play/chest", (r) => json(r, { outcome: "one", chest: 2, keys: 0, stars_balance: 30 }));
  const w = await toTrio(page);
  const at = (await hook(page))!.chests[0];
  await page.mouse.click(at.x, at.y);
  await expect.poll(() => w.count("/api/play/chest"), { timeout: 15_000 }).toBe(1);
  expect(w.of("/api/play/chest")[0].body).toEqual({ play_id: 41, action: "one", chest: 0 });
  await expect.poll(async () => (await hook(page))?.outcome, { timeout: 15_000 }).toBe("one");
  await expect.poll(() => has(page, "К КОЛЕСУ"), { timeout: 15_000 }).toBe(true);
  expect(w.count("/api/play/chest"), "one choice, one request").toBe(1);
});

test("«open all» refused for too few stars: the top-up sheet, no retry by itself", async ({ page }) => {
  await page.route("**/api/play/chest", (r) => json(r, NO_STARS, 400));
  const w = await toTrio(page);
  const b = (await texts(page)).find((t) => t.text.replace(/\s+/g, " ").toUpperCase() === "ОТКРЫТЬ ВСЕ")!;
  await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
  await expect.poll(() => w.count("/api/play/chest"), { timeout: 15_000 }).toBe(1);
  expect(w.of("/api/play/chest")[0].body).toEqual({ play_id: 41, action: "all", chest: null });
  await expect.poll(() => has(page, "ПОПОЛНИТЬ"), { timeout: 15_000 }).toBe(true);
  // measures that the refusal is not retried by itself: a fixed wait on purpose
  await page.waitForTimeout(4000);
  expect(w.count("/api/play/chest")).toBe(1);
  expect((await hook(page))?.outcome ?? null).toBe(null);
});

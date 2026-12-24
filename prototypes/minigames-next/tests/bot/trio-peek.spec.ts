// The blurred pieces over the three chests come with the chests and are waited for (owner 2026-12-20): a chest tapped at
// once, while the pieces are still on their way, opens with its own piece over it and «ЗАБРАТЬ ВСЕ» for the two others.
// Before, the pieces came one after another and a tap did not wait: no preview, and the offer was dropped without a word.
import { test, expect, type Page } from "@playwright/test";
import sharp from "sharp";
import { peekLook } from "../../src/design/parts/peek";
import { backHome, home, installTelegram, json, mockServer, openGame, playBody, stillness, texts, watch } from "./tg";

const S = peekLook.sheet;
const PIECES = [1, 2, 3].map((n) => `/next/peek/piece-${n}.webp`);
const CHESTS = playBody({ videos: 1, product_name: "1 видео", cards: undefined, chests: { count: 3, price: 120, left: 840, peeks: PIECES } });
type Hook = { chests: { x: number; y: number }[]; outcome: string | null };
const hook = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook("trio") as Hook | undefined);
const has = async (page: Page, word: string) => (await texts(page)).some((t) => t.text.replace(/\s+/g, " ").toUpperCase() === word);

test("a chest tapped before its pieces have come waits for them: its preview and «ЗАБРАТЬ ВСЕ»", async ({ page }) => {
  // a sheet as the bot cuts it: its cells in a grid, here plain grey
  const sheet = await sharp({ create: { width: S.cell * S.cols, height: S.cell * Math.ceil(S.frames / S.cols), channels: 3, background: "#777" } }).webp().toBuffer();
  const asked: number[] = [];
  const t0 = Date.now();
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page);
  await page.route("**/api/plays/last", (r) => json(r, CHESTS));
  // each piece takes 3 s to come (a slow phone network); one after another they took 9 s
  await page.route("**/next/peek/**", async (r) => {
    asked.push(Date.now() - t0);
    await new Promise((d) => setTimeout(d, 3000));
    await r.fulfill({ status: 200, contentType: "image/webp", body: sheet });
  });
  await page.route("**/api/play/chest", (r) => json(r, { outcome: "one", chest: 0, keys: 0, stars_balance: 30, rest: "held" }));
  await openGame(page);
  await home(page);
  await expect.poll(async () => !!(await hook(page)), { timeout: 40_000 }).toBe(true);
  // tapped at once: the pieces are still on their way
  // (once they have dropped into their places)
  await expect.poll(stillness(page, async () => (await hook(page))!.chests[0], (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 1), { timeout: 15_000, intervals: [150], message: "the chests stand" }).toBe(true);
  const at = (await hook(page))!.chests[0];
  await page.mouse.click(at.x, at.y);
  await expect.poll(() => w.count("/api/play/chest"), { timeout: 15_000 }).toBe(1);
  await expect.poll(async () => (await hook(page))?.outcome, { timeout: 15_000 }).toBe("one");
  await expect.poll(() => has(page, "ЗАБРАТЬ ВСЕ"), { timeout: 20_000, message: "the offer of the two others" }).toBe(true);
  expect(w.of("/api/play/chest").map((h) => h.body?.action), "the offer was not dropped").not.toContain("skip");
  expect(asked.length, "the three pieces were asked for").toBe(3);
  expect(Math.max(...asked) - Math.min(...asked), "side by side, not one after another").toBeLessThan(1500);
});

test("Back on the offer of the two others is its «no»: they go back, and the chests do not open again", async ({ page }) => {
  const sheet = await sharp({ create: { width: S.cell * S.cols, height: S.cell * Math.ceil(S.frames / S.cols), channels: 3, background: "#777" } }).webp().toBuffer();
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page);
  await page.route("**/api/plays/last", (r) => json(r, CHESTS));
  await page.route("**/next/peek/**", (r) => r.fulfill({ status: 200, contentType: "image/webp", body: sheet }));
  await page.route("**/api/play/chest", (r) => json(r, { outcome: "one", chest: 0, keys: 0, stars_balance: 30, rest: "held" }));
  await openGame(page);
  await home(page);
  await expect.poll(async () => !!(await hook(page)), { timeout: 40_000 }).toBe(true);
  await page.waitForTimeout(1500);
  const at = (await hook(page))!.chests[0];
  await page.mouse.click(at.x, at.y);
  await expect.poll(() => has(page, "ЗАБРАТЬ ВСЕ"), { timeout: 20_000 }).toBe(true);
  await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
  await expect.poll(() => w.of("/api/play/chest").map((h) => h.body?.action), { timeout: 10_000 }).toEqual(["one", "skip"]);
  await backHome(page);
  await home(page);
  // measures that nothing opens by itself: a fixed wait on purpose
  await page.waitForTimeout(3000);
  expect(await hook(page)).toBeUndefined();
  expect(await has(page, "ПРИЗ ЖДЁТ")).toBe(false);
});

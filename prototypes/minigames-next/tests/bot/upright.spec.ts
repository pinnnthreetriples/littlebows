// The game stands upright only (owner 2026-12-25; src/boot/turn.js): a phone on its side sees the screen that asks to turn it, over the loading
// screen and over the game, and the game under it keeps its shape: what was open is there when the phone stands again.
import { expect, test, type Page } from "@playwright/test";
import { errors, HASH, home, installTelegram, json, mockServer, openGame, playBody, QUERY, settle, texts, tgCalls } from "./tg";

const UP = { width: 390, height: 844 }, LIES = { width: 844, height: 390 }, ASKS = "Поверни экран вертикально";
const asks = (page: Page) => page.locator("#lb-turn");
const holds = async (page: Page): Promise<unknown[]> => (await tgCalls(page)).map((c) => c[0]).filter((n) => /Orientation$/.test(String(n)));
/** where a word stands on the stage */
const at = async (page: Page, word: string) => (await texts(page)).find((t) => t.text === word);

test.describe("a phone", () => {
  test.use({ viewport: UP, isMobile: true, hasTouch: true, locale: "ru-RU" });

  test("opened on its side: asked to turn from the first moment, then the game stands as on any phone", async ({ page }) => {
    const wrong = errors(page);
    await installTelegram(page);
    await mockServer(page);
    // the game's own script is still on its way
    let come = (): void => {};
    const script = new Promise<void>((r) => (come = r));
    await page.route("**/assets/main-*.js", async (r) => (await script, r.continue()));
    await page.setViewportSize(LIES);
    await page.goto(`next/${QUERY}${HASH}`, { waitUntil: "commit" });
    await expect(asks(page)).toBeVisible();
    await expect(asks(page)).toHaveText(ASKS);
    come();
    await home(page);
    await expect(asks(page), "and over the home").toBeVisible();
    expect(await holds(page), "held now, it could not be turned").toEqual(["unlockOrientation"]);
    await page.setViewportSize(UP);
    await expect(asks(page)).toBeHidden();
    await settle(page);
    const wide = (await texts(page)).filter((t) => t.text === "САПЁР" || t.text === "КРУТИТЬ");
    expect(wide.length).toBe(2);
    for (const t of wide) expect(t.x, t.text).toBeLessThan(UP.width);
    expect(await holds(page)).toEqual(["unlockOrientation", "lockOrientation"]);
    expect(wrong).toEqual([]);
  });

  test("laid on its side with a won video's cards open: no tap goes through, and they wait where they were", async ({ page }) => {
    const wrong = errors(page);
    await installTelegram(page);
    await mockServer(page);
    await page.route("**/api/plays/last", (r) => json(r, playBody()));
    await openGame(page);
    await home(page);
    await expect(asks(page)).toBeHidden();
    await expect.poll(() => at(page, "ПРОДАТЬ"), { timeout: 60_000, message: "the cards are open" }).toBeTruthy();
    await settle(page);
    const before = (await at(page, "ПРОДАТЬ"))!;
    await page.setViewportSize(LIES);
    await expect(asks(page)).toBeVisible();
    for (const [x, y] of [[422, 195], [60, 40], [800, 350]]) {
      await page.touchscreen.tap(x, y);
      expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest("#lb-turn"), [x, y]), `${x},${y}`).toBe(true);
    }
    await page.setViewportSize(UP);
    await expect(asks(page)).toBeHidden();
    await settle(page);
    const after = (await at(page, "ПРОДАТЬ"))!;
    // (a button breathes a little by itself)
    expect(Math.hypot(after.x - before.x, after.y - before.y), "the button is where it was").toBeLessThan(4);
    expect(wrong).toEqual([]);
  });
});

test("a wide window on a computer is a window: the game plays in it", async ({ page }) => {
  await installTelegram(page, { platform: "tdesktop" });
  await mockServer(page);
  await page.setViewportSize({ width: 1180, height: 820 });
  await openGame(page);
  await home(page);
  await expect(asks(page)).toBeHidden();
  expect(await holds(page)).toEqual([]);
});

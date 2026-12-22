// Fingers and tiles (contract C6, rows "pointercancel … during a deck swipe" and "«Кости» / «Сапёр» tiles").
import { test, expect, type Page } from "@playwright/test";
import { home, installTelegram, json, mockServer, openGame, playBody, settle, stateBody, tapText, texts, toasts } from "./tg";

/** the facing card of the deck on a 390×844 screen (as tests/e2e/deck.spec.ts) */
const CARD = { x: 195, y: 425 };
const deck = (page: Page) =>
  page.evaluate(() => (window as unknown as { __probe: { hook(n: string): { left: number; sold: number; kept: number } | undefined } }).__probe.hook("deck") ?? null);

test("pointercancel during a deck swipe: the drag ends without a decision, later moves do not drag the card", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  // a deck left undecided: the home opens it by itself (the same body /api/play gave)
  await page.route("**/api/plays/last", (r) => json(r, playBody()));
  await openGame(page);
  await home(page);
  await expect.poll(async () => (await texts(page)).some((t) => /^1\s*\/\s*3$/.test(t.text)), { timeout: 40_000 }).toBe(true);
  // the deck takes the finger once its buttons are up
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "ПРОДАТЬ"), { timeout: 20_000 }).toBe(true);
  await page.waitForTimeout(1500);
  await page.evaluate(() => addEventListener("pointerdown", (e) => ((window as unknown as { __pid: number }).__pid = e.pointerId), { capture: true }));
  await page.mouse.move(CARD.x, CARD.y);
  await page.mouse.down();
  for (let i = 1; i <= 5; i++) await page.mouse.move(CARD.x - i * 8, CARD.y);
  // the system takes the pointer away (a call, a notification, the OS gesture)
  await page.evaluate(() => {
    const pointerId = (window as unknown as { __pid: number }).__pid;
    dispatchEvent(new PointerEvent("pointercancel", { pointerId, bubbles: true, pointerType: "mouse" }));
  });
  // moves after the cancel are no drag any more: a far move and a release must not sell the card
  for (let i = 1; i <= 10; i++) await page.mouse.move(CARD.x - 40 - i * 20, CARD.y);
  await page.mouse.up();
  await page.waitForTimeout(1500);
  // (the probe also reports the key nest and flights: the deck's three counts are what must not move)
  expect(await deck(page)).toMatchObject({ left: 3, sold: 0, kept: 0 });
  expect((await texts(page)).some((t) => /^1\s*\/\s*3$/.test(t.text))).toBe(true);
});

for (const name of ["КОСТИ", "САПЁР"]) {
  test(`the «${name}» tile says the game is coming soon and stays in the new game`, async ({ page }) => {
    await installTelegram(page);
    await mockServer(page);
    await openGame(page);
    await home(page);
    const before = page.url();
    await tapText(page, new RegExp(`^${name}$`));
    await expect.poll(() => toasts(page), { timeout: 5_000 }).toContain("Эта игра скоро откроется");
    await page.waitForTimeout(1500);
    expect(page.url(), "no jump to another page").toBe(before);
  });
}

// the tiles are coming soon in the bot: no «бесплатно» badge and no timer, whatever /api/state says of the old games
for (const side of ["free", "spent", "off"] as const) {
  test(`the «КОСТИ» and «САПЁР» tiles (old games ${side} in /api/state): no badge, no timer`, async ({ page }) => {
    await installTelegram(page);
    await mockServer(page, stateBody({ sideGames: side }));
    await openGame(page);
    await home(page);
    // the tiles come in after the top of the home: between the two the page holds still with no tile on it (CI 2026-12-22)
    await expect.poll(async () => (await texts(page)).filter((t) => ["КОСТИ", "САПЁР"].includes(t.text)).length, { timeout: 15_000, message: "both tiles are on the stage" }).toBe(2);
    await settle(page);
    const all = await texts(page);
    for (const name of ["КОСТИ", "САПЁР"]) {
      const title = all.find((t) => t.text === name);
      expect(title, `the ${name} tile`).toBeTruthy();
      // the tile: its column, from ~110 px above its title down to just below it
      const cx = title!.x + title!.w / 2;
      const inTile = all.filter((t) => Math.abs(t.x + t.w / 2 - cx) < 95 && t.y > title!.y - 110 && t.y < title!.y + 60 && t !== title);
      expect(inTile.map((t) => t.text).filter((s) => /БЕСПЛАТНО|^\d{1,2}:\d\d(:\d\d)?$/.test(s)), `badge or timer on ${name}`).toEqual([]);
    }
  });
}

// Fingers and tiles (contract C6, rows "pointercancel … during a deck swipe" and "«Кости» / «Сапёр» tiles").
import { test, expect, type Page } from "@playwright/test";
import { HASH, QUERY, home, installTelegram, json, mockServer, openGame, playBody, stateBody, tapText, texts } from "./tg";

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
  expect(await deck(page)).toEqual({ left: 3, sold: 0, kept: 0 });
  expect((await texts(page)).some((t) => /^1\s*\/\s*3$/.test(t.text))).toBe(true);
});

for (const name of ["КОСТИ", "САПЁР"]) {
  test(`the «${name}» tile opens the old app, keeping the query and hash`, async ({ page }) => {
    await installTelegram(page);
    await mockServer(page);
    await openGame(page);
    await home(page);
    await tapText(page, new RegExp(`^${name}$`));
    await page.waitForURL((u) => u.pathname === "/", { timeout: 10_000 });
    await expect(page).toHaveTitle("OLD APP");
    const u = new URL(page.url());
    expect([u.search, u.hash]).toEqual([QUERY, HASH]);
  });
}

// «no fake timer, no «бесплатно» badge unless real data»: the badge and the timer follow the game's own entry in
// /api/state (free_available, free_resets_in), as the old Mini App does
for (const [side, banned] of [["off", /БЕСПЛАТНО|^\d{1,2}:\d\d(:\d\d)?$/], ["spent", /БЕСПЛАТНО/]] as const) {
  test(`the «КОСТИ» and «САПЁР» tiles with their games ${side === "off" ? "not in /api/state" : "free try used"}: no made-up badge${side === "off" ? " or timer" : ""}`, async ({ page }) => {
    await installTelegram(page);
    await mockServer(page, stateBody({ sideGames: side }));
    await openGame(page);
    await home(page);
    const all = await texts(page);
    for (const name of ["КОСТИ", "САПЁР"]) {
      const title = all.find((t) => t.text === name);
      expect(title, `the ${name} tile`).toBeTruthy();
      // the tile: its column, from ~110 px above its title down to just below it
      const cx = title!.x + title!.w / 2;
      const inTile = all.filter((t) => Math.abs(t.x + t.w / 2 - cx) < 95 && t.y > title!.y - 110 && t.y < title!.y + 60 && t !== title);
      expect(inTile.map((t) => t.text).filter((s) => banned.test(s)), `made-up badge or timer on ${name}`).toEqual([]);
    }
  });
}

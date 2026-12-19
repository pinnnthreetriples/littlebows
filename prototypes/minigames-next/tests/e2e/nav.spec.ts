// One app, one history: every screen, sheet and entry point opens inside the page (the address never changes, no frame
// is ever made), and Back — Telegram's (the app's own back()) and the browser's — walks back to the home.
import { test, expect, type Page } from "./fast";
import { nightSpot, open, settle, texts } from "./helpers";

const depth = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { depth(): number } }).__probe.depth());
const tgBack = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
/** a screen `d` deep is open and stands still: its parts come in one by one, and on a busy machine later than a fixed wait */
const stands = async (page: Page, d: number) => {
  await expect.poll(async () => (await depth(page)) >= d && !(await page.evaluate(() => (window as unknown as { __probe: { busy(): boolean } }).__probe.busy())), { timeout: 20_000 }).toBe(true);
  await settle(page);
};
const tap = async (page: Page, x: number, y: number, wait = 2000) => {
  await page.mouse.click(x, y);
  await page.waitForTimeout(wait);
};
const tapText = async (page: Page, re: RegExp, wait = 2000) => {
  const t = (await texts(page)).find((x) => re.test(x.text));
  if (!t) throw new Error(`no text ${re} among: ${(await texts(page)).map((x) => x.text).join(" | ")}`);
  await tap(page, t.x + t.w / 2, t.y + t.h / 2, wait);
};

/** opens the home, then `walk`; checks it went deeper; then backs out (Telegram and browser Back by turns) to the home */
async function path(page: Page, query: string, walk: (page: Page) => Promise<void>, minDepth = 2): Promise<void> {
  await page.setViewportSize({ width: 390, height: 844 });
  const paths: string[] = [];
  page.on("framenavigated", (f) => f === page.mainFrame() && paths.push(new URL(f.url()).pathname));
  await open(page, `q=high&disc=50&${query}`);
  const start = await page.evaluate(() => location.pathname);
  if (!/show=/.test(query)) {
    await expect.poll(async () => (await texts(page)).map((t) => t.text).join(" "), { timeout: 20_000 }).toMatch(/СКИДКА/);
    await stands(page, 1);
  }
  await walk(page);
  await expect.poll(() => depth(page), { timeout: 10_000 }).toBeGreaterThanOrEqual(minDepth);
  for (let i = 0; i < 8 && (await depth(page)) > 1; i++) {
    if (i % 2) await page.goBack();
    else await tgBack(page);
    await page.waitForTimeout(1600);
  }
  expect(await depth(page)).toBe(1);
  expect(await page.evaluate(() => location.pathname)).toBe(start);
  expect(new Set(paths)).toEqual(new Set([start]));
  expect(page.frames().length).toBe(1);
  expect(await page.evaluate(() => document.querySelectorAll("iframe").length)).toBe(0);
  // the home is what shows: its offer card and no screen over the canvas
  expect(await page.evaluate(() => [...document.querySelectorAll(".dm-screen")].filter((e) => !(e as HTMLElement).hidden).length)).toBe(0);
  // (the home's entrance lays its parts in one by one: wait for it to finish)
  await expect.poll(async () => (await texts(page)).map((t) => t.text).join(" "), { timeout: 20_000 }).toMatch(/СКИДКА/);
}

test("tries chip → «ПОПЫТКИ» and back", ({ page }) => path(page, "keys=0", (p) => tap(p, 367, 37)));
test("stars chip → «НЕ ХВАТАЕТ ЗВЁЗД» (15 of 20: under 80 %) and back", ({ page }) => path(page, "keys=0", (p) => tap(p, 211, 37)));
test("offer card → «ЛИЧНАЯ СКИДКА» and back", ({ page }) => path(page, "keys=0", (p) => tapText(p, /^СКИДКА/)));
test("profile → «ПОПОЛНИТЬ» sheet, back twice", ({ page }) =>
  path(page, "keys=0", async (p) => {
    await tap(p, 36, 34, 3000);
    await stands(p, 2);
    await tapText(p, /^ПОПОЛНИТЬ$/);
  }, 3));
test("profile → the owner's gear → the editor, back twice", ({ page }) =>
  path(page, "keys=0&owner=1", async (p) => {
    await tap(p, 36, 34, 3000);
    await stands(p, 2);
    await tap(p, 353, 41, 3000);
    await expect.poll(async () => (await texts(p)).some((t) => t.text === "НАСТРОЙКИ"), { timeout: 10_000, message: "the editor's tabs" }).toBe(true);
  }, 3));
test("the wheel → the game mode and back", ({ page }) => path(page, "keys=0", (p) => tap(p, 195, 376, 3500)));
test("the game with no tries and almost enough stars (18 of 20) → «ПОЧТИ ХВАТАЕТ» over the game, back twice", ({ page }) =>
  path(page, "keys=0&tr=0&free=0&bal=18", async (p) => {
    await tap(p, 195, 376, 3500);
    await tap(p, 195, 393, 2500);
    expect((await texts(p)).map((t) => t.text).join(" ")).toMatch(/ПОЧТИ ХВАТАЕТ/);
  }, 3));
test("the night wheel (door) → the room and back", ({ page }) => path(page, "keys=2&found=1", async (p) => { const s = await nightSpot(p); await tap(p, s.x, s.y, 7000); }));
test("a win window → back to the home", ({ page }) => path(page, "keys=0&show=1", (p) => p.waitForTimeout(4000)));
test("the deck (chest opened from a win) → back to the home", ({ page }) =>
  path(page, "keys=0&show=4", async (p) => {
    // the window's button comes at the end of its entrance (slow in the software-drawn test browser)
    await expect.poll(async () => (await texts(p)).some((t) => t.text === "ОТКРЫТЬ СУНДУК"), { timeout: 30_000 }).toBe(true);
    await p.waitForTimeout(1000);
    await tapText(p, /^ОТКРЫТЬ СУНДУК$/, 14000);
  }));

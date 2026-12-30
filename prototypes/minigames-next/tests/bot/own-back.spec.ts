// The ways out (ui/pixi/back.ts). Inside Telegram the game draws no arrow and no cross: Telegram's own Back stands over it on every screen and
// takes one step back (owner 2026-12-26). The web version of the bot has no such button: there the screens keep theirs.
import { test, expect, type Page } from "@playwright/test";
import { errors, go, home, installBrowser, installTelegram, json, mockServer, openGame, ownWays, playBody, settle, spinOnce, stateBody, tapLabel, tapText, texts, tgBack, watch } from "./tg";

const depth = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { depth(): number } }).__probe.depth());
const sees = (page: Page, re: RegExp) => expect.poll(async () => (await texts(page)).some((t) => re.test(t.text) && !t.off), { timeout: 40_000, message: String(re) }).toBe(true);
const TRIES = playBody({ videos: 0, held: false, cards: undefined, won_tries: 2, tries: 2, sector: 1, product_name: "2 попытки", order_id: null, free: false });

/** a screen that stands: a picture of it goes to the report */
async function stands(page: Page, name: string): Promise<void> {
  await settle(page);
  await test.info().attach(name, { body: await page.screenshot(), contentType: "image/png" });
}
// back() pops the scene before backTo() finishes the transition. The wheel cannot take the tap yet.
async function homeAfterBack(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => (window as unknown as { __probe: { busy(): boolean } }).__probe.busy())).toBe(false);
  await home(page);
}

async function start(page: Page): Promise<{ w: ReturnType<typeof watch>; errs: string[] }> {
  const w = watch(page), errs = errors(page);
  await mockServer(page, stateBody({ keys: 2, tries: 5 }));
  await page.route("**/api/play", (r) => json(r, TRIES));
  return { w, errs };
}

test("inside Telegram no screen has an arrow or a cross, and Telegram's Back leads out of each", async ({ page }) => {
  await installTelegram(page, { fullscreen: { safe: 47, content: 46 } });
  const { w, errs } = await start(page);
  await openGame(page);
  await home(page);
  for (const id of ["profile", "room"]) {
    await go(page, id);
    await stands(page, id);
    expect(await ownWays(page), id).toEqual([]);
    // «КАК ИГРАТЬ» of the first visit may stand over the room
    await expect.poll(async () => ((await depth(page)) > 1 && (await tgBack(page)), depth(page)), { intervals: [1500], timeout: 30_000 }).toBe(1);
    await homeAfterBack(page);
  }
  await spinOnce(page, () => w.count("/api/play") > 0);
  await sees(page, /^Крутить ещё$/i);
  await stands(page, "win");
  expect(await ownWays(page), "the win window").toEqual([]);
  await tgBack(page);
  await expect.poll(() => depth(page), { message: "the window is closed, the wheel's game stands" }).toBe(2);
  await stands(page, "wheel");
  expect(await ownWays(page), "the wheel's game").toEqual([]);
  await tapLabel(page, "plus");
  await sees(page, /^ПОПЫТКИ$/);
  await stands(page, "sheet");
  expect(await ownWays(page), "a sheet").toEqual([]);
  await tgBack(page);
  await expect.poll(() => depth(page), { message: "the sheet is closed" }).toBe(2);
  await tgBack(page);
  await expect.poll(() => depth(page), { message: "the home" }).toBe(1);
  expect(errs).toEqual([]);
});

test("the web version keeps the arrow and the crosses, and they lead back", async ({ page }) => {
  await installBrowser(page);
  const { w, errs } = await start(page);
  await page.goto("next/#dc=web.1-a_b");
  await home(page);
  await go(page, "profile");
  await stands(page, "web-profile");
  expect(await ownWays(page)).toEqual(["back"]);
  await tapLabel(page, "back");
  await expect.poll(() => depth(page)).toBe(1);
  await homeAfterBack(page);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await sees(page, /^Крутить ещё$/i);
  await stands(page, "web-win");
  expect(await ownWays(page)).toContain("close");
  await tapLabel(page, "close");
  await expect.poll(() => depth(page)).toBe(2);
  await tapLabel(page, "plus");
  await sees(page, /^ПОПЫТКИ$/);
  await stands(page, "web-sheet");
  expect(await ownWays(page)).toContain("sheetClose");
  await tapLabel(page, "sheetClose");
  await expect.poll(() => depth(page)).toBe(2);
  expect(errs).toEqual([]);
});

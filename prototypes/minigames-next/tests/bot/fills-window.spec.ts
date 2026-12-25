// The game fills its window whenever it grows and whatever the phone says of it. The owner's picture of an iPhone, 2026-12-25: «ВЫИГРАЙ
// ВИДЕО», opened from «🎞 Пробники», was cut off 130 px over the bottom of the screen: Telegram had grown the window to the whole screen
// while the renderer was starting, and the picture kept the old size.
import { expect, test, type Page } from "@playwright/test";
import { go, HASH, home, homeAtRest, installTelegram, mockServer, openGame, QUERY, settle, texts } from "./tg";
import { openSamples } from "./owner";

interface Gsap { globalTimeline: { timeScale(k: number): void } }
const SHEET = { width: 390, height: 712 }, WHOLE = { width: 390, height: 844 };

/** An iPhone in Telegram's sheet that never says that the window has grown: its numbers stay old and no event comes. */
async function deafPhone(page: Page): Promise<void> {
  await page.setViewportSize(SHEET);
  await page.addInitScript((h) => {
    Object.defineProperty(window, "innerHeight", { get: () => h });
    for (const on of [window, window.visualViewport!]) on.addEventListener("resize", (e) => e.stopImmediatePropagation(), true);
  }, SHEET.height);
  await installTelegram(page, { platform: "ios" });
  await mockServer(page);
}
/** how much of the window is empty under the picture, px */
const strip = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.clientHeight - document.getElementById("stage")!.getBoundingClientRect().bottom);
const filled = (page: Page, where: string) => expect.poll(() => strip(page), { message: `no empty strip under ${where}` }).toBe(0);
/** the middle of the lowest «КРУТИТЬ» (the sheet's own; the home's stands under it) */
const button = async (page: Page): Promise<number> => Math.max(...(await texts(page)).filter((t) => t.text.replace(/\s+/g, " ") === "КРУТИТЬ" && !t.off).map((t) => t.y + t.h / 2));
const shown = (page: Page) => expect.poll(async () => (await texts(page)).some((t) => t.text.replace(/\s+/g, " ") === "ВЫИГРАЙ ВИДЕО"), { timeout: 60_000 }).toBe(true);

test("the window grows and the phone's numbers do not: the home and the profile fill it, and shrink with it", async ({ page }) => {
  await deafPhone(page);
  await openGame(page);
  await homeAtRest(page);
  await page.setViewportSize(WHOLE);
  await filled(page, "the home");
  await go(page, "profile");
  await filled(page, "the profile");
  await page.setViewportSize(SHEET);
  await filled(page, "the profile in the small window");
});

/** The game's animations all but stand still, from the frame «ВЫИГРАЙ ВИДЕО» comes into: the sheet is on its way up. */
const haltRising = (page: Page) => page.waitForFunction(() => {
  const w = window as unknown as { __probe?: { texts(): { text: string }[] }; __gsap: Gsap };
  if (!w.__probe?.texts().some((t) => t.text.replace(/\s+/g, " ") === "ВЫИГРАЙ ВИДЕО")) return false;
  w.__gsap.globalTimeline.timeScale(0.001);
  return true;
}, null, { timeout: 60_000 });

for (const rising of [true, false])
  test(`«ВЫИГРАЙ ВИДЕО»: the window grows ${rising ? "while it rises" : "once it stands"}, the sheet stands at the bottom of the new one`, async ({ page }) => {
    await deafPhone(page);
    await page.addInitScript(() => {
      const w = window as unknown as { __gsapHook(g: Gsap): void; __gsap: Gsap }, was = w.__gsapHook;
      w.__gsapHook = (g) => (was(g), void (w.__gsap = g));
    });
    await page.setViewportSize(WHOLE);
    await openSamples(page);
    await home(page);
    await shown(page);
    await settle(page);
    const usual = await button(page);

    await page.goto("about:blank");
    await page.setViewportSize(SHEET);
    await page.goto(`next/${QUERY}&open=video${HASH}`);
    if (rising) await haltRising(page);
    else {
      await home(page);
      await shown(page);
      await settle(page);
    }
    await page.setViewportSize(WHOLE);
    await filled(page, "the sheet");
    if (rising) await page.evaluate(() => void (window as unknown as { __gsap: Gsap }).__gsap.globalTimeline.timeScale(1));
    await settle(page);
    expect(Math.abs((await button(page)) - usual), "the button is where a phone opened whole has it").toBeLessThanOrEqual(2);
  });

test("the window grows while the renderer starts: the sheet is not cut off", async ({ page }) => {
  await deafPhone(page);
  let asked = (): void => undefined, grown = (): void => undefined;
  const starts = new Promise<void>((r) => (asked = r)), whole = new Promise<void>((r) => (grown = r));
  await page.route("**/assets/WebGLRenderer-*.js", async (r) => {
    asked();
    await whole;
    await r.continue();
  });
  await page.goto(`next/${QUERY}&open=video${HASH}`);
  await starts;
  await page.setViewportSize(WHOLE);
  // the game has heard of it before there is a renderer to tell
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  grown();
  await home(page);
  await shown(page);
  await filled(page, "the sheet");
});

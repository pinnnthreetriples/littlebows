// The loading screen hands over to the home without a move and without a ghost (owner's recording 2026-12-20: the scene
// slid ~30 px and grew at the end of the loading, then the whole finished home showed through the fading screen).
//  • The screen hangs the scene where the home had it the last time in a window of this size (src/boot/loader.js `kept`):
//    from the second opening on the two places are one, to half a pixel. The first opening in a window gets the place
//    counted by the home's own rules (src/boot/place.js): a slide of a few pixels at most, once.
//  • The home's parts come in only when the screen is off the page: their entrance starts after it, never under it.
import { expect, test, type Page } from "@playwright/test";
import { SIZES } from "./helpers";
import { SIDE, WIDE } from "../windows";
import { bootLook } from "../../src/design/parts/boot";

interface Box { x: number; y: number; w: number }
/** the scene's place on the loading screen and on the home and the slide set between them, read in the frame the game says it is up: the
 *  screen fades in a third of a second, and a second question to a busy page came when it was off */
const places = async (page: Page) => (await page.waitForFunction(() => {
  const w = window as unknown as { lbBoot: { box(): Box }; __probe: { hook(n: string): Box } };
  if (document.body.dataset.error) throw new Error(`the game did not start: ${document.body.dataset.error}`);
  return document.documentElement.classList.contains("ready")
    && { boot: w.lbBoot.box(), home: w.__probe.hook("foyer"), slide: document.querySelector<HTMLElement>("#lb-boot .pic")!.style.transform };
}, null, { timeout: 60_000 }).then((h) => h.jsonValue())) as { boot: Box; home: Box; slide: string };
const off = (a: Box, b: Box) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.w - b.w));
const mark = (page: Page, name: string) => page.evaluate((n) => performance.getEntriesByName(n)[0]?.startTime ?? -1, name);
/** how far the first opening in a window may slide (px): the counted place is close, not exact */
const FIRST = 4;
const ALL = new Map([...SIZES, ...SIDE, ...WIDE].map((s) => [s.join("x"), s]));

for (const [w, h] of ALL.values())
  test(`the loading screen's scene is the home's ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("index.html?demo&q=low");
    const first = await places(page);
    expect(off(first.boot, first.home), "the first opening in this window slides a little at most").toBeLessThanOrEqual(FIRST);
    await page.waitForFunction(() => !document.getElementById("lb-boot"), null, { timeout: 15_000 });
    await page.reload();
    const again = await places(page);
    expect(off(again.boot, again.home), "the second opening: one place, nothing moves").toBeLessThanOrEqual(bootLook.keep.near);
    expect(again.slide, "no slide is set").toBe("");
  });

test("the home's parts come in after the loading screen has gone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("index.html?demo&q=low");
  // read in the page, in the frame the game is up: the screen fades in a third of a second, less than two trips to a busy page take
  const up = await page.waitForFunction(() => (document.documentElement.classList.contains("ready") || document.body.dataset.error) && {
    screen: !!document.getElementById("lb-boot"),
    entrance: performance.getEntriesByName("lb-entrance").length,
  }, null, { timeout: 60_000 }).then((h) => h.jsonValue());
  // under the screen the wheel waits at the start of its pop, the entrance has not begun
  expect(up, "the screen is still up when the game is, and no entrance under it").toEqual({ screen: true, entrance: 0 });
  await page.waitForFunction(() => performance.getEntriesByName("lb-entrance").length > 0, null, { timeout: 15_000 });
  expect(await page.locator("#lb-boot").count(), "the screen is off the page").toBe(0);
  expect(await mark(page, "lb-entrance")).toBeGreaterThanOrEqual(await mark(page, "lb-cover-gone"));
});

test("the page and Telegram's bars have one colour before the game's script", async ({ page }) => {
  const html = await (await page.request.get("index.html")).text();
  const theme = /<meta name="theme-color" content="(#[0-9a-f]{6})"/.exec(html)?.[1];
  expect(theme, "the colour is written into the page").toBeTruthy();
  expect(html, "no mark left unfilled").not.toContain("__PAGE_BG__");
  expect(html, "the page's background").toMatch(new RegExp(`html, ?body ?\\{[^}]*background: ?${theme}`));
  expect(html, "the bars, in the first script").toContain(`bg = "${theme}"`);
});

// What the graphics card holds while «Барабаны» are played. The pictures of the rare shows (a video, a discount, a big win) lay on it all the visit: 41 MiB of 196 (2026-12-25).
// Now they come there with the spin that brings their show and leave it after.
import { expect, test, type Page } from "@playwright/test";
import { DEMO, demo } from "./demo";
import { install } from "../perf/recorder";
import { enterAgain, reels, until } from "./reelsPage";
import { sent, watchSent } from "./reelsSent";
import { allFrames, backHome, home, installTelegram, settle, tapLabel } from "./tg";

// a phone's screen: at one pixel a point the pictures take a quarter
test.use({ deviceScaleFactor: 2 });
test.beforeEach(({ page }) => allFrames(page, false));

/** On Low, a 4 GB phone's level, at rest and in a spin that brings no show, MiB: 91.3 measured (2026-12-25; 132.7 before), and with it 13 or 14 pages of what the game paints by code, 5.3 each, which the home
 *  fills too (how many depends on what it had time to make). The smallest sheet of a show is 2.8. */
const LIMIT = 92, PAGES = 14, PAGE = 1024;
interface Pic { w: number; h: number; mib: number }
const painted = (t: Pic): boolean => t.w === PAGE && t.h === PAGE;
const pictures = (page: Page): Promise<Pic[]> => page.evaluate(() => (window as unknown as { __probe: { textures(): Pic[] } }).__probe.textures());
/** MiB on the card, all but those pages; how many of them there are */
const held = async (page: Page): Promise<number> => (await pictures(page)).reduce((s, t) => s + (painted(t) ? 0 : t.mib), 0);
const pages = async (page: Page): Promise<number> => (await pictures(page)).filter(painted).length;
/** the shows' pictures were drawn once after the way in, and have left */
async function ready(page: Page): Promise<number> {
  await until(page, (r) => r.made, "the pictures of the rare shows have come");
  return light(page);
}
async function light(page: Page): Promise<number> {
  await expect.poll(() => held(page), { timeout: 60_000, message: "MiB on the graphics card with no show on" }).toBeLessThanOrEqual(LIMIT);
  await expect.poll(() => pages(page), { timeout: 30_000, message: "pages painted by code, with the home's off the card" }).toBeLessThanOrEqual(PAGES);
  return held(page);
}

test("«Барабаны»: the pictures of the rare shows are on the graphics card only for their show, visit after visit", DEMO, async ({ page }) => {
  test.setTimeout(300_000);
  await install(page);
  await installTelegram(page);
  // nothing, a thousand stars, nothing, three tickets and (the fourth spin) the gears, a coupon
  await page.goto(`${await demo()}?demo&tr=20&bal=1240&q=low&reels=4`);
  await home(page);
  await settle(page);
  // The shop light stays on the card. Include it in the baseline before comparing visits.
  await expect.poll(() => page.evaluate(() => {
    type Probe = { hook(n: string): { made?: boolean; left?: number } | undefined };
    const { __probe } = window as unknown as { __probe: Probe };
    return __probe.hook("shop")?.made === true && __probe.hook("ahead")?.left === 0;
  }), { timeout: 60_000, message: "the home has finished preparing its windows" }).toBe(true);
  const rest: number[] = [];
  for (let visit = 0; visit < 4; visit++) {
    await enterAgain(page);
    rest.push(await ready(page));
    if (visit === 3) break;
    await backHome(page);
    await settle(page);
  }
  /** one spin to its end: the most MiB in it */
  const spin = async (): Promise<number> => {
    let most = 0;
    await tapLabel(page, "gem");
    await until(page, (r) => r.busy, "the reels run");
    await expect.poll(async () => {
      most = Math.max(most, await held(page));
      return (await reels(page))!.busy;
    }, { timeout: 90_000, intervals: [100], message: "the spin and its show are over" }).toBe(false);
    return most;
  };
  // As in open-budget, wait for the discount page to finish painting its atlas before counting spin uploads.
  await until(page, (r) => r.staged, "the discount page is ready");
  await settle(page);
  await light(page);
  await watchSent(page);
  const plain = [await spin()], big = await spin(), after = [await light(page)];
  plain.push(await spin());
  const gears = await spin(), coupon = await spin();
  after.push(await light(page));
  const { standing, crowd, all } = await sent(page), line = (a: number[]): string => a.map((x) => x.toFixed(1)).join(" ");
  console.log(`reels, MiB beside ${await pages(page)} painted pages: at rest ${line(rest)}, in spins without a show ${line(plain)}, a big win ${big.toFixed(1)}, the gears ${gears.toFixed(1)}, a coupon ${coupon.toFixed(1)}, after them ${line(after)}; pictures sent ${all}`);
  expect(Math.max(...plain), "MiB in a spin that brings no show").toBeLessThanOrEqual(LIMIT);
  expect(rest[3], "four visits add nothing").toBeLessThanOrEqual(rest[0] + 0.5);
  expect(standing, "pictures sent once the reels stand, in a show too").toEqual([]);
  expect(crowd, "pictures sent in one frame of the running reels").toBeLessThanOrEqual(1);
  expect(all, "the shows' pictures came with their spins").toBeGreaterThan(0);
});

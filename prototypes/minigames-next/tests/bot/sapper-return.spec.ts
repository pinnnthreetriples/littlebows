// A round of «Сапёр» waits for the player: he goes to the home and back, before the answer or after it, and it goes on with
// nothing paid again. Back at the worst moments (the chests, the win window, the last hat) leaves the game whole.
import { test, expect, type Page } from "@playwright/test";
import { backHome, home, tapText, tgCalls, toasts } from "./tg";
import { LONG, OPEN_CHESTS, SHOP, back, boot, closeSale, counters, depth, chooseChest, fresh, hats, into, nests, open, sale, sapper, sapperServer, sees, tap, takeChest, trio, winUp, type Server } from "./sapperServer";

const leave = (page: Page) => backHome(page);
const hub = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): { wheel: { x: number; y: number } } | undefined } }).__probe.hook("spinShow")?.wheel);
/** one spin of the wheel for two tries, its window closed, home again */
async function spinWheel(page: Page, s: Server): Promise<void> {
  const n = s.posts(1);
  // the wheel on the home leads into its game, the ruby in its hub spins (a tap during an entrance waits or is passed over)
  await page.mouse.click(195, 376);
  await expect.poll(async () => {
    if (s.posts(1) > n) return true;
    const at = await hub(page);
    if (at) await page.mouse.click(at.x, at.y);
    return false;
  }, { ...LONG, intervals: [700] }).toBe(true);
  await expect.poll(sees(page, /^Крутить ещё$|^ЕЩЁ ЗА/i), LONG).toBe(true);
  await page.waitForTimeout(300); // the window takes its Back once it stands
  await back(page);
  await expect.poll(sees(page, /^Крутить ещё$|^ЕЩЁ ЗА/i), LONG).toBe(false);
  await leave(page);
  await home(page); // the wheel's game is still going down: a tile takes no tap until the home stands
}
/** the home reads the state again, as on the way back to the page */
async function look(page: Page, s: Server): Promise<void> {
  const n = s.w.count("/api/state");
  await page.waitForTimeout(3100); // a look is not repeated within 3 s of the last
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => s.w.count("/api/state"), LONG).toBeGreaterThan(n);
}

test("two hats and a pair: home and back, the same round; the chests answer for its id after a spin in between", async ({ page }) => {
  test.slow();
  const s = await sapperServer(page, { sapper: ["video"], wheel: ["tries"] });
  await boot(page);
  await into(page, true);
  await open(page, 4);
  await open(page, 5);
  await page.waitForTimeout(1500); // the prizes fly into their nests
  const before = { hats: await hats(page), nests: await nests(page) };
  expect(before.nests.filter(Boolean)).toHaveLength(2);
  await leave(page);
  await spinWheel(page, s);
  await into(page);
  expect({ hats: await hats(page), nests: await nests(page) }).toEqual(before);
  await open(page, 0);
  await winUp(page);
  await tapText(page, OPEN_CHESTS, 40_000);
  await takeChest(page);
  await fresh(page);
  expect(s.w.of("/api/play/chest").map((h) => h.body?.play_id)).toEqual([41]);
  expect([s.posts(3), s.posts(1)]).toEqual([1, 1]);
  expect(s.errs).toEqual([]);
});

for (const when of ["1.5 s after the home stands", "during the way out"])
  test(`Back before the answer, which comes ${when}: the first hat tapped then opens for nothing`, async ({ page }) => {
    test.slow();
    const s = await sapperServer(page, { sapper: ["video"], tries: 1 });
    let send!: () => void;
    s.gate = new Promise((r) => (send = r));
    await boot(page);
    await into(page, true);
    await tap(page, 4);
    await expect.poll(() => s.posts(3), LONG).toBe(1);
    await back(page);
    if (when === "during the way out") {
      await page.waitForTimeout(100);
      send();
      await leave(page);
    } else {
      await leave(page);
      await page.waitForTimeout(300); // the slow answer
      send();
    }
    await page.waitForTimeout(500); // measures that the answer brings nothing to the home
    expect([await sees(page, /^ПРИЗ ЖДЁТ$/)(), !!(await trio(page)), await depth(page)]).toEqual([false, false, 1]);
    await into(page);
    expect(await sees(page, /^25$/)(), "no price tag: the next hat is paid already").toBe(false);
    // (an answer that came while the scene was still going left its hat open: the player saw it)
    const opened = (await hats(page))[4] === "open";
    if (when !== "during the way out") expect(opened, "left before the answer: no hat of it is open").toBe(false);
    for (const i of opened ? [8, 3] : [8, 3, 0]) await open(page, i);
    await winUp(page);
    await tapText(page, OPEN_CHESTS, 40_000);
    await takeChest(page);
    await fresh(page);
    expect(s.posts(3)).toBe(1);
    expect(s.errs).toEqual([]);
  });

test("the tries a round won are not in the counters before its window", async ({ page }) => {
  test.slow();
  const s = await sapperServer(page, { sapper: ["tries"] });
  await boot(page);
  await into(page, true);
  await open(page, 4);
  await leave(page);
  await look(page, s);
  expect(await counters(page)).toEqual([100, 2]);
  await into(page);
  for (const i of [8, 3]) await open(page, i);
  await winUp(page);
  await tapText(page, /^Играть ещё$/i, 40_000);
  await fresh(page);
  await leave(page);
  await expect.poll(() => counters(page), LONG).toEqual([100, 4]);
  expect(s.posts(3)).toBe(1);
  expect(s.errs).toEqual([]);
});

test("a bomb round left after one hat goes on to the bomb, and the next game is paid", async ({ page }) => {
  test.slow();
  const s = await sapperServer(page, { sapper: ["bomb", "bomb"] });
  await boot(page);
  await into(page, true);
  await open(page, 4);
  await leave(page);
  await into(page);
  await open(page, 5);
  await winUp(page);
  await expect.poll(sees(page, /^НЕ ПОВЕЗЛО$/), LONG).toBe(true);
  await tapText(page, /^Играть ещё$/i, 40_000);
  await fresh(page);
  expect(s.posts(3)).toBe(1);
  await open(page, 4);
  expect(s.posts(3)).toBe(2);
  expect(s.errs).toEqual([]);
});

test("the coupon's «КУПИТЬ» opens the bot on the count", async ({ page }) => {
  test.slow();
  const s = await sapperServer(page, { sapper: ["coupon"] });
  await boot(page);
  await into(page, true);
  for (const i of [4, 5, 3]) await open(page, i);
  await winUp(page);
  await tapText(page, /^Купить$/i, 40_000);
  await expect.poll(async () => (await tgCalls(page)).filter((c) => c[0] === "openTelegramLink").map((c) => c[1]), LONG)
    .toEqual([expect.stringMatching(new RegExp(`^${SHOP.replace(/[?]/g, "\\?")}_\\d+$`))]);
  expect(s.posts(3)).toBe(1);
  expect(s.errs).toEqual([]);
});

// (the longer gap on a video alone: its chests are what the second Back can reach by then)
for (const [prize, gap] of [["video", 60], ["video", 250], ["sale", 60], ["tries", 60]] as const)
    test(`two Backs ${gap} ms apart on the win window of a ${prize}: the scene stays whole`, async ({ page }) => {
      test.slow();
      // (one of them spins the wheel to its end, the others see it take the tap: a spin costs as much as the rest)
      const spins = prize === "video" && gap === 60;
      const s = await sapperServer(page, { sapper: [prize, "bomb"], wheel: ["tries"] });
      await boot(page);
      await into(page, true);
      for (const i of [4, 5, 3]) await open(page, i);
      await winUp(page);
      await page.waitForTimeout(300); // the window stands
      await page.evaluate((ms) => new Promise<void>((done) => {
        const p = (window as unknown as { __probe: { back(): void } }).__probe;
        p.back();
        setTimeout(() => (p.back(), done()), ms);
      }), gap);
      await page.waitForTimeout(1500); // measures that nothing goes on leaving
      if (prize === "video") {
        // the second Back came before the chests stood, or left them undecided: then they open at the next entry
        if (!(await trio(page))) {
          await leave(page);
          await into(page);
        }
        await takeChest(page);
      } else if (prize === "sale") {
        // (its page is made whole before it shows: on a slow machine longer than the wait above)
        await expect.poll(async () => !!(await sale(page)), { ...LONG, message: "a discount's chests are not given up unseen" }).toBe(true);
        await closeSale(page);
      }
      await fresh(page);
      await open(page, 4); // a new game
      await leave(page);
      if (spins) await spinWheel(page, s);
      else {
        await page.mouse.click(195, 376);
        await expect.poll(() => hub(page).then((at) => !!at && sees(page, /^Сапёр$/)().then((tile) => !tile)), LONG).toBe(true);
      }
      expect([s.posts(3), s.posts(1)]).toEqual([2, spins ? 1 : 0]);
      expect(await toasts(page)).toEqual([]);
      expect(s.errs).toEqual([]);
    });

for (const after of [100, 1500])
  test(`Back ${after} ms after the last hat: the window is up or comes at the next entry, one payment`, async ({ page }) => {
    test.slow();
    const s = await sapperServer(page, { sapper: ["tries"] });
    await boot(page);
    await into(page, true);
    for (const i of [4, 5]) await open(page, i);
    await tap(page, 3);
    await page.waitForTimeout(after); // the moment under test
    await back(page);
    const up = async () => (await sapper(page))?.win === true;
    const gone = async () => !(await sapper(page)) && (await depth(page)) === 1;
    await expect.poll(async () => (await up()) || (await gone()), LONG).toBe(true);
    if (await gone()) {
      await into(page);
      // left before the last hat had opened: it is still to be tapped
      if ((await hats(page))[3] === "closed") await tap(page, 3);
      await winUp(page);
    }
    await tapText(page, /^Играть ещё$/i, 40_000);
    await fresh(page);
    expect(s.posts(3)).toBe(1);
    expect(s.errs).toEqual([]);
  });

test("Back on the chosen chest, then home: the chests do not come again", async ({ page }) => {
  test.slow();
  const s = await sapperServer(page, { sapper: ["video"] });
  await boot(page);
  await into(page, true);
  for (const i of [4, 5, 3]) await open(page, i);
  await tapText(page, OPEN_CHESTS, 40_000);
  await chooseChest(page);
  await back(page);
  await expect.poll(async () => !!(await trio(page)), LONG).toBe(false);
  await leave(page);
  await page.waitForTimeout(2000); // measures that nothing opens by itself
  expect([!!(await trio(page)), await sees(page, /^ПРИЗ ЖДЁТ$/)()]).toEqual([false, false]);
  expect([s.posts(3), s.w.count("/api/play/chest")]).toEqual([1, 1]);
  expect(s.errs).toEqual([]);
});

/** a video won, Back on its chests before the choice: they wait, over a fresh field */
async function leaveChests(page: Page): Promise<void> {
  await boot(page);
  await into(page, true);
  for (const i of [4, 5, 3]) await open(page, i);
  await tapText(page, OPEN_CHESTS, 40_000);
  await expect.poll(async () => !!(await trio(page)), LONG).toBe(true);
  await page.waitForTimeout(800); // Back is passed over until they stand
  await back(page);
  await expect.poll(async () => !!(await trio(page)), LONG).toBe(false);
  await fresh(page);
}

test("chests left undecided: the home does not drag him, a tap on the wheel leads into «Сапёр»", async ({ page }) => {
  test.slow();
  const s = await sapperServer(page, { sapper: ["video"] });
  await leaveChests(page);
  await leave(page);
  await page.waitForTimeout(2000); // measures that nothing opens by itself
  expect([!!(await sapper(page)), !!(await trio(page)), await depth(page)]).toEqual([false, false, 1]);
  expect([await sees(page, /^ПРИЗ ЖДЁТ$/)(), await sees(page, /^Открыть$/i)()]).toEqual([true, true]);
  await page.mouse.click(195, 376);
  await takeChest(page);
  expect(await sapper(page)).toBeTruthy();
  expect([s.posts(3), s.posts(1)]).toEqual([1, 0]);
  expect(s.errs).toEqual([]);
});

test("chests wait and /api/plays/last fails at a hat's tap: they open, no new game is paid", async ({ page }) => {
  test.slow();
  const s = await sapperServer(page, { sapper: ["video"] });
  await leaveChests(page);
  s.down = true;
  await tap(page, 4);
  await takeChest(page);
  expect(s.posts(3)).toBe(1);
  expect(s.errs).toEqual([]);
});

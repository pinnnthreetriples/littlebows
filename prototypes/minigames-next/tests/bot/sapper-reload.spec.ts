// The page is gone in the middle of a round or a spin: how it ended is told once, on the way back, while the server still
// holds it. And the failures around it: the last play not answering, the window's pictures not coming.
import { test, expect, type Page } from "@playwright/test";
import { backHome, home, openGame, spinOnce, tapText } from "./tg";
import { LONG, OPEN_CHESTS, back, boot, closeSale, depth, fresh, hats, into, open, ready, sale, sapper, sapperServer, sees, tap, takeChest, trio, winUp, type Server } from "./sapperServer";

const reload = async (page: Page) => {
  await page.reload();
  await page.waitForFunction(() => "__probe" in window, null, { timeout: 60_000 });
};
const stored = (page: Page) => page.evaluate(() => localStorage.getItem("lbUnseen"));
/** the page comes again, and nothing is told: no «Сапёр», no chests */
async function silent(page: Page): Promise<void> {
  await reload(page);
  await ready(page);
  await page.waitForTimeout(2500); // measures that nothing opens by itself
  expect([await depth(page), !!(await sapper(page)), !!(await trio(page)), !!(await sale(page))]).toEqual([1, false, false, false]);
}
/** one hat of a game, then the page is gone */
async function midRound(page: Page): Promise<void> {
  await boot(page);
  await into(page, true);
  await open(page, 4);
  await reload(page);
}

// (the video's page goes in a real round; the others start from what such a round leaves behind)
for (const prize of ["video", "tries", "sale"] as const)
  test(`the page gone in the middle of a round that wins ${prize}: «Сапёр» opens by itself with its window, once`, async ({ page }) => {
    test.slow();
    const real = prize === "video", s = await sapperServer(page, { sapper: real ? [prize] : [] });
    if (real) await midRound(page);
    else {
      await s.seed(prize);
      await openGame(page);
    }
    await winUp(page);
    expect((await hats(page)).every((h) => h === "closed"), "the field is new").toBe(true);
    if (prize === "tries") await tapText(page, /^Играть ещё$/i, 40_000);
    else {
      await tapText(page, OPEN_CHESTS, 40_000);
      if (prize === "video") await takeChest(page);
      else await closeSale(page);
    }
    await fresh(page);
    await silent(page);
    expect(await stored(page)).toBe("{}");
    expect(s.posts(3)).toBe(real ? 1 : 0);
    expect(s.errs).toEqual([]);
  });

test("the page gone in the middle of a bomb round: «Не повезло» at his own entry into «Сапёр», once", async ({ page }) => {
  test.slow();
  const s = await sapperServer(page);
  await s.seed("bomb");
  await boot(page);
  await page.waitForTimeout(2500); // measures that a bomb does not drag him
  expect([await depth(page), !!(await sapper(page))]).toEqual([1, false]);
  await into(page);
  await winUp(page);
  await expect.poll(sees(page, /^НЕ ПОВЕЗЛО$/), LONG).toBe(true);
  await tapText(page, /^Играть ещё$/i, 40_000);
  await fresh(page);
  await silent(page);
  expect(s.posts(3)).toBe(0);
  expect(s.errs).toEqual([]);
});

test("Back while the window's pictures are on their way: nothing is counted as shown, the window comes at the next entry", async ({ page }) => {
  test.slow();
  const s = await sapperServer(page);
  await s.seed("tries");
  let send!: () => void;
  const gate = new Promise<void>((r) => (send = r));
  await page.route("**/assets/win/**", async (r) => (await gate, r.fallback()));
  await openGame(page);
  await expect.poll(async () => (await sapper(page))?.quiet, LONG).toBe(true);
  await page.waitForTimeout(500); // the window is asked for once the field stands
  await back(page);
  send(); // they come while the scene is still going
  await expect.poll(async () => !(await sapper(page)) && (await depth(page)) === 1, LONG).toBe(true);
  expect([s.w.count("/api/play/shown"), await stored(page)]).toEqual([0, '{"3":41}']);
  await into(page);
  await winUp(page);
  await tapText(page, /^Играть ещё$/i, 40_000);
  await fresh(page);
  expect(await stored(page)).toBe("{}");
  expect(s.errs).toEqual([]);
});

test("a round the server no longer tells of: nothing is shown, its mark is gone", async ({ page }) => {
  test.slow();
  const s = await sapperServer(page, { sapper: ["video"] });
  await boot(page);
  await into(page, true);
  await open(page, 4);
  expect(await stored(page)).toBe('{"3":41}');
  s.forgot = true;
  await silent(page);
  expect(await stored(page)).toBe("{}");
  expect(s.posts(3)).toBe(1);
  expect(s.errs).toEqual([]);
});

test("the outcome learnt only in the scene (no answer at the start): it is shown before a new game", async ({ page }) => {
  test.slow();
  const s = await sapperServer(page);
  await s.seed("tries");
  s.down = true;
  await boot(page);
  await into(page, true);
  s.down = false;
  await page.waitForTimeout(3100); // a look is not repeated within 3 s of the last
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await winUp(page);
  await tapText(page, /^Играть ещё$/i, 40_000);
  await fresh(page);
  expect(s.posts(3)).toBe(0);
  expect(s.errs).toEqual([]);
});

test("the wheel's chests wait and /api/plays/last fails at the tap: they open, no new spin is paid", async ({ page }) => {
  test.slow();
  const s = await sapperServer(page, { wheel: ["video"] });
  await boot(page);
  await spinOnce(page, () => s.posts(1) > 0);
  await tapText(page, OPEN_CHESTS, 60_000);
  await expect.poll(async () => !!(await trio(page)), LONG).toBe(true);
  await page.waitForTimeout(800); // Back is passed over until they stand
  await back(page);
  await expect.poll(async () => !!(await trio(page)), LONG).toBe(false);
  await backHome(page);
  s.down = true;
  await page.mouse.click(195, 376);
  await takeChest(page, /^К колесу$/);
  expect(s.posts(1)).toBe(1);
  expect(s.errs).toEqual([]);
});

// (after a last hat they are in the memory already, «КАК ИГРАТЬ» needs them: only a round that is over waits for them)
test("the win window's pictures fail: the page starts over, and the round's window comes then", async ({ page }) => {
  test.slow();
  const s = await sapperServer(page);
  await s.seed("tries");
  let fail!: () => void, away = true;
  const gate = new Promise<void>((r) => (fail = r));
  await page.route("**/assets/win/**", async (r) => (away ? (await gate, r.abort("failed")) : r.fallback()));
  await openGame(page);
  await expect.poll(async () => !!(await sapper(page)), LONG).toBe(true);
  const again = page.waitForEvent("framenavigated", LONG);
  fail();
  await again;
  away = false;
  await winUp(page);
  await tapText(page, /^Играть ещё$/i, 40_000);
  await fresh(page);
  expect(s.posts(3)).toBe(0);
  // the failed loads themselves are logged
  expect(s.errs.filter((e) => !e.includes("assets/win/"))).toEqual([]);
});

/** a spin of the wheel, the page gone the moment its answer is in */
async function midSpin(page: Page, s: Server): Promise<void> {
  await openGame(page);
  await home(page); // spinOnce taps where the wheel stands
  const answered = page.waitForResponse((r) => r.url().endsWith("/api/play"), LONG);
  await spinOnce(page, () => s.posts(1) > 0);
  await answered;
  await page.waitForFunction(() => !!localStorage.getItem("lbUnseen")?.includes("41"));
  await reload(page);
}
for (const prize of ["sale", "tries"] as const)
  test(`the page gone in the middle of a spin that wins ${prize}: the window on the wheel after the start, once`, async ({ page }) => {
    test.slow();
    const s = await sapperServer(page, { wheel: [prize] });
    await midSpin(page, s);
    if (prize === "sale") {
      await tapText(page, OPEN_CHESTS, 60_000);
      await closeSale(page);
    } else {
      await expect.poll(sees(page, /^Крутить ещё$/), LONG).toBe(true);
      await page.waitForTimeout(800); // the window stands
      await back(page);
      await expect.poll(sees(page, /^Крутить ещё$/), LONG).toBe(false);
    }
    await backHome(page);
    await silent(page);
    expect(s.posts(1)).toBe(1);
    expect(s.errs).toEqual([]);
  });

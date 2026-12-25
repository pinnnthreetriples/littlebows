// Back around the chests of a won prize: two quick ones on the win window, one before the chests stand on a slow network,
// one after the choice. The chests stay standing or wait undecided, a discount's are never given up unseen, and a choice
// already made never comes back as «not made».
import { test, expect, type Page } from "@playwright/test";
import { errors, home, backHome, installTelegram, json, mockServer, openGame, playBody, spinOnce, stateBody, tapText, texts, watch } from "./tg";

type Probe = { __probe: { depth(): number; busy(): boolean; back(): void; hook(n: string): unknown } };
const LONG = { timeout: 60_000 };
/** one video, held for the choice on its card */
// The sector that shows this very prize: a play on any other tells the game that its wheel was edited, and the page starts over at the
// home's next look at the server (45 s: only a slow run got there; 2026-12-25).
const ONE = { videos: 1, product_name: "1 видео", prize_id: 1, sector: 0, params: { segment: 0 } };
const VIDEO = playBody({ ...ONE, cards: [{ id: 1, name: "Видео №1", peek: null }] });
const CHESTS = playBody({ ...ONE, cards: undefined, chests: { count: 3, price: 6, left: 840 } });
const SALE = { percent: 20, price: 3, unit: 2, state: "held", chest: null, bought: 0, taken: [], count: 3, peeks: ["", "", ""] };

/** the game, with its probe up: the chests of a held play then open by themselves */
const start = async (page: Page) => {
  await openGame(page);
  await page.waitForFunction(() => "__probe" in window);
};
const sees = (page: Page, re: RegExp) => async () => (await texts(page)).some((t) => !t.off && re.test(t.text.replace(/\s+/g, " ")));
const depth = (page: Page) => page.evaluate(() => (window as unknown as Probe).__probe.depth());
const back = (page: Page) => page.evaluate(() => (window as unknown as Probe).__probe.back());
const trio = (page: Page) => page.evaluate(() => (window as unknown as Probe).__probe.hook("trio") as { chests: { x: number; y: number }[]; outcome: string | null } | undefined);

/** The server: a play is the last one from its answer until its choice. */
async function server(page: Page, play = VIDEO, state = stateBody({ tries: 1 })) {
  const w = watch(page), at = { played: false, chosen: false };
  await installTelegram(page);
  await mockServer(page, state);
  await page.route("**/api/plays/last", (r) => json(r, at.played ? { ...play, held: !at.chosen } : null));
  await page.route("**/api/play", (r) => ((at.played = true), json(r, play)));
  await page.route("**/api/play/choose", (r) => ((at.chosen = true), json(r, { keys: 2 })));
  await page.route("**/api/play/chest", (r) => ((at.chosen = true), json(r, { outcome: "one", chest: 1, keys: 1, tries: 3, rest: "gone" })));
  return { w, at };
}

/** The chest's pictures do not come until `open` is called: a slow network. */
async function slowChest(page: Page, bundle: "chest" | "sale" = "chest"): Promise<() => void> {
  let open!: () => void;
  const gate = new Promise<void>((r) => (open = r));
  await page.route(`**/assets/${bundle}/**`, async (r) => (await gate, r.fallback()));
  return open;
}
/** Runs in the page: Telegram's Back is pressed the moment the chests' screen is in the history, once. The game shows the button again at each
 *  change of the history: first for the wheel's game under the chests, then for them. Looked for frame by frame, the screen was found
 *  over a second late on a slow machine, and by then a Back is no second tap of a double one (design/parts/chest.ts `backWait`; CI
 *  2026-12-25). Not by __probe: at the start the chests can stand before it is there. */
function backAtOnce(): void {
  const w = window as unknown as { Telegram: { WebApp: { BackButton: { show(): void; onClick(fn: () => void): void } } }; __backed?: boolean };
  const button = w.Telegram.WebApp.BackButton, { show, onClick } = button;
  let press: () => void, shown = 0;
  button.onClick = (fn) => (onClick(fn), void (press = fn));
  button.show = () => {
    show();
    if (++shown !== 2) return;
    queueMicrotask(() => {
      press();
      w.__backed = true;
    });
  };
}
const backed = (page: Page) => page.waitForFunction(() => (window as unknown as { __backed?: boolean }).__backed, undefined, LONG);

for (const gap of [60, 250])
  test(`two Backs ${gap} ms apart on a video's win window: its chest stands or waits, and the home works`, async ({ page }) => {
    test.slow();
    const { w } = await server(page), errs = errors(page);
    await openGame(page);
    await home(page);
    await spinOnce(page, () => w.count("/api/play") > 0);
    await expect.poll(sees(page, /^Открыть( сундук)?$/i), LONG).toBe(true);
    await page.waitForTimeout(800);
    await page.evaluate((ms) => new Promise<void>((done) => {
      const p = (window as unknown as Probe).__probe;
      p.back();
      setTimeout(() => (p.back(), done()), ms);
    }), gap);
    // measures that nothing goes on leaving: a fixed wait on purpose
    await page.waitForTimeout(3000);
    if (!(await sees(page, /^Продать$/i)())) {
      await backHome(page);
      await home(page);
      await page.mouse.click(195, 376);
    }
    await tapText(page, /^Продать$/i, 40_000);
    await tapText(page, /^К колесу$/i, 40_000);
    await backHome(page);
    await home(page);
    // the tiles come back after the wheel has gone small: `home` sees texts that stand still before that
    await expect.poll(sees(page, /^Сапёр$/), LONG).toBe(true);
    expect(w.count("/api/play")).toBe(1);
    expect(errs).toEqual([]);
  });

/** Back until the chest's scene is left: its wait for a quick second tap is the game's time, longer on a slow machine */
const leave = (page: Page) => expect.poll(async () => {
  if ((await depth(page)) === 3) await back(page);
  return depth(page);
}, { timeout: 20_000, intervals: [700] }).toBe(2);

test("the chest's pictures are slow: a quick Back is passed over, a later one leaves the video waiting", async ({ page }) => {
  test.slow();
  const { w, at } = await server(page), errs = errors(page);
  at.played = true;
  const arrive = await slowChest(page);
  await page.addInitScript(backAtOnce);
  await start(page);
  await backed(page);
  expect(await depth(page), "the second tap of a double one").toBe(3);
  await page.waitForTimeout(1500);
  await leave(page);
  arrive();
  await home(page).catch(() => undefined);
  await backHome(page);
  await home(page);
  await expect.poll(sees(page, /^ПРИЗ ЖДЁТ$/), { ...LONG, message: "the home says the prize waits" }).toBe(true);
  await page.mouse.click(195, 376);
  await expect.poll(sees(page, /^Продать$/i), LONG).toBe(true);
  expect(w.count("/api/play")).toBe(0);
  expect(errs).toEqual([]);
});

test("a discount's chests left before they came are not given up", async ({ page }) => {
  test.slow();
  const state = structuredClone(stateBody({ tries: 1 }));
  for (const list of [state.games[0].tiers[0].sectors, state.games[0].tiers[0].prizes]) Object.assign(list[2], { videos: 0, discount: 20, name: "Скидка 20%" });
  const { w } = await server(page, playBody({ videos: 0, discount: 20, coupon: false, cards: undefined, product_name: "", sale: SALE }), state);
  const errs = errors(page);
  await openGame(page);
  await home(page);
  const arrive = await slowChest(page, "sale");
  await spinOnce(page, () => w.count("/api/play") > 0);
  await expect.poll(sees(page, /^Открыть сундуки$/), LONG).toBe(true);
  await page.evaluate(backAtOnce);
  await tapText(page, /^Открыть сундуки$/, 60_000);
  await backed(page);
  await page.waitForTimeout(1500);
  await leave(page);
  arrive();
  await page.waitForTimeout(2000);
  expect(w.count("/api/play/sale"), "no «skip» for chests nobody saw").toBe(0);
  expect(await page.evaluate(() => !!(window as unknown as Probe).__probe.hook("sale"))).toBe(false);
  await backHome(page);
  expect(errs).toEqual([]);
});

test("Back after a chest was chosen: the home does not bring the chests again", async ({ page }) => {
  test.slow();
  const { w, at } = await server(page, CHESTS), errs = errors(page);
  at.played = true;
  await start(page);
  await expect.poll(async () => !!(await trio(page)), LONG).toBe(true);
  await page.waitForTimeout(2000);
  const chest = (await trio(page))!.chests[1];
  await page.mouse.click(chest.x, chest.y);
  await expect.poll(async () => (await trio(page))?.outcome, LONG).toBe("one");
  await back(page);
  await expect.poll(() => depth(page)).toBe(2);
  await backHome(page);
  await home(page);
  // measures that nothing opens by itself: a fixed wait on purpose
  await page.waitForTimeout(3000);
  expect(await trio(page)).toBeUndefined();
  expect(await sees(page, /^ПРИЗ ЖДЁТ$/)()).toBe(false);
  expect(w.count("/api/play/chest")).toBe(1);
  expect(errs).toEqual([]);
});

test("Back on the deck's summary after the choice was taken: nothing waits on the home", async ({ page }) => {
  test.slow();
  const { w, at } = await server(page), errs = errors(page);
  at.played = true;
  await start(page);
  await tapText(page, /^Продать$/i, 60_000);
  await expect.poll(sees(page, /^К колесу$/i), LONG).toBe(true);
  await back(page);
  await expect.poll(() => depth(page)).toBe(2);
  await backHome(page);
  await home(page);
  await page.waitForTimeout(3000);
  expect(await sees(page, /^ПРИЗ ЖДЁТ$/)()).toBe(false);
  expect(await sees(page, /^Продать$/i)()).toBe(false);
  expect(w.count("/api/play/choose")).toBe(1);
  expect(errs).toEqual([]);
});

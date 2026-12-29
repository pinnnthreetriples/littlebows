// The windows of the wallet under quick fingers, on a slow network, and when the numbers change under them (docs/CODE-RULES.md, rule 7): the shop,
// the withdrawal, and the two pages of the shop's panel, «ОПЛАТА» and «СО СЧЁТА».
import { test, expect } from "@playwright/test";
import { errors, homeAtRest, home, installTelegram, json, mockServer, openGame, settle, stateBody, tapLabel, tapText, texts, tgBack, withdrawBody } from "./tg";
import { back, beside, BUY, comes, count, goes, HUNDRED, LEFT, OWN, PRICE, returned, seen, shop, sold, STARS, SURE, TEN, toSure } from "./shop";

for (const [name, step] of [["Telegram's Back", "back"], ["the cross in Telegram 6.0", "sheetClose"]] as const)
  test(`${name} goes one page back: from the question to the ways to pay, to the shop, out of it; nothing is bought`, async ({ page }) => {
    const errs = errors(page), { w } = await shop(page, { play: 0, out: 600 }, step === "back" ? {} : { version: "6.0" });
    const once = () => (step === "back" ? tgBack(page) : tapLabel(page, step));
    await toSure(page);
    await once();
    await goes(page, LEFT);
    expect(await seen(page, STARS), "the ways to pay").toBe(true);
    expect(await seen(page, HUNDRED), "the shop is under them").toBe(false);
    await settle(page);
    await once();
    await goes(page, STARS);
    expect(await seen(page, HUNDRED), "the shop").toBe(true);
    await settle(page);
    await once();
    await expect.poll(() => count(page, "sheet"), { timeout: 10_000 }).toBe(0);
    expect(w.count(BUY)).toBe(0);
    expect(errs).toEqual([]);
  });

test("quick double taps: on the row they do not press the button that comes under them, on the button they buy once", async ({ page }) => {
  const { w, state } = await shop(page, { play: 0, out: 600 });
  await page.route(`**${BUY}`, async (r) => {
    await new Promise((done) => setTimeout(done, 700));
    sold(state, 10, PRICE);
    return json(r, { url: "", method: "wallet" });
  });
  await tapText(page, TEN);
  await comes(page, OWN);
  await settle(page);
  // the button «КУПИТЬ» will stand here: the row is tapped where they meet as nearly as they do, then the button's own place at once
  await tapText(page, OWN);
  await comes(page, LEFT);
  await settle(page);
  const b = (await texts(page)).find((t) => !t.off && SURE.test(t.text))!;
  await back(page);
  await goes(page, LEFT);
  await settle(page);
  const row = (await texts(page)).find((t) => !t.off && OWN.test(t.text.replace(/\s+/g, " ")))!;
  await page.mouse.click(row.x + row.w / 2, row.y + row.h / 2);
  await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
  await comes(page, LEFT);
  await page.waitForTimeout(600);
  expect(w.count(BUY), "the second tap of a double one bought nothing").toBe(0);
  await settle(page);
  await page.mouse.dblclick(b.x + b.w / 2, b.y + b.h / 2);
  await goes(page, HUNDRED);
  await comes(page, /^12$/);
  expect(w.count(BUY)).toBe(1);
  expect(state.stars).toBe(380);
});

test("the stars change while he is asked: the sum that is left follows, and with too few he is back at the ways to pay", async ({ page }) => {
  const { w, state } = await shop(page, { play: 0, out: 600 });
  await toSure(page);
  Object.assign(state, { stars: 650, wallet: { play: 0, out: 650 } });
  await returned(page);
  await expect.poll(() => beside(page, LEFT), { timeout: 10_000 }).toEqual(["430 ★"]);
  Object.assign(state, { stars: 100, wallet: { play: 0, out: 100 } }); // taken out on another phone
  await returned(page);
  await goes(page, LEFT);
  await comes(page, /^не хватает 120 ★$/);
  expect(w.count(BUY)).toBe(0);
});

test("the price changes while he is asked: he is back at the ways to pay with the new one", async ({ page }) => {
  const { state } = await shop(page, { play: 0, out: 600 });
  await toSure(page);
  state.tries.packs = state.tries.packs.map((p) => (p.count === 10 ? { ...p, stars: 300, wallet_stars: 300 } : p));
  await returned(page);
  await goes(page, LEFT);
  await expect.poll(() => beside(page, OWN), { timeout: 10_000 }).toEqual(["300"]);
  expect(await beside(page, STARS)).toEqual(["300"]);
});

test("the pages opened again right after they were left stand whole", async ({ page }) => {
  const errs = errors(page);
  await shop(page, { play: 0, out: 600 });
  await toSure(page);
  const whole = (await texts(page)).filter((t) => !t.off).length;
  for (const ms of [0, 50, 150, 300]) {
    await back(page);
    await back(page);
    if (ms) await page.waitForTimeout(ms);
    await toSure(page);
    expect(await count(page, "paySure"), `one page, ${ms} ms after`).toBe(1);
    expect((await texts(page)).filter((t) => !t.off).length, `all its lines, ${ms} ms after`).toBe(whole);
  }
  expect(errs).toEqual([]);
});

test("several taps while the shop's pictures are on their way open one shop", async ({ page }) => {
  const errs = errors(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ tries: 2, free: false }));
  let free!: () => void;
  const held = new Promise<void>((r) => (free = r));
  await page.route(/\/assets\/shop\/|\/assets\/shop-[^/]*\.(webp|png|avif|json)/, async (r) => {
    await held;
    await r.continue();
  });
  await openGame(page);
  await home(page);
  for (let i = 0; i < 4; i++) {
    await page.mouse.click(367, 37);
    await page.waitForTimeout(250);
  }
  expect(await count(page, "sheet"), "its pictures are not here yet").toBe(0);
  free();
  await comes(page, HUNDRED);
  await settle(page);
  expect(await count(page, "sheet")).toBe(1);
  await back(page);
  await expect.poll(() => count(page, "sheet"), { timeout: 10_000 }).toBe(0);
  await page.waitForTimeout(500);
  expect(await seen(page, HUNDRED), "no other shop stood under it").toBe(false);
  expect(errs).toEqual([]);
});

/** both windows of the wallet: the chip that opens it, and a line only it has */
const WINDOWS = [["the shop", 367, HUNDRED], ["the withdrawal", 195, /^НАКОПЛЕНО$/]] as const;
for (const [name, x, line] of WINDOWS)
  test(`${name} opened again 0, 50, 150 and 300 ms after it began to close stands whole each time`, async ({ page }) => {
    const errs = errors(page);
    await installTelegram(page);
    await mockServer(page, stateBody({ tries: 2, free: false, wallet: { play: 0, out: 600 }, withdraw: withdrawBody({ state: "run", left: 12 * 86400, min: 500 }) }));
    await openGame(page);
    await homeAtRest(page);
    await page.mouse.click(x, 37);
    await comes(page, line);
    await settle(page);
    const whole = (await texts(page)).filter((t) => !t.off).length;
    for (const ms of [0, 50, 150, 300]) {
      await back(page);
      if (ms) await page.waitForTimeout(ms);
      await page.mouse.click(x, 37);
      await page.waitForTimeout(900);
      await comes(page, line);
      await settle(page);
      expect(await count(page, "sheet"), `one window, ${ms} ms after`).toBe(1);
      expect((await texts(page)).filter((t) => !t.off).length, `all its lines, ${ms} ms after`).toBe(whole);
    }
    expect(errs).toEqual([]);
  });

test("the shop opened again while it closes stands whole, and sells", async ({ page }) => {
  const errs = errors(page), { w } = await shop(page, { play: 0, out: 0 }, { account: false, methods: ["stars"] });
  await page.route(`**${BUY}`, (r) => json(r, { url: "https://t.me/$own", id: 1, method: "stars" }));
  await back(page);
  await page.waitForTimeout(60);
  await page.mouse.click(367, 37);
  await page.waitForTimeout(1500);
  await settle(page);
  for (const n of [1, 5, 10, 25, 50, 100]) expect(await seen(page, new RegExp(`^×\\s?${n}$`)), `the pack of ${n}`).toBe(true);
  await tapText(page, TEN);
  await expect.poll(() => w.count(BUY)).toBe(1);
  expect(errs).toEqual([]);
});

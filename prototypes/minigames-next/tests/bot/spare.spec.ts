// The wallet's two windows are kept ready (src/screens/sheets/spare.ts): made whole while the home rests, given to the tap, and the next one
// made after it closes or when what it says has changed. Here: the one made ahead works as one built at the tap, each time it is opened,
// and never shows the numbers it was made with once they are old.
import { test, expect, type Page } from "@playwright/test";
import { errors, homeAtRest, installTelegram, json, mockServer, openGame, settle, stateBody, tapText, texts, watch, withdrawBody } from "./tg";

const SHOP = 367, STARS = 195, TOP = 37;
const seen = async (page: Page, re: RegExp) => (await texts(page)).some((t) => !t.off && re.test(t.text.replace(/\s+/g, " ").trim()));
const comes = (page: Page, re: RegExp, is = true) => expect.poll(() => seen(page, re), { timeout: 20_000, message: `${re} on the screen: ${is}` }).toBe(is);
const made = (page: Page, name: "shop" | "withdraw") => page.evaluate((n) => (window as unknown as { __probe: { hook(n: string): { made: boolean } | undefined } }).__probe.hook(n)?.made === true, name);
const ready = (page: Page, name: "shop" | "withdraw") => expect.poll(() => made(page, name), { timeout: 60_000, message: `${name} is made ahead` }).toBe(true);
const back = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
interface Node { label?: string; children?: Node[]; getBounds(): { width: number } }
/** how full the first bar of the window is, 0..1 (sheets/parts.ts `Bar`: its frame, then what fills it) */
const filled = (page: Page) => page.evaluate(() => {
  const find = (label: string) => (n?: Node): Node | undefined => (n?.label === label ? n : (n?.children ?? []).map(find(label)).find(Boolean));
  const bar = find("bar")(find("sheet")((window as unknown as { __probe: { stage(): Node } }).__probe.stage()));
  return bar ? bar.children![1].getBounds().width / bar.children![0].getBounds().width : 0;
});
/** the player is back on the page: it reads the wallet (not twice within 3 s, services/game/sync.ts `onReturn`) */
async function returns(page: Page): Promise<void> {
  await page.waitForTimeout(3100);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
}

test("the shop made ahead sells, and so does the next one", async ({ page }) => {
  const errs = errors(page), w = watch(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ tries: 2, free: false }));
  await page.route("**/api/tries/buy", (r) => json(r, { url: "https://t.me/$own", id: 1, method: "stars" }));
  await openGame(page);
  await homeAtRest(page);
  for (const [i, count] of [10, 50].entries()) {
    await ready(page, "shop");
    await page.mouse.click(SHOP, TOP);
    await comes(page, /^×\s?100$/);
    expect(await made(page, "shop"), "the one made ahead is on the screen").toBe(false);
    await settle(page);
    await tapText(page, new RegExp(`^×\\s?${count}$`));
    await expect.poll(() => w.count("/api/tries/buy")).toBe(i + 1);
    expect(w.of("/api/tries/buy")[i].body).toMatchObject({ count });
    if (await seen(page, /^×\s?100$/)) await back(page);
    await comes(page, /^×\s?100$/, false);
  }
  expect(errs).toEqual([]);
});

test("the prices changed after the shop was made: it opens with the ones of now", async ({ page }) => {
  await installTelegram(page);
  const state = stateBody({ tries: 2, free: false });
  await mockServer(page, state);
  await openGame(page);
  await homeAtRest(page);
  await ready(page, "shop");
  const big = state.tries.packs.reduce((a, p) => (p.count > a.count ? p : a));
  big.stars = 1777;
  await returns(page);
  await expect.poll(() => made(page, "shop"), { intervals: [30], message: "the old one is not kept" }).toBe(false);
  // at once, before the next one is made: the tap builds it
  await page.mouse.click(SHOP, TOP);
  await comes(page, /^1\s?777$/);
  await settle(page);
  await back(page);
  await comes(page, /^1\s?777$/, false);
  await ready(page, "shop");
  await page.mouse.click(SHOP, TOP);
  await comes(page, /^1\s?777$/);
});

/** Watches how solid each pack is drawn from now on: `groupAlpha` is what the last frame was drawn with. */
const watchPacks = (page: Page) => page.evaluate(() => {
  type Drawn = { label?: string; groupAlpha: number; children?: Drawn[] };
  const w = window as unknown as { __probe: { stage(): Drawn }; __packs: number[][] };
  const find = (n: Drawn): Drawn[] => (n.label === "pack" ? [n] : (n.children ?? []).flatMap(find));
  let packs: Drawn[] = [];
  w.__packs = [];
  const look = () => {
    if (!packs.length) packs = find(w.__probe.stage());
    if (packs.length) w.__packs.push(packs.map((p) => p.groupAlpha));
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});

// The shop asks for the prices of now as it opens. A quick answer (Telegram Desktop) came while the last row was still fading in, and
// made each pack whole for a frame: the row blinked (owner 2026-12-26).
for (const wait of [350, 500, 650])
  test(`the prices come ${wait} ms after the shop opens: no pack blinks`, async ({ page }) => {
    await installTelegram(page);
    const state = stateBody({ tries: 2, free: false });
    await mockServer(page, state);
    await openGame(page);
    await homeAtRest(page);
    await ready(page, "shop");
    let answered = 0;
    await page.route("**/api/state", async (r) => {
      await new Promise((go) => setTimeout(go, wait));
      await json(r, state);
      answered++;
    });
    await watchPacks(page);
    await page.mouse.click(SHOP, TOP);
    await comes(page, /^×\s?100$/);
    await expect.poll(() => answered, { message: "the shop asked for the prices" }).toBeGreaterThan(0);
    await settle(page);
    const all = await page.evaluate(() => (window as unknown as { __packs: number[][] }).__packs);
    // until the first frame that draws them the packs say 1, as any part never drawn does
    const frames = all.slice(all.findIndex((f) => f.some((a) => a < 1)));
    expect(frames.at(-1), "every pack stands whole").toEqual(Array(6).fill(1));
    const blinks = frames.flatMap((f, i) => f.flatMap((a, k) => (i && a < frames[i - 1][k] - 0.01 ? [`pack ${k + 1}: ${frames[i - 1][k].toFixed(2)} → ${a.toFixed(2)}`] : [])));
    expect(blinks, "a pack coming in never fades back").toEqual([]);
  });

test("the withdrawal made ahead: the bar fills up on the screen, the button takes the stars out", async ({ page }) => {
  const errs = errors(page), w = watch(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ wallet: { play: 0, out: 600 }, withdraw: withdrawBody({ state: "run", left: 12 * 86400, min: 1200 }) }));
  await openGame(page);
  await homeAtRest(page);
  await ready(page, "withdraw");
  await page.mouse.click(STARS, TOP);
  await comes(page, /^НАКОПЛЕНО$/);
  await expect.poll(() => filled(page), { timeout: 20_000, message: "600 of 1200: half of the bar" }).toBeGreaterThan(0.45);
  await settle(page);
  await back(page);
  await comes(page, /^НАКОПЛЕНО$/, false);
  // the days are over: another sheet
  await page.route("**/api/state", (r) => json(r, stateBody({ wallet: { play: 0, out: 600 }, withdraw: withdrawBody({ state: "ready", available: 600, min: 500 }) })));
  await page.route("**/api/withdraw", (r) => json(r, { amount: 600, stars_balance: 0, withdraw: withdrawBody() }));
  await returns(page);
  await ready(page, "withdraw");
  await page.mouse.click(STARS, TOP);
  await comes(page, /^Вывести 600/);
  await settle(page);
  await tapText(page, /^Вывести 600/);
  await comes(page, /^ЗАЯВКА ПРИНЯТА$/);
  expect(w.count("/api/withdraw")).toBe(1);
  expect(errs).toEqual([]);
});

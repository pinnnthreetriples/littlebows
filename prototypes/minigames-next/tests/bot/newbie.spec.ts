// What four newbies tripped over on their first visit (owner 2026-12-15), in the bot build against the mocked server:
// the room's spin (now the sapphire and a swipe, no «КРУТИТЬ»), the newbie's locked door, an honest «not enough» sheet, the tries after a win, the video's price
// in stars, the profile (name, history of the wheel's wins, what «выиграно» counts), the top counters, the «СКОРО»
// tiles and their short toast, the ticker's soft ends. NEWBIE_SHOTS=<folder> also saves the screens for the report.
import { test, expect, type Page } from "@playwright/test";
import { go, home, homeAtRest, installTelegram, json, mockServer, openGame, playBody, settle, spinOnce, stateBody, tapText, texts, noticeBox, toasts, watch } from "./tg";
import type { TextReport } from "../e2e/helpers";

const SHOTS = process.env.NEWBIE_SHOTS;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
const words = async (page: Page) => (await texts(page)).filter((t) => !t.off).map((t) => t.text.replace(/\s+/g, " "));
const find = async (page: Page, re: RegExp): Promise<TextReport | undefined> => (await texts(page)).find((t) => re.test(t.text.replace(/\s+/g, " ")) && !t.off);
const seen = (page: Page, re: RegExp, timeout = 20_000) =>
  expect.poll(async () => (await words(page)).some((t) => re.test(t)), { timeout, message: `a text ${re} on the stage` }).toBe(true);
const depth = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { depth(): number } }).__probe.depth());
interface Box { x: number; y: number; w: number; h: number }
const rects = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook("homeRects")) as Promise<{ keyTag: Box | null; wheel: Box; cards: Box }>;
const tap = (page: Page, b: Box) => page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);

const roomHub = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook("roomHub")) as Promise<{ x: number; y: number; r: number } | undefined>;
async function toRoom(page: Page, keys: number) {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ keys }));
  await openGame(page);
  await home(page);
  await go(page, "room");
  await expect.poll(async () => !!(await roomHub(page)), { timeout: 20_000 }).toBe(true);
  await settle(page);
  return w;
}

test("room: the sapphire stays in the wheel's centre, and a tap on it spins with a key and spends it", async ({ page }) => {
  const w = await toRoom(page, 1);
  await shot(page, "room");
  const hub = (await roomHub(page))!;
  // the centre is the stone, an 88 px target; no «КРУТИТЬ» anywhere in the room (owner 2026-12-16: the button is gone)
  expect((await texts(page)).filter((t) => t.text === "КРУТИТЬ" && !t.off), "no «КРУТИТЬ»").toEqual([]);
  expect(hub.r * 2, "the stone's target").toBeGreaterThanOrEqual(88);
  // a tap off the middle of the stone, still on it
  await page.mouse.click(hub.x + hub.r * 0.6, hub.y - hub.r * 0.4);
  await expect.poll(() => w.count("/api/room/spin"), { timeout: 10_000 }).toBe(1);
  // the key is spent: the window of the stars won says what is left (the server's keys: 0)
  await seen(page, /ЗВЁЗД|ЗВЕЗДЫ|ЗВЕЗДА/i, 60_000);
  expect(w.count("/api/room/spin"), "one tap, one spin").toBe(1);
});

test("room: without a key the stone opens «НУЖЕН КЛЮЧ», nothing is asked of the server", async ({ page }) => {
  const w = await toRoom(page, 0);
  const hub = (await roomHub(page))!;
  await page.mouse.click(hub.x, hub.y);
  await seen(page, /^НУЖЕН КЛЮЧ$/);
  expect(w.count("/api/room/spin")).toBe(0);
});

test("door: a newbie's door stands locked; a tap says how to get a key; the found mark waits for one", async ({ page }) => {
  await installTelegram(page);
  // with a discount on its plate: «НА ОДНУ ПОКУПКУ ОБЫЧНЫХ ВИДЕО» in the report's picture of the home
  await mockServer(page, stateBody({ keys: 0, offer: { percent: 25, left: 3600, scope: "video" } }));
  await openGame(page);
  await home(page);
  await expect.poll(async () => !!(await rects(page)).keyTag, { timeout: 15_000, message: "the night slide on a newbie's home" }).toBe(true);
  await settle(page);
  await shot(page, "home");
  expect(await page.evaluate(() => localStorage.getItem("lbRoom.found")), "no mark without a key").toBeNull();
  await page.evaluate(() => (window as unknown as { __probe: { hook(n: string, a: number): void } }).__probe.hook("homeSlideTo", 1));
  // the tap goes once the slide has come all the way to the night (a slow machine is still sliding after a fixed wait)
  await expect.poll(() => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): { p: number } } }).__probe.hook("homeSlide").p), { timeout: 15_000, message: "the home slid to the night" }).toBe(1);
  await settle(page);
  const wheel = (await rects(page)).wheel;
  // a double tap: the door knocks twice, the sheet comes once
  await page.evaluate(() => {
    type N = { label?: string; on(e: string, f: (c: N) => void): void; children: N[] };
    const g = window as unknown as { __probe: { stage(): N }; __sheets: number };
    g.__sheets = 0;
    const watchIn = (c: N): void => {
      c.on("childAdded", (k) => {
        if (k.label === "sheet") g.__sheets++;
        if (k.label === "sheets") watchIn(k);
      });
    };
    const stage = g.__probe.stage();
    watchIn(stage);
    stage.children.forEach(watchIn);
  });
  for (let i = 0; i < 2; i++) await page.mouse.click((page.viewportSize()?.width ?? 0) / 2, wheel.y + wheel.h / 2);
  await seen(page, /^НУЖЕН КЛЮЧ$/);
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => (window as unknown as { __sheets: number }).__sheets), "one sheet for a double tap").toBe(1);
  // the first key writes the mark, as before
  await page.route("**/api/state", (r) => json(r, stateBody({ keys: 1 })));
  await page.reload();
  await home(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lbRoom.found")), { timeout: 15_000 }).toBe("1");
});

// «almost» only when the stars cover 80 % of the cheapest offer (design/parts/sheets.ts `near`): 15 of 25 is still «not enough»
// the stars are on the top bar, not on the sheet (owner 2026-12-18: no «У тебя», no «Нужно», no «выгодно», no video)
for (const [name, stars, title, far] of [
  ["0 stars", 0, /^НЕТ ПОПЫТОК$/, true],
  ["15 of 25 stars", 15, /^НЕТ ПОПЫТОК$/, true],
  ["22 of 25 stars", 22, /^ПОЧТИ ХВАТАЕТ$/, false],
] as const)
  test(`«not enough» with ${name}: an honest title, a struck price only for a cheaper pack`, async ({ page }) => {
    await installTelegram(page);
    await mockServer(page, stateBody({ tries: 0, wallet: { play: stars, out: 0 }, free: false, packs: [{ count: 1, cents: 50, stars: 25 }, { count: 5, cents: 250, stars: 125 }] }));
    const w = watch(page);
    await openGame(page);
    await home(page);
    // nothing to spin with: the home's wheel («КУПИТЬ») opens the window over the game, no play is asked
    await page.mouse.click(195, 376);
    await seen(page, title);
    expect(w.count("/api/play"), "no play is asked").toBe(0);
    // the last line of the far one: the home, still leaving, says «НЕТ ПОПЫТОК» too
    if (far) await seen(page, /^Бесплатная попытка через$/);
    await settle(page);
    await shot(page, far ? `almost-far-${stars}` : "almost-near");
    const all = await words(page);
    expect(all.filter((t) => /^у\sтебя$/i.test(t)), "no «У тебя»").toEqual([]);
    expect(all.filter((t) => /нужно/i.test(t)), "no «Нужно»").toEqual([]);
    // 5 tries for 125 ★ at 25 ★ a try: nothing cheaper, nothing struck out; «выгодно» is gone for good
    expect(all.filter((t) => /выгодно/i.test(t))).toEqual([]);
    expect(await struck(page)).toBe(false);
    // far from enough: the free try's caption and clock, its time from the state (39954 s: 11:05:54, less the time since),
    // its digits in cells; almost: neither
    expect(all.some((t) => /^Бесплатная\sпопытка\sчерез$/.test(t)), "the free try's caption").toBe(far);
    const digits = (await texts(page)).filter((t) => !t.off && /^[\d:]$/.test(t.text));
    const colon = digits.find((t) => t.text === ":");
    const time = colon ? digits.filter((t) => Math.abs(t.y - colon.y) < 6).sort((a, b) => a.x - b.x).map((t) => t.text).join("") : "";
    expect(/^11:0\d:\d\d$/.test(time), `the free try's time: ${time}`).toBe(far);
  });

/** whether the screen shows a price struck out: a visible strike bar (ui/pixi/strike.ts labels it «strike») on the stage */
async function struck(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    type Node = { label?: string; visible: boolean; children?: Node[] };
    const seek = (n: Node): boolean => n.visible && (n.label === "strike" || (n.children ?? []).some(seek));
    return seek((window as unknown as { __probe: { stage(): Node } }).__probe.stage());
  });
}

test("the pack of five's price comes with five single tries' price struck out when a try in it costs less", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page, stateBody({ tries: 0, stars: 0, free: false, packs: [{ count: 1, cents: 50, stars: 25 }, { count: 5, cents: 200, stars: 100 }] }));
  await openGame(page);
  await home(page);
  await page.mouse.click(195, 376);
  // five tries alone: 125 ★, struck out; the pack: 100 ★. The window's last line, not its title: the home says «НЕТ ПОПЫТОК» too
  await seen(page, /^Бесплатная попытка через$/);
  await settle(page);
  const all = await words(page);
  expect(all, all.join(" | ")).toContain("125");
  expect(all, all.join(" | ")).toContain("100");
  expect(await struck(page)).toBe(true);
});

test("tries won: «+3 ПОПЫТКИ» over the balance after the credit", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page, stateBody({ tries: 0, free: true }));
  // the free try paid for the spin; the server counts the 3 won: 3 tries after the play
  await page.route("**/api/play", (r) => json(r, playBody({ videos: 0, won_tries: 3, tries: 3, order_id: null, held: false, cards: [], product_name: "3 попытки", price_cents: 0 })));
  const w = watch(page);
  await openGame(page);
  await home(page);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await seen(page, /^\+3 попытки$/i, 60_000);
  // the balance comes in after the prize: on a slow machine everything held still for a moment between the two
  await seen(page, /^Теперь\sпопыток:?$/);
  await settle(page);
  await shot(page, "win-tries");
  const all = await texts(page);
  const label = all.find((t) => /^Теперь\sпопыток:?$/.test(t.text) && !t.off);
  expect(label, "«Теперь попыток:»").toBeTruthy();
  const n = all.filter((t) => /^\d+$/.test(t.text) && !t.off && Math.abs(t.y + t.h / 2 - (label!.y + label!.h / 2)) < 16);
  expect(n.map((t) => t.text), "the number on the «Теперь попыток» row").toEqual(["3"]);
});

for (const [stars, want] of [[120, /^В\sмагазине\s—\s120\s★$/], [0, null]] as const)
  test(`video won: the shop's price ${stars ? "in stars" : "is not shown without a star price (no dollars)"}`, async ({ page }) => {
    await installTelegram(page);
    await mockServer(page);
    await page.route("**/api/play", (r) => json(r, playBody({ price_stars: stars })));
    const w = watch(page);
    await openGame(page);
    await home(page);
    await spinOnce(page, () => w.count("/api/play") > 0);
    await seen(page, /^Открыть\sсундук$/i, 60_000);
    await settle(page);
    if (stars) await shot(page, "win-video");
    const all = await words(page);
    if (want) expect(all.some((t) => want.test(t)), `the price ${want}`).toBe(true);
    else expect(all.filter((t) => /^В\sмагазине|\$/.test(t)), "no price line, no dollars").toEqual([]);
    expect(all.filter((t) => /\$/.test(t))).toEqual([]);
  });

const HISTORY = [
  { id: "v1", kind: "won_video", amount: 2, at: "2026-12-15T10:00:00Z" },
  { id: "t1", kind: "won_tries", amount: 3, at: "2026-12-15T09:59:00Z" },
  { id: "k1", kind: "won_key", amount: 1, at: "2026-12-15T09:58:00Z" },
  { id: "d1", kind: "won_discount", amount: 20, at: "2026-12-15T09:57:00Z" },
  { id: 4, kind: "reelwin", amount: 50, at: "2026-12-15T09:56:30Z" },
  { id: 5, kind: "spin", amount: -25, at: "2026-12-15T09:56:00Z" },
  { id: 6, kind: "topup", amount: 100, at: "2026-12-15T09:55:00Z" },
];
for (const [who, tgName, stateName, want] of [
  ["Telegram's name", "Вика", "Аня", "Вика"],
  ["the server's name without Telegram's", null, "Аня", "Аня"],
  ["«Игрок» without either", null, undefined, "Игрок"],
] as const)
  test(`profile: ${who}`, async ({ page }) => {
    await installTelegram(page, { firstName: tgName });
    await mockServer(page, stateBody({ name: stateName }));
    await openGame(page);
    await home(page);
    await go(page, "profile");
    await seen(page, new RegExp(`^${want}$`));
  });

test("profile: the wheel's wins in the history, a cursor sent back as it came, «выиграно» under the stars won", async ({ page }) => {
  const asked: string[] = [];
  await installTelegram(page);
  await mockServer(page);
  await page.route("**/api/wallet/history**", (r) => {
    const u = new URL(r.request().url());
    asked.push(u.search);
    return json(r, u.searchParams.get("before") ? { items: [{ id: 7, kind: "win", amount: 10, at: "2026-12-14T09:00:00Z" }], next: null } : { items: HISTORY, next: "c2|x y" });
  });
  await openGame(page);
  await home(page);
  await go(page, "profile");
  // the history starts by the screen's lower edge (the stars' card is tall), and a row far under it is not drawn: up to it
  await seen(page, /^Выигрыш: видео$/);
  await page.mouse.wheel(0, 300);
  for (const re of [/^Выигрыш: видео$/, /^Выигрыш: попытки$/, /^Получен ключ$/, /^Выигрыш: скидка$/, /^−20%$/, /^\+3$/, /^Выигрыш в\sбарабанах$/, /^\+50$/, /^ВЫИГРАНО$/]) await seen(page, re);
  await settle(page);
  await shot(page, "profile");
  expect((await words(page)).some((t) => /Пока пусто/.test(t)), "not «empty» with rows").toBe(false);
  expect((await words(page)).some((t) => /Music \(excerpts\)/i.test(t)), "no music credits card in profile").toBe(false);
  // «ПОКАЗАТЬ ЕЩЁ» past the first page asks the server with its cursor, URL-encoded
  for (let i = 0; i < 4 && !asked.some((q) => q.includes("before")); i++) {
    const more = await find(page, /^ПОКАЗАТЬ ЕЩЁ$/);
    // under the screen's lower edge it is scrolled up to first
    if (!more || more.y + more.h > (page.viewportSize()?.height ?? 0)) {
      await page.mouse.wheel(0, 600);
      await page.waitForTimeout(800);
      continue;
    }
    await tap(page, more);
    await page.waitForTimeout(1000);
  }
  expect(asked.find((q) => q.includes("before"))).toBe("?before=c2%7Cx%20y");
});

test("top counters: the stars tell of the withdrawal, the tickets buy tries", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page, stateBody({ stars: 30, tries: 2, free: true }));
  await openGame(page);
  await home(page);
  // the chips of the top row (the cards below the fold say «30» too)
  const top = async (re: RegExp) => (await texts(page)).filter((t) => re.test(t.text) && !t.off).sort((a, b) => a.y - b.y)[0];
  await tap(page, await top(/^30$/));
  await seen(page, /^ВЫВОД ЗВЁЗД$/);
  await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
  await expect.poll(() => depth(page), { timeout: 10_000 }).toBe(1);
  await settle(page);
  await tap(page, await top(/^3$/));
  await seen(page, /^ПОПЫТКИ$/);
});

test("«САПЁР»: dimmed with «СКОРО»; the message lasts ~2.5 s and keeps off the tile", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  await openGame(page);
  // none of the message's frames may be a long one in which the home makes its night
  await homeAtRest(page);
  // the home's parts come in one by one: its first text can be on the stage before the tiles (CI 2026-12-21: none yet, 4 s in)
  await expect.poll(async () => (await words(page)).filter((t) => t === "СКОРО").length, { timeout: 15_000, message: "a «СКОРО» on the tile" }).toBe(1);
  // its time is taken in the page: polled from here it came out up to a poll's step (1 s) and a slow machine's answer longer than the
  // message really stood. Not by the frames either: one that took a second made it that much shorter (CI 2026-12-25). The words for a
  // screen reader come and go in the same calls as the message (ui/noticeShow.ts)
  await page.evaluate(() => {
    const at: { from?: number; to?: number } = ((window as unknown as { __noticeAt: unknown }).__noticeAt = {});
    new MutationObserver(() => {
      if (document.querySelector("#ui [role=status]")?.textContent) at.from ??= performance.now();
      else if (at.from) at.to ??= performance.now();
    }).observe(document.body, { childList: true, characterData: true, subtree: true });
  });
  await tapText(page, /^Сапёр$/);
  await expect.poll(() => toasts(page)).toContain("Эта игра скоро откроется");
  // measured once it stands in its place (it drops from noticeLook.in.y over it), with the tiles at that moment
  await page.waitForTimeout(900);
  const box = (await noticeBox(page))!;
  const tile = (await rects(page)).cards;
  const apart = box.y + box.h <= tile.y || box.y >= tile.y + tile.h;
  expect(apart, `the message ${JSON.stringify(box)} off the tiles ${JSON.stringify(tile)}`).toBe(true);
  const times = () => page.evaluate(() => (window as unknown as { __noticeAt: { from: number; to?: number } }).__noticeAt);
  await expect.poll(async () => (await times()).to ?? 0, { timeout: 8_000, message: "the message is gone" }).toBeGreaterThan(0);
  const at = await times();
  const lasted = at.to! - at.from;
  expect(lasted, "gone after ~2.5 s").toBeGreaterThan(2_000);
  expect(lasted, "gone after ~2.5 s").toBeLessThan(4_000);
});

test("the ticker's names fade into its ends under a soft mask", async ({ page }) => {
  await installTelegram(page);
  // the ticker shows the server's real feed (`wins_feed`) and exists from 5 lines on
  const feed = ["Зи***", "Кр***", "Бо***", "Ля***", "Ни***"].map((who) => ({ who, kind: "videos", n: 3 }));
  await mockServer(page, { ...stateBody(), wins_feed: feed } as ReturnType<typeof stateBody>);
  await openGame(page);
  await home(page);
  const masked = await page.evaluate(() => {
    type Node = { label?: string; mask?: unknown; children?: Node[] };
    const walk = (n: Node): Node | null => (n.label === "tickRun" ? n : (n.children ?? []).map(walk).find(Boolean) ?? null);
    const run = walk((window as unknown as { __probe: { stage(): Node } }).__probe.stage());
    return !!run?.mask;
  });
  expect(masked).toBe(true);
});

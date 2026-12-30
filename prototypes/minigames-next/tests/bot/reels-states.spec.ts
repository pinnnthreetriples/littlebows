// «Барабаны»: what the machine says for itself (games/reels/states/board.ts, the notes of i18n/reels): nothing with a clock starts before the player is
// there, and nothing ends in silence. The scene plays against a made-up server (reelsPage.ts).
import { expect, type Page, test } from "@playwright/test";
import { reelsSale, reelsSpin, reelsStars, reelsTries, reelsVideos, refusal } from "./reels";
import { answerCall, buyChest, enter, enterAgain, openChest, reels, sale, saleGone, saleStands, server, tapBoard, until } from "./reelsPage";
import { backHome, downShown, errors, home, json, openGame, settle, stateBody, tapLabel, tapText, texts, toasts, watch } from "./tg";

test.beforeEach(() => test.setTimeout(300_000));
const player = () => ({ tries: 6, stars: 100, keys: 1 });
const says = (page: Page, text: string) => expect.poll(async () => (await texts(page)).some((t) => t.text === text), { timeout: 30_000, message: `«${text}» is on the screen` }).toBe(true);
const told = (page: Page, text: string, timeout = 60_000) => expect.poll(() => toasts(page), { timeout, message: `he is told: ${text}` }).toContain(text);
const gone = (page: Page) => expect.poll(async () => (await reels(page)) === undefined, { timeout: 60_000, message: "the reels are gone" }).toBe(true);

test("the prizes are over: the emerald sleeps, nothing more is asked, and the way home is offered; it wakes when he is back", async ({ page }) => {
  const w = watch(page), wrong = errors(page);
  await server(page, player());
  await page.route("**/api/reels/spin", (r) => json(r, refusal("nothing_to_win"), 409));
  await enter(page);
  await settle(page);
  await tapLabel(page, "gem");
  await until(page, (r) => r.board === "over", "the board says so");
  for (let i = 0; i < 3; i++) await tapLabel(page, "gem");
  await page.waitForTimeout(1500);
  expect(w.count("/api/reels/spin"), "one spin was asked").toBe(1);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await until(page, (r) => r.board === null, "it wakes with the app");
  await settle(page);
  await tapLabel(page, "gem");
  await until(page, (r) => r.board === "over", "they are still over");
  await tapBoard(page);
  await gone(page);
  await home(page);
  expect(await toasts(page), "no plate beside the board").toEqual([]);
  expect(wrong).toEqual([]);
});

test("the pictures of the prize do not come: it waits and says so, nothing is chosen; then it calls him", async ({ page }) => {
  const w = watch(page);
  let blocked = true;
  await server(page, player(), [reelsSale({}, { play_id: 490 })]);
  await page.route(/assets\/reels\/show-[^/]*\.webp$/, (r) => (blocked ? r.abort() : r.continue()));
  await enter(page);
  await until(page, (r) => r.board === "coming", "the prize waits for its pictures");
  await page.waitForTimeout(4000);
  expect((await reels(page))!.board).toBe("coming");
  expect(w.count("/api/play/sale")).toBe(0);
  blocked = false;
  await answerCall(page, "sale");
  await saleStands(page);
});

test("the pictures are gone for good: the page starts over once, and the prize still waits", async ({ page }) => {
  await server(page, player(), [reelsSale({}, { play_id: 490 })]);
  await page.route(/assets\/reels\/show-[^/]*\.webp$/, (r) => r.abort());
  await enter(page);
  await until(page, (r) => r.board === "coming", "the prize waits for its pictures");
  await page.evaluate(() => ((window as unknown as { __old: boolean }).__old = true));
  await expect.poll(() => page.evaluate(() => (window as unknown as { __old?: boolean }).__old).catch(() => true), { timeout: 60_000, message: "the page starts over" }).toBeUndefined();
  await home(page);
  await enterAgain(page);
  await until(page, (r) => r.board === "coming", "the prize is still his");
  await page.evaluate(() => ((window as unknown as { __old: boolean }).__old = true));
  await page.waitForTimeout(20_000);
  expect(await page.evaluate(() => (window as unknown as { __old?: boolean }).__old), "not again and again").toBe(true);
  await expect(downShown(page), "the game goes on without them").toBeHidden();
});

test("five videos at once: one choice for all of them, without a clock; the keys when the server says so", async ({ page }) => {
  const has = player(), waits: Record<string, unknown>[] = [], w = watch(page), wrong = errors(page);
  await server(page, has, waits);
  await page.route("**/api/reels/spin", (r) => json(r, reelsVideos(5, { play_id: 492, tries: 5 })));
  await page.route("**/api/play/choose", (r) => {
    has.keys = 6;
    return json(r, { keys: 6, sold: 5, kept: 0 });
  });
  await enter(page);
  await settle(page);
  await tapLabel(page, "gem");
  await until(page, (r) => r.board === "many", "the board asks");
  await says(page, "5 ВИДЕО СРАЗУ!");
  await page.waitForTimeout(8000);
  expect((await reels(page))!.board, "it does not run out").toBe("many");
  expect(w.count("/api/play/choose")).toBe(0);
  await tapBoard(page, "boardOther");
  await expect.poll(() => w.of("/api/play/choose").map((h) => h.body), { timeout: 30_000 }).toEqual([{ play_id: 492, sell: [1, 2, 3, 4, 5] }]);
  await until(page, (r) => !r.busy, "the reels rest");
  expect(wrong).toEqual([]);
});

test("0 tries: neutral endless demo spin without prizes or forced shop, explicit demo pill opens shop and never auto-spends arriving tries", async ({ page }) => {
  const w = watch(page), wrong = errors(page), has = { tries: 0, stars: 100, keys: 1 };
  let settled: number[] = [];
  await server(page, has);
  await page.route("**/api/state", (r) => json(r, { ...stateBody({ reels: true, free: false, tries: has.tries, wallet: { play: 0, out: has.stars }, keys: has.keys }), settled }));
  await page.route("**/api/tries/buy", (r) => json(r, { url: "https://t.me/$demo-bill", id: 99, method: "stars" }));
  await page.route("**/api/reels/spin", (r) => {
    has.tries = Math.max(0, has.tries - 1);
    return json(r, reelsSpin({}, { tries: has.tries }));
  });
  // Verify pill fits cleanly without overlap even on 320px narrow screens
  await page.setViewportSize({ width: 320, height: 640 });
  await enter(page);
  await settle(page);
  expect((await reels(page))!.demoBanner, "demo visual mode is active at 0 tries").toBe(true);
  expect((await reels(page))!.buyBtn, "demo «БЕЗ ПРИЗОВ» plaque CTA is visible").toBe(true);
  expect((await texts(page)).some((t) => t.text.includes("Демо")), "old top-bar demo pill is removed").toBe(false);
  const fit = await page.evaluate(() => {
    interface Node { label?: string; visible?: boolean; children?: Node[]; getBounds(): { x: number; y: number; width: number; height: number } }
    const stage = (window as unknown as { __probe: { stage(): Node } }).__probe.stage();
    const find = (n: Node, lbl: string): Node | null => (n.label === lbl ? n : (n.children ?? []).reduce<Node | null>((r, c) => r ?? find(c, lbl), null));
    const box = (n: Node) => { const b = n.getBounds(); return { x: b.x, y: b.y, width: b.width, height: b.height }; };
    const badge = find(stage, "demoBadge")!, topPill = find(stage, "buyTries")!;
    return { badgeVisible: !!badge.visible, badge: box(badge), topPillVisible: !!topPill.visible };
  });
  expect(fit.badgeVisible, "curved «БЕЗ ПРИЗОВ» demo plaque is visible").toBe(true);
  expect(fit.topPillVisible, "top-bar pill is hidden in demo mode").toBe(false);
  expect(fit.badge.x, "curved plaque stays inside 320px viewport left").toBeGreaterThanOrEqual(0);
  expect(fit.badge.x + fit.badge.width, "curved plaque stays inside 320px viewport right").toBeLessThanOrEqual(320);
  expect((await texts(page)).some((t) => t.text === "ПОПЫТКИ"), "no shop sheet popped open").toBe(false);

  // Two consecutive neutral demo spins: zero server spin calls, zero prizes, no forced shop
  await tapLabel(page, "gem");
  await until(page, (r) => r.busy, "first neutral demo spin starts");
  await until(page, (r) => !r.busy, "first neutral demo spin rests");
  await tapLabel(page, "gem");
  await until(page, (r) => r.busy, "second neutral demo spin starts");
  await until(page, (r) => !r.busy, "second neutral demo spin rests");
  expect(w.count("/api/reels/spin"), "zero server spin requests").toBe(0);
  const state = (await reels(page))!;
  expect(state.wallet).toBe(100);
  expect(state.tickets).toBe(0);
  expect(state.board).toBeNull();
  expect((await texts(page)).some((t) => t.text === "ПОПЫТКИ"), "still no forced shop sheet").toBe(false);

  // Tap curved «БЕЗ ПРИЗОВ» demo plaque -> shop opens -> buy pack while tries haven't settled yet -> start demo spin -> tries arrive mid-spin
  await tapLabel(page, "demoBadge");
  await says(page, "ПОПЫТКИ");
  await settle(page);
  await tapText(page, /^×\s?5$/);
  await expect.poll(() => w.count("/api/tries/buy"), { timeout: 15_000 }).toBe(1);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "ПОПЫТКИ"), { timeout: 15_000 }).toBe(false);
  await settle(page);
  await tapLabel(page, "gem");
  await until(page, (r) => r.busy, "demo spin starts while tries are still 0");
  // Tries arrive mid-demo-spin and player even taps during spin
  has.tries = 5;
  settled = [99];
  await expect.poll(async () => (await reels(page))?.tickets, { timeout: 15_000, message: "wallet updates to 5 mid-demo-spin" }).toBe(5);
  await tapLabel(page, "gem");
  await until(page, (r) => !r.busy, "demo spin finishes neutrally");
  await page.waitForTimeout(1000);
  expect(w.count("/api/reels/spin"), "never auto-spends a real try after demo spin").toBe(0);
  expect((await reels(page))!.buyBtn, "demo pill hides once tries arrive").toBe(false);
  // Fresh conscious tap spends 1 real try
  await tapLabel(page, "gem");
  await expect.poll(() => w.count("/api/reels/spin"), { timeout: 15_000 }).toBe(1);
  await until(page, (r) => !r.busy, "real spin finishes");
  expect(wrong).toEqual([]);
});

test("the first entry: how it is played, then the prize that waits; never by itself again", async ({ page }) => {
  const waits = [reelsVideos(1, { play_id: 490 })];
  await server(page, player(), waits, true);
  await page.route("**/api/play/chest", (r) => {
    waits.length = 0;
    return json(r, { outcome: "one", chest: 0, keys: 1, tries: 6, rest: "gone", taken: [0] });
  });
  await enter(page);
  await says(page, "КАК ИГРАТЬ");
  await page.waitForTimeout(3000);
  expect((await reels(page))!.board, "the prize waits under it").toBeNull();
  await tapText(page, /^Дальше$/);
  await says(page, "ПРИЗЫ");
  await tapText(page, /^Играть$/);
  await buyChest(page, 0);
  await tapText(page, /^К барабанам$/, 60_000);
  await saleGone(page);
  await until(page, (r) => !r.busy, "the reels rest");
  await backHome(page);
  await enterAgain(page);
  await page.waitForTimeout(3000);
  expect((await texts(page)).some((t) => t.text === "КАК ИГРАТЬ")).toBe(false);
});

test("too late: a video and a discount whose time is over are told of, each in its words", async ({ page }) => {
  await server(page, player());
  let n = 0;
  await page.route("**/api/reels/spin", (r) => json(r, n++ ? reelsSale({ state: "done" }, { play_id: 502 }) : reelsVideos(1, { play_id: 501, held: false, chests: undefined })));
  await enter(page);
  await settle(page);
  await tapLabel(page, "gem");
  await told(page, "Время вышло: видео уже в\u00A0чате");
  await until(page, (r) => !r.busy, "the reels rest");
  await tapLabel(page, "gem");
  await told(page, "Скидка закончилась");
  expect(await sale(page), "no page of chests").toBeUndefined();
});

test("taken here, sold on another device: the page shows what came of it", async ({ page }) => {
  await server(page, player(), [reelsVideos(1, { play_id: 490 })]);
  await page.route("**/api/play/chest", (r) => json(r, { outcome: "sell", chest: null, keys: 2, tries: 6, rest: null, taken: [] }));
  await enter(page);
  await openChest(page, 1);
  await tapText(page, /^Забрать это$/, 60_000);
  await expect.poll(async () => (await sale(page))?.title, { timeout: 60_000 }).toBe("КЛЮЧ ТВОЙ");
  await tapText(page, /^К барабанам$/, 60_000);
  await saleGone(page);
  await until(page, (r) => !r.busy, "the reels rest");
});

test("five kept here, sold on another device: he is told what came of it", async ({ page }) => {
  await server(page, player(), [reelsVideos(5, { play_id: 490 })]);
  await page.route("**/api/play/choose", (r) => json(r, { keys: 6, sold: 5, kept: 0 }));
  await enter(page);
  await until(page, (r) => r.board === "many", "the board asks");
  await tapBoard(page);
  await told(page, "Видео уже отдано за ключ");
});

test("a slow answer: after ten seconds he is told that nothing is lost, once", async ({ page }) => {
  await server(page, player());
  let answer = (): void => undefined;
  const slow = new Promise<void>((r) => (answer = r));
  await page.route("**/api/reels/spin", async (r) => {
    await slow;
    return json(r, reelsSpin({}, { tries: 5 })).catch(() => undefined);
  });
  await enter(page);
  await settle(page);
  await tapLabel(page, "gem");
  await told(page, "Связь слабая, попытка не пропадёт");
  // said again and again it would never go
  await expect(page.locator("#ui > [role=status]")).toBeEmpty({ timeout: 20_000 });
  answer();
  await until(page, (r) => !r.busy, "it comes");
  expect((await toasts(page)).filter((t) => t.startsWith("Связь слабая"))).toHaveLength(1);
});

test("a prize of a newer server: the reels stand, he is told where it is, no error", async ({ page }) => {
  const wrong = errors(page);
  await server(page, player());
  await page.route("**/api/reels/spin", (r) => json(r, reelsSpin({ kind: "gold", amount: 5 }, { tries: 5 })));
  await enter(page);
  await settle(page);
  await tapLabel(page, "gem");
  await told(page, "Приз уже в твоих числах");
  await until(page, (r) => !r.busy, "the reels rest");
  expect(wrong).toEqual([]);
});

test("he has gone before the reels stood: the home tells what they brought", async ({ page }) => {
  await server(page, player());
  let answer = (): void => undefined;
  const slow = new Promise<void>((r) => (answer = r));
  await page.route("**/api/reels/spin", async (r) => {
    await slow;
    return json(r, reelsStars(50, { tries: 5 })).catch(() => undefined);
  });
  await enter(page);
  await settle(page);
  await tapLabel(page, "gem");
  await backHome(page);
  answer();
  await told(page, "«Барабаны»: +50 ★");
});

test("won tickets are shown and counted into the console, a won coupon flies to the way back", async ({ page }) => {
  const wrong = errors(page);
  await server(page, player());
  let n = 0;
  await page.route("**/api/reels/spin", (r) =>
    json(r, n++
      ? reelsSpin({ kind: "coupon", amount: 20, lines: [{ path: [1, 1, 1, 1], n: 3 }] }, { play_id: 502, discount: 20, coupon: true, tries: 7, offer: { percent: 20, left: 86_400, scope: "video" } })
      : reelsTries(3, { play_id: 501, tries: 8 })));
  await enter(page);
  await settle(page);
  await tapLabel(page, "gem");
  await until(page, (r) => !r.busy, "the tickets are his");
  expect((await reels(page))!.tickets, "the console counts them").toBe(8);
  await tapLabel(page, "gem");
  await until(page, (r) => r.coupon, "the coupon is shown");
  await until(page, (r) => !r.busy && !r.coupon, "and has gone to the way back");
  expect(wrong).toEqual([]);
  await backHome(page);
  expect(await toasts(page), "he has seen both: the home says nothing").toEqual([]);
});

test("blocked: the game ends in the server's words", async ({ page }) => {
  await server(page, player());
  await page.route("**/api/reels/spin", (r) => json(r, { error: "blocked", message: "Вы заблокированы." }, 403));
  await enter(page);
  await settle(page);
  await tapLabel(page, "gem");
  await expect(downShown(page)).toContainText("Вы заблокированы.", { timeout: 30_000 });
});

/** the frames of the games' tiles on the home, from the left */
const tiles = (page: Page) => page.evaluate(() => {
  interface N { label: string; children: N[]; getBounds(): { x: number; y: number; width: number; height: number } }
  const find = (o: N, label: string): N | undefined => (o.label === label ? o : o.children.reduce<N | undefined>((r, c) => r ?? find(c, label), undefined));
  const row = find((window as unknown as { __probe: { stage(): N } }).__probe.stage(), "games")!;
  return row.children.map((c) => find(c, "frame")!.getBounds()).map((b) => ({ x: b.x, y: b.y, w: b.width, h: b.height })).sort((a, b) => a.x - b.x);
});

test("the picture of the reels' card does not come: both games stay on the same page and the reels still open", async ({ page }) => {
  await server(page, player());
  let asked = 0;
  await page.route(/assets\/reelsTile\//, (r) => (asked++, r.abort()));
  await openGame(page);
  await home(page);
  await expect.poll(() => asked, { timeout: 30_000, message: "the picture was asked for" }).toBeGreaterThan(0);
  await page.evaluate(() => ((window as unknown as { __old: boolean }).__old = true));
  await page.waitForTimeout(5000);
  expect(await page.evaluate(() => (window as unknown as { __old?: boolean }).__old), "the same page").toBe(true);
  await says(page, "Сапёр");
  await says(page, "Барабаны");
  expect(await tiles(page)).toHaveLength(2);
  await expect(downShown(page)).toBeHidden();
  await enterAgain(page);
  expect(await page.evaluate(() => (window as unknown as { __old?: boolean }).__old), "the same page after entry").toBe(true);
  await expect(downShown(page)).toBeHidden();
});

test("closed to him: nothing of the reels is fetched at the start; opened while he is there, their card comes", async ({ page }) => {
  await server(page, player());
  let open = false, asked = 0;
  await page.route("**/api/state", (r) => json(r, stateBody({ reels: open, tries: 6 })));
  await page.route(/assets\/reelsTile\//, (r) => (asked++, r.continue()));
  await openGame(page);
  await home(page);
  await says(page, "Сапёр");
  const [alone, ...none] = await tiles(page);
  expect(none, "one tile").toEqual([]);
  await page.waitForTimeout(4000);
  expect(asked, "the picture of a closed game").toBe(0);
  open = true;
  // a return is let go by while the page is busy: he comes back until it is heard
  await expect.poll(async () => {
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    return (await texts(page)).some((t) => t.text === "Барабаны");
  }, { timeout: 60_000, intervals: [3500], message: "the card has come" }).toBe(true);
  // the row is the same: one tile had all of it, now two share it
  await expect.poll(async () => {
    const [reels, sapper, ...more] = await tiles(page);
    return !more.length && Math.abs(reels.x - alone.x) < 1 && sapper.x > reels.x + reels.w && Math.abs(sapper.x + sapper.w - alone.x - alone.w) < 1 && Math.abs(sapper.h - alone.h) < 1;
  }, { timeout: 15_000, message: "two tiles where the one was" }).toBe(true);
});

// CI's pages draw 10 frames a second (PW_FPS), as a slow phone in a heavy show: springs that moved by the whole frame threw the digits off the screen
test("the won sum stays on the screen on a slow phone too", async ({ page }) => {
  await server(page, player());
  await page.route("**/api/reels/spin", (r) => json(r, reelsStars(250)));
  await enter(page);
  await settle(page);
  await page.evaluate(() => {
    interface N { label: string; visible: boolean; parent?: N; children: N[]; getGlobalPosition(): { x: number } }
    const w = window as unknown as { __probe: { stage(): N }; __sum: { all: number; off: number } }, rows: N[] = [];
    const find = (o: N): void => (o.label === "numerals" ? void rows.push(o) : o.children.forEach(find)), seen = (o: N): boolean => o.visible && (!o.parent || seen(o.parent));
    find(w.__probe.stage());
    w.__sum = { all: 0, off: 0 };
    const look = (): void => {
      for (const row of rows.filter(seen)) {
        w.__sum.all++;
        if (row.children.some((c) => c.visible && Math.abs(c.getGlobalPosition().x - innerWidth / 2) > innerWidth)) w.__sum.off++;
      }
      requestAnimationFrame(look);
    };
    look();
  });
  await tapLabel(page, "gem");
  await until(page, (r) => !r.busy && r.wallet === 350, "it is paid");
  const sum = await page.evaluate(() => (window as unknown as { __sum: { all: number; off: number } }).__sum);
  expect(sum.all, "the sum was shown").toBeGreaterThan(5);
  expect(sum.off, "frames with a part of it a screen away").toBe(0);
});

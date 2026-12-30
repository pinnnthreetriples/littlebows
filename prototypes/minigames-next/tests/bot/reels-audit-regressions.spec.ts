// Regression tests for PR #668 audit fixes beyond the 7 core audit checks:
// positive-balance series preservation, series reset across scene leave/re-entry after hitting 0,
// deferred real reward at 0 tries never labeled «Демо», demo spin staying visually demo across
// mid-spin topup without spending on release, and buy-attempts accessibility after real win at 0 tries.
import { expect, test } from "@playwright/test";
import { reelsSpin, reelsStars, reelsVideos } from "./reels";
import { enter, enterAgain, reels, saleStands, server, until } from "./reelsPage";
import { backHome, errors, json, settle, stateBody, tapLabel, tapText, texts, watch } from "./tg";

test.beforeEach(() => test.setTimeout(180_000));

test("positive-balance series stays intact across batches, and resets only after hitting 0 (even across leaving reels)", async ({ page }) => {
  const w = watch(page), has = { tries: 10, stars: 100, keys: 1 };
  let hits = 0;
  await server(page, has);
  await page.route("**/api/reels/spin", (r) => {
    hits++;
    has.tries = Math.max(0, has.tries - 1);
    return json(r, reelsSpin({ ticket: "bought", cost: 20, paid: true }, { tries: has.tries, play_id: 600 + hits }));
  });
  await enter(page);
  await settle(page);
  await tapLabel(page, "fast");
  await tapLabel(page, "plusB");
  await tapLabel(page, "gem");
  await until(page, (r) => r.tickets === 5 && !r.busy, "first ×5 batch leaves 5 positive tries");
  expect(hits).toBe(5);

  // Positive balance: ×5 series is preserved and runs another 5 spins
  await tapLabel(page, "gem");
  await until(page, (r) => r.tickets === 0 && !r.busy, "second ×5 batch empties balance");
  expect(hits).toBe(10);

  // Leave reels at 0, refill while outside reels, re-enter -> series must reset to ×1
  await backHome(page);
  const statesBefore = w.count("/api/state");
  has.tries = 5;
  await expect.poll(async () => {
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    return w.count("/api/state");
  }, { timeout: 30_000, intervals: [3500], message: "home refreshes refilled tries" }).toBeGreaterThan(statesBefore);
  await enterAgain(page);
  await settle(page);
  await until(page, (r) => r.tickets === 5 && !r.busy, "re-entered with 5 tries");
  await tapLabel(page, "gem");
  await until(page, (r) => r.tickets === 4 && !r.busy, "first tap after 0->5 spends exactly 1 try");
  await page.waitForTimeout(1500);
  expect(hits).toBe(11);
});

test("deferred real reward at 0 tries has no «Демо» label, and buy-attempts remains accessible after a real win", async ({ page }) => {
  const has = { tries: 0, stars: 100, keys: 1 }, waits = [reelsVideos(1, { play_id: 710, tries: 0 })];
  await server(page, has, waits);
  await page.route("**/api/play/chest", (r) => {
    waits.length = 0;
    has.keys = 2;
    return json(r, { outcome: "sell", chest: null, keys: 2, tries: 0, rest: null, taken: [] });
  });
  await enter(page);
  await saleStands(page);
  expect((await texts(page)).filter((t) => t.text.includes("Демо"))).toEqual([]);
  await tapText(page, /^Продать$/, 60_000);
  await tapText(page, /^К барабанам$/, 60_000);
  await until(page, (r) => !r.busy, "back on reels after selling deferred real video");
  const afterTexts = await texts(page);
  expect(afterTexts.filter((t) => t.text.includes("Демо"))).toEqual([]);
  expect(afterTexts.some((t) => t.text === "Купить попытки")).toBe(true);
  await tapText(page, /^Купить попытки$/);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "ПОПЫТКИ")).toBe(true);
});

test("demo spin stays visually demo during mid-spin topup, and holding gem across demo end never spends a real try", async ({ page }) => {
  const w = watch(page), has = { tries: 0, stars: 100, keys: 1 };
  let settled: number[] = [], hits = 0;
  await server(page, has);
  await page.route("**/api/state", (r) => json(r, { ...stateBody({ reels: true, free: false, tries: has.tries, wallet: { play: 0, out: has.stars }, keys: 1 }), settled }));
  await page.route("**/api/tries/buy", (r) => json(r, { url: "https://t.me/$demo-bill", id: 99, method: "stars" }));
  await page.route("**/api/reels/spin", (r) => {
    hits++;
    has.tries = Math.max(0, has.tries - 1);
    return json(r, reelsStars(10, { tries: has.tries, play_id: 800 + hits }));
  });
  await enter(page);
  await settle(page);
  await tapLabel(page, "demoBadge");
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "ПОПЫТКИ")).toBe(true);
  await settle(page);
  await tapText(page, /^×\s?5$/);
  await expect.poll(() => w.count("/api/tries/buy")).toBe(1);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "ПОПЫТКИ")).toBe(false);
  await settle(page);

  await tapLabel(page, "gem");
  await until(page, (r) => r.busy && r.spinMode === "demo", "demo spin under way");
  has.tries = 5;
  settled = [99];
  await until(page, (r) => r.tickets === 5, "tries credited during demo spin");
  const mid = await reels(page);
  if (mid?.busy) {
    expect(mid.spinMode).toBe("demo");
    expect(mid.demoBanner).toBe(true);
  }
  const gemPoint = await page.evaluate(() => {
    interface Node { label?: string; visible?: boolean; children?: Node[]; getBounds(): { x: number; y: number; width: number; height: number } }
    const find = (n: Node): Node | null => (!n.visible ? null : n.label === "gem" ? n : (n.children ?? []).map(find).find(Boolean) ?? null);
    const b = find((window as unknown as { __probe: { stage(): Node } }).__probe.stage())!.getBounds();
    const c = document.querySelector("canvas")!.getBoundingClientRect();
    return { x: c.left + b.x + b.width / 2, y: c.top + b.y + b.height / 2 };
  });
  // Hold gem while demo finishes -> release must NOT launch a real spin
  await page.mouse.move(gemPoint.x, gemPoint.y);
  await page.mouse.down();
  await until(page, (r) => !r.busy, "demo spin finishes while gem held");
  await page.mouse.up();
  await page.waitForTimeout(2000);
  expect(hits).toBe(0);
  expect((await reels(page))?.demoBanner).toBe(false);
  expect((await reels(page))?.buyBtn).toBe(false);
});

test("re-entering after winning 10 stars on the last try opens the neutral demo without a second spin", async ({ page }) => {
  const w = watch(page), wrong = errors(page), has = { tries: 1, stars: 100, keys: 1 };
  await server(page, has);
  await page.route("**/api/reels/spin", (r) => {
    has.tries = 0;
    has.stars = 110;
    const win = reelsStars(10, { tries: 0 });
    Object.assign(win.reels as Record<string, unknown>, { paid: true, cost: 20, ticket: "bought" });
    return json(r, win);
  });
  await enter(page);
  await settle(page);
  const start = (await reels(page))!.grid;
  await tapLabel(page, "gem");
  await until(page, (r) => !r.busy && r.wallet === 110 && r.tickets === 0, "real win on last ticket");
  const win = (await reels(page))!.grid;
  expect(new Set(win[1].slice(0, 3)).size).toBe(1);
  expect((await texts(page)).some((t) => t.text === "Купить попытки")).toBe(true);
  await backHome(page);
  await enterAgain(page);
  await settle(page);
  const reopened = await reels(page);
  expect(reopened).toBeTruthy();
  expect(reopened?.tickets).toBe(0);
  expect(reopened?.demoBanner).toBe(true);
  expect(reopened?.grid).not.toEqual(win);
  expect(reopened?.grid).toEqual(start);
  expect(reopened?.wallet).toBe(110);
  expect(w.count("/api/reels/spin")).toBe(1);
  expect(reopened?.buyBtn).toBe(true);
  expect((await texts(page)).some((t) => t.text === "Купить попытки")).toBe(false);
  expect(wrong).toEqual([]);
});

test("selecting x5, leaving reels with positive tries, hitting 0 then refilling on home resets series to x1 on re-entry", async ({ page }) => {
  const w = watch(page), wrong = errors(page), has = { tries: 6, stars: 100, keys: 1 };
  let hits = 0;
  await server(page, has);
  await page.route("**/api/reels/spin", (r) => {
    hits++;
    has.tries = Math.max(0, has.tries - 1);
    return json(r, reelsSpin({ ticket: "bought", cost: 20, paid: true }, { tries: has.tries, play_id: 900 + hits }));
  });
  await enter(page);
  await settle(page);
  await tapLabel(page, "fast");
  await tapLabel(page, "plusB");
  // Leave reels while positive tries remain (never reached 0 inside Reels)
  await backHome(page);

  // Shared balance drops to 0 outside Reels (on Home)
  const beforeZero = w.count("/api/state");
  has.tries = 0;
  await expect.poll(async () => {
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    return w.count("/api/state");
  }, { timeout: 30_000, intervals: [3500], message: "home observes balance drop to 0" }).toBeGreaterThan(beforeZero);

  // Shared balance refills to 5 outside Reels (still on Home)
  const beforeRefill = w.count("/api/state");
  has.tries = 5;
  await expect.poll(async () => {
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    return w.count("/api/state");
  }, { timeout: 30_000, intervals: [3500], message: "home observes refill 0 -> 5" }).toBeGreaterThan(beforeRefill);

  // Re-enter Reels and tap once -> must spend exactly 1 try, not 5
  await enterAgain(page);
  await settle(page);
  await until(page, (r) => r.tickets === 5 && !r.busy, "re-entered reels with 5 tries");
  await tapLabel(page, "gem");
  await until(page, (r) => r.tickets === 4 && !r.busy, "single tap after off-scene 0->5 spends 1 try");
  await page.waitForTimeout(2000);
  expect(hits).toBe(1);
  expect(wrong).toEqual([]);
});

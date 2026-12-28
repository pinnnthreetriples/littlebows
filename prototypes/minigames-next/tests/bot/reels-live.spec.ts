// «Барабаны» against the server, in the page as it is (reelsPage.ts). What is asked, what is counted and when, is in tests/unit/reels-service.test.ts;
// here the scene itself plays through it.
import { words } from "../../src/i18n/reels/ru";
import { expect, type Route, test } from "@playwright/test";
import { reelsSpin, reelsStars, reelsVideos } from "./reels";
import { enter, enterAgain, reels, sale, saleGone, saleStands, server, until, watchStar } from "./reelsPage";
import { backHome, errors, json, settle, tapLabel, tapText, toasts, watch } from "./tg";

test.beforeEach(() => test.setTimeout(300_000));

test("«Барабаны»: a video that waited comes by itself, and a sold video gives its key when the server says so", async ({ page }) => {
  const has = { tries: 2, stars: 100, keys: 1 }, waits = [reelsVideos(1, { play_id: 490 })], wrong = errors(page), w = watch(page);
  await server(page, has, waits);
  await page.route("**/api/play/chest", (r) => {
    waits.length = 0;
    has.keys = 2;
    return json(r, { outcome: "sell", chest: null, keys: 2, tries: has.tries, rest: null, taken: [] });
  });
  await enter(page);
  await saleStands(page);
  await tapText(page, /^Продать$/, 60_000);
  await expect.poll(() => w.of("/api/play/chest").map((h) => h.body), { timeout: 60_000 }).toEqual([{ play_id: 490, action: "sell", chest: null }]);
  await tapText(page, /^К барабанам$/, 60_000);
  await saleGone(page);
  await until(page, (r) => !r.busy, "the reels rest");
  expect(w.count("/api/reels/spin"), "for no ticket").toBe(0);
  expect(await sale(page), "it came once").toBeUndefined();
  expect(wrong).toEqual([]);
});

test("«Барабаны»: he leaves during a slow spin and is back before its answer: the won video comes once, and he sells it", async ({ page }) => {
  const has = { tries: 2, stars: 100, keys: 1, last: "" }, waits: Record<string, unknown>[] = [], w = watch(page);
  await server(page, has, waits);
  let answer = (): void => undefined;
  const slow = new Promise<void>((r) => (answer = r)), video = reelsVideos(1, { play_id: 495, tries: 1 });
  await page.route("**/api/reels/spin", async (r) => {
    has.tries = 1;
    has.last = (r.request().postDataJSON() as { request_id: string }).request_id;
    waits.push(video);
    await slow;
    return json(r, video);
  });
  await page.route("**/api/play/chest", (r) => {
    waits.length = 0;
    has.keys = 2;
    return json(r, { outcome: "sell", chest: null, keys: 2, tries: has.tries, rest: null, taken: [] });
  });
  await enter(page);
  await settle(page);
  await tapLabel(page, "gem");
  await expect.poll(() => w.count("/api/reels/spin"), { timeout: 30_000 }).toBe(1);
  await backHome(page);
  await enterAgain(page);
  // the reels stand before him for a while: the list may have named the video, its own answer has not come yet
  await page.waitForTimeout(3000);
  answer();
  await saleStands(page);
  await tapText(page, /^Продать$/, 60_000);
  await expect.poll(() => w.of("/api/play/chest").map((h) => h.body), { timeout: 60_000 }).toEqual([{ play_id: 495, action: "sell", chest: null }]);
  await tapText(page, /^К барабанам$/, 60_000);
  await saleGone(page);
  await until(page, (r) => !r.busy, "the reels rest");
  await page.waitForTimeout(2000);
  expect((await reels(page))!.busy).toBe(false);
  expect(await sale(page), "it came once").toBeUndefined();
  // a request that gets no answer for ten seconds is sent again as it was
  expect(new Set(w.of("/api/reels/spin").map((h) => h.body!.request_id)).size, "one spin").toBe(1);
  // on a slow machine those ten seconds do pass: the spin was lost then, and he is told that it was found; nothing else is said
  expect((await toasts(page)).filter((said) => said !== words.notes.found)).toEqual([]);
});

test("«Барабаны»: a spin takes one ticket, its stars stand in the wallet; a lost one comes by itself, once", async ({ page }) => {
  const has = { tries: 3, stars: 100, keys: 1, last: "" }, w = watch(page);
  await server(page, has);
  let spins = 0;
  const answer = (r: Route) => {
    spins++;
    has.last = (r.request().postDataJSON() as { request_id: string }).request_id;
    if (spins === 1) {
      has.tries = 2;
      has.stars = 150;
      return json(r, reelsStars(50, { play_id: 501, tries: 2 }));
    }
    // the server has made it, but its answer is lost; asked again it is the same spin
    if (spins === 2) {
      has.tries = 1;
      has.stars = 175;
      return json(r, { error: "server", message: "" }, 500);
    }
    return json(r, spins === 3 ? reelsStars(25, { play_id: 502, tries: 1, stars_balance: 175 }) : reelsSpin({}, { play_id: 500 + spins, tries: 0, stars_balance: 175 }));
  };
  await page.route("**/api/reels/spin", answer);
  await enter(page);
  await settle(page);
  const star = await watchStar(page);
  await tapLabel(page, "gem");
  await until(page, (r) => !r.busy && r.wallet === 150 && r.stars === 150, "fifty stars more, on the console too");
  expect(await star(), "nothing on the console tells of the win while the reels run").toEqual({ running: false, standing: true });
  await tapLabel(page, "gem");
  await expect.poll(() => w.count("/api/reels/spin"), { timeout: 60_000, message: "it is asked again without a press" }).toBe(3);
  const [, lost, again] = w.of("/api/reels/spin").map((h) => h.body);
  expect(again).toEqual(lost);
  await until(page, (r) => !r.busy && r.wallet === 175 && r.stars === 175, "its stars are in the wallet");
  await page.waitForTimeout(3000);
  expect(w.count("/api/reels/spin")).toBe(3);
  expect(await reels(page)).toMatchObject({ busy: false, wallet: 175 });
});

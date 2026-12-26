// «Барабаны» against the server (reels-live.spec.ts), what the player answers to a prize: the chests of a discount go by their numbers at the
// server's price, a video that waited for him and that nobody took is kept in the chat (a video just won is smoke), and reels closed meanwhile lead home.
import { expect, test } from "@playwright/test";
import { reelsClosed, reelsSale, reelsVideos, refusal, saleBody } from "./reels";
import { answerCall, buyChest, enter, reels, sale, saleStands, server, until } from "./reelsPage";
import { errors, home, json, NO_TRIES, settle, tapLabel, tapText, texts, watch } from "./tg";

test.beforeEach(() => test.setTimeout(300_000));

test("«Барабаны»: the chests that are left of a discount are bought one by one, by their numbers", async ({ page }) => {
  const has = { tries: 9, stars: 500, keys: 1 }, waits = [reelsSale({ state: "rest", bought: 1, taken: [1] }, { play_id: 491 })], wrong = errors(page), w = watch(page);
  await server(page, has, waits);
  const taken = [1];
  await page.route("**/api/play/sale", (r) => {
    const { action, chests } = r.request().postDataJSON() as { action: string; chests?: number[] };
    const now = action === "some" ? chests! : [0, 1, 2].filter((i) => !taken.includes(i));
    has.tries -= 2 * now.length;
    taken.push(...now);
    if (taken.length === 3) waits.length = 0;
    return json(r, saleBody({ state: taken.length === 3 ? "done" : "rest", bought: taken.length, taken: [...taken], tries: has.tries }));
  });
  await enter(page);
  await answerCall(page, "sale");
  await buyChest(page, 2);
  await buyChest(page, 0);
  await tapText(page, /^К барабанам$/, 60_000);
  await expect.poll(async () => !!(await sale(page)), { timeout: 60_000, message: "the page is gone" }).toBe(false);
  await until(page, (r) => !r.busy, "the reels rest");
  expect(w.of("/api/play/sale").map((h) => h.body)).toEqual([
    { play_id: 491, action: "some", chest: null, chests: [2], price: 2 },
    { play_id: 491, action: "rest", chest: null, price: 2 },
  ]);
  expect(has.tries).toBe(9 - 2 * 2);
  expect((await reels(page))!.wallet, "stars are for the withdrawal alone").toBe(500);
  expect(wrong).toEqual([]);
});

test("«Барабаны»: the pictures of the discount's page do not come: it is asked for until they do, and he is not stuck", async ({ page }) => {
  let blocked = true;
  await server(page, { tries: 9, stars: 500, keys: 1 }, [reelsSale({}, { play_id: 494 })]);
  await page.route(/assets\/sale\/[^/]*\.webp$/, (r) => (blocked ? r.abort() : r.continue()));
  await enter(page);
  await answerCall(page, "sale");
  await page.waitForTimeout(5000);
  expect(await sale(page), "nothing half drawn stands there").toBeFalsy();
  blocked = false;
  await saleStands(page);
  expect((await sale(page))!.bought).toBe(0);
});

test("«Барабаны»: a video that waited and that nobody took goes to the chat, nothing burns", async ({ page }) => {
  const waits = [reelsVideos(1, { play_id: 490 })], w = watch(page);
  await server(page, { tries: 2, stars: 100, keys: 1 }, waits);
  await page.route("**/api/play/choose", (r) => {
    waits.length = 0;
    return json(r, { keys: 1, sold: 0, kept: 0 });
  });
  await enter(page);
  await expect.poll(() => w.of("/api/play/choose").map((h) => h.body), { timeout: 90_000 }).toEqual([{ play_id: 490, sell: [], burn: [] }]);
});

test("«Барабаны»: a video he has just won and did not take is burned on the server too", async ({ page }) => {
  const w = watch(page);
  await server(page, { tries: 2, stars: 100, keys: 1 });
  await page.route("**/api/reels/spin", (r) => json(r, reelsVideos(1, { play_id: 493, tries: 1 })));
  await page.route("**/api/play/choose", (r) => json(r, { keys: 1, sold: 0, kept: 0 }));
  await enter(page);
  await settle(page);
  await tapLabel(page, "gem");
  await expect.poll(() => w.of("/api/play/choose").map((h) => h.body), { timeout: 90_000 }).toEqual([{ play_id: 493, sell: [], burn: [1] }]);
});

test("«Барабаны»: closed while he stands before them: he is told, and is home again", async ({ page }) => {
  await server(page, { tries: 2, stars: 100, keys: 1 });
  await page.route("**/api/reels/spin", (r) => json(r, refusal("reels_off"), 409));
  await enter(page);
  await page.route("**/api/reels", (r) => json(r, reelsClosed()));
  await tapLabel(page, "gem");
  await expect.poll(async () => (await reels(page)) === undefined, { timeout: 60_000, message: "the reels are gone" }).toBe(true);
  await home(page);
  expect(await page.evaluate(() => (window as unknown as { __toasts: string[] }).__toasts)).toEqual(["Барабаны сейчас закрыты"]);
});

test("«Барабаны»: too few tries for the chests: the shop, and closed without a purchase it opens again", async ({ page }) => {
  const wrong = errors(page);
  await server(page, { tries: 1, stars: 0, keys: 1 }, [reelsSale({}, { play_id: 491 })]);
  await page.route("**/api/play/sale", (r) => json(r, NO_TRIES, 400));
  await enter(page);
  await answerCall(page, "sale");
  await saleStands(page);
  const shop = async (): Promise<boolean> => (await texts(page)).some((t) => t.text === "ПОПЫТКИ");
  for (let n = 0; n < 2; n++) {
    await expect(async () => {
      if (!(await shop())) await tapText(page, /^Забрать все$/, 5000);
      await expect.poll(shop, { timeout: 3000, message: `the shop is open, time ${n + 1}` }).toBe(true);
    }).toPass({ timeout: 60_000 });
    await settle(page);
    await tapLabel(page, "sheetClose");
    await expect.poll(shop, { timeout: 30_000, message: "it is closed" }).toBe(false);
  }
  expect(await sale(page), "the discount stands").toBeDefined();
  expect(wrong).toEqual([]);
});

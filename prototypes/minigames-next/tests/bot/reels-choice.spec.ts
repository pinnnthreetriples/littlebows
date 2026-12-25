// «Барабаны» against the server (reels-live.spec.ts), what the player answers to a prize: the chests of a discount go by their numbers at the
// server's price, a video that waited for him and that nobody took is kept in the chat (a video just won is smoke), and reels closed meanwhile lead home.
import { expect, type Page, test } from "@playwright/test";
import { reelsClosed, reelsSale, reelsVideos, refusal, saleBody } from "./reels";
import { answerCall, enter, reels, server, until } from "./reelsPage";
import { errors, home, json, settle, tapLabel, texts, watch } from "./tg";

interface Node { label?: string; visible: boolean; children?: Node[]; getBounds(): { x: number; y: number; width: number; height: number } }
/** the middle of the third chest: all three have one label, and the bought one is the first of them on the stage */
const rightChest = (page: Page) =>
  page.evaluate(() => {
    const chests = (n: Node): Node[] => (n.label === "chest" ? [n] : (n.children ?? []).flatMap(chests));
    const all = chests((window as unknown as { __probe: { stage(): Node } }).__probe.stage()).map((c) => c.getBounds());
    const b = all.reduce((a, c) => (c.x > a.x ? c : a));
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  });
/** The buttons answer from the first chest that stands, the third may still be on its way and takes no tap yet: he taps again until it is open. */
const openRightChest = (page: Page) => expect(async () => {
  const at = await rightChest(page);
  await page.mouse.click(at.x, at.y);
  await expect.poll(() => page.evaluate(() => {
    const seen = (n: Node): boolean => n.visible && (n.label === "one" || (n.children ?? []).some(seen));
    return seen((window as unknown as { __probe: { stage(): Node } }).__probe.stage());
  }), { timeout: 8000, message: "its button" }).toBe(true);
}).toPass({ timeout: 60_000 });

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
  const answers = () => until(page, (r) => r.sale && r.answers, "the discount's buttons answer");
  await answers();
  await openRightChest(page);
  await tapLabel(page, "one", 60_000);
  await tapLabel(page, "last", 60_000);
  await answers();
  await tapLabel(page, "one", 60_000);
  await tapLabel(page, "alone", 60_000);
  await until(page, (r) => !r.sale && !r.busy, "the reels rest");
  expect(w.of("/api/play/sale").map((h) => h.body)).toEqual([
    { play_id: 491, action: "some", chest: null, chests: [2], price: 2 },
    { play_id: 491, action: "rest", chest: null, price: 2 },
  ]);
  expect(has.tries).toBe(9 - 2 * 2);
  expect((await reels(page))!.wallet, "stars are for the withdrawal alone").toBe(500);
  expect(wrong).toEqual([]);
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
  await enter(page);
  await answerCall(page, "sale");
  await until(page, (r) => r.answers, "the discount's buttons answer");
  await tapLabel(page, "all", 60_000);
  const shop = async (): Promise<boolean> => (await texts(page)).some((t) => t.text === "ПОПЫТКИ");
  for (let n = 0; n < 2; n++) {
    await expect(async () => {
      if (!(await shop())) await tapLabel(page, "topup", 5000);
      await expect.poll(shop, { timeout: 3000, message: `the shop is open, time ${n + 1}` }).toBe(true);
    }).toPass({ timeout: 60_000 });
    await settle(page);
    await tapLabel(page, "sheetClose");
    await expect.poll(shop, { timeout: 30_000, message: "it is closed" }).toBe(false);
  }
  expect((await reels(page))!.sale, "the discount stands").toBe(true);
  expect(wrong).toEqual([]);
});

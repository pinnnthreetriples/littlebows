// One won video in the bot's own build: the red page of the three chests with the first one free (games/chest/sale.ts). To look into a chest costs nothing and asks nothing;
// the button sends what is open, and the page shows what the server says is his. Sold, it leads into the secret room. The blurred pieces are asked for once, side by side.
import { test, expect, type Page } from "@playwright/test";
import sharp from "sharp";
import { peekLook } from "../../src/design/parts/peek";
import { buyChest, openChest, readyToBuy, sale, saleGone, saleStands, videoChests } from "./reelsPage";
import { backHome, home, installTelegram, json, mockServer, openGame, playBody, tapText, texts, watch } from "./tg";

const PIECES = [1, 2, 3].map((n) => `/next/peek/piece-${n}.webp`), S = peekLook.sheet;
const has = async (page: Page, word: string) => (await texts(page)).some((t) => !t.off && t.text.replace(/\s+/g, " ") === word);
const comes = (page: Page, word: string) => expect.poll(() => has(page, word), { timeout: 30_000, message: `«${word}» on the screen` }).toBe(true);
/** what was asked of the server about the chests */
const asked = (w: ReturnType<typeof watch>) => w.of("/api/play/chest").map((h) => h.body);

/** The video waits undecided, so the home opens its chests by itself; `offer`: the scenario's discount that comes with the choice. */
async function toGift(page: Page, { tries = 9, offer, peeks }: { tries?: number; offer?: object; peeks?: string[] } = {}): Promise<ReturnType<typeof watch>> {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page);
  await page.route("**/api/plays/last", (r) => json(r, playBody({ videos: 1, product_name: "1 видео", cards: undefined, chests: { count: 3, price: 6, left: 840, peeks } })));
  await page.route("**/api/play/chest", videoChests(() => tries, offer));
  await openGame(page);
  await home(page);
  await saleStands(page);
  return w;
}

function films(page: Page, label: "peek" | "peekCover") {
  return page.evaluate((kind) => {
    interface Node { label?: string; visible: boolean; alpha: number; children: Node[] }
    const count = (n: Node): number => (!n.visible || !n.alpha ? 0 : (n.label === kind ? 1 : 0) + n.children.reduce((s, c) => s + count(c), 0));
    return count((window as unknown as { __probe: { stage(): Node } }).__probe.stage());
  }, label);
}

test("to look is free; the first chest costs nothing, the two others their price, and all three are his", async ({ page }) => {
  const w = await toGift(page);
  await openChest(page, 2);
  await expect.poll(() => films(page, "peekCover")).toBe(1);
  expect(asked(w), "only looked at").toEqual([]);
  await tapText(page, /^Забрать это$/);
  await expect.poll(async () => (await sale(page))?.taken, { timeout: 20_000 }).toEqual([2]);
  await expect.poll(async () => (await sale(page))?.title, { timeout: 20_000 }).toBe("ТВОЁ ВИДЕО");
  await comes(page, "К колесу");
  await readyToBuy(page);
  await tapText(page, /^Забрать эти$/);
  await expect.poll(async () => (await sale(page))?.taken, { timeout: 20_000 }).toEqual([0, 1, 2]);
  await expect.poll(async () => (await sale(page))?.title, { timeout: 20_000 }).toBe("ВСЕ ТВОИ");
  expect(asked(w)).toEqual([
    { play_id: 41, action: "some", chest: null, chests: [2], price: 0 },
    { play_id: 41, action: "some", chest: null, chests: [0, 1], price: 6 },
  ]);
  await tapText(page, /^К колесу$/, 30_000);
  await saleGone(page);
  await page.waitForTimeout(1500); // measures that nothing follows
  expect(asked(w), "nothing is left to give back").toHaveLength(2);
});

test("the way out does nothing while a purchase is on its way: the videos paid for are his first", async ({ page }) => {
  const w = await toGift(page);
  await buyChest(page, 0);
  await comes(page, "К колесу");
  await readyToBuy(page);
  await page.route("**/api/play/chest", async (r) => {
    await new Promise((go) => setTimeout(go, 2500));
    await r.fallback();
  });
  await tapText(page, /^Забрать эти$/);
  await expect.poll(() => asked(w).length).toBe(2);
  await tapText(page, /^К колесу$/);
  await expect.poll(async () => (await sale(page))?.taken, { timeout: 20_000, message: "the page stands, and all three are his" }).toEqual([0, 1, 2]);
  expect(asked(w).map((b) => b?.action), "nothing was given back").toEqual(["some", "some"]);
});

test("sold: a key, and the way into the secret room beside the way back", async ({ page }) => {
  const w = await toGift(page);
  await tapText(page, /^Продать$/, 30_000);
  await expect.poll(async () => (await sale(page))?.title, { timeout: 20_000 }).toBe("КЛЮЧ ТВОЙ");
  await comes(page, "В комнату");
  expect((await sale(page))!.buttons.map((b) => b.word)).toEqual(["В комнату", "К колесу"]);
  expect(asked(w)).toMatchObject([{ play_id: 41, action: "sell" }]);
  await tapText(page, /^В комнату$/);
  await expect.poll(() => page.evaluate(() => !!(window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook("roomHub")), { timeout: 60_000, message: "the secret room" }).toBe(true);
});

test("Back after the free chest is his «no» to the others: they go back, and the chests do not open again", async ({ page }) => {
  const w = await toGift(page);
  await buyChest(page, 0);
  await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
  await expect.poll(() => asked(w).map((b) => b?.action), { timeout: 10_000 }).toEqual(["some", "skip"]);
  await saleGone(page);
  await backHome(page);
  await home(page);
  await page.waitForTimeout(3000); // measures that nothing opens by itself
  expect(await sale(page)).toBeUndefined();
  expect(await has(page, "ПРИЗ ЖДЁТ")).toBe(false);
});

test("a slow phone: the pieces are asked for side by side and once, and a chest opened before its own shows it as it comes", async ({ page }) => {
  // a sheet as the bot cuts it: its cells in a grid, here plain grey
  const body = await sharp({ create: { width: S.cell * S.cols, height: S.cell * Math.ceil(S.frames / S.cols), channels: 3, background: "#777" } }).webp().toBuffer();
  let pieces = 0, send = (): void => undefined;
  const slow = new Promise<void>((r) => (send = r));
  await page.route("**/next/peek/**", async (r) => {
    pieces++;
    await slow;
    await r.fulfill({ status: 200, contentType: "image/webp", body });
  });
  const plays = () => films(page, "peek");
  await toGift(page, { peeks: PIECES });
  await openChest(page, 0);
  await expect.poll(() => films(page, "peekCover")).toBe(1);
  expect([pieces, await plays()]).toEqual([3, 0]);
  send();
  await expect.poll(plays, { timeout: 20_000, message: "its piece" }).toBe(1);
  expect(await films(page, "peekCover")).toBe(0);
  await openChest(page, 1);
  await expect.poll(plays, { timeout: 20_000, message: "the piece of the next one" }).toBe(2);
  expect(pieces, "each of them once").toBe(3);
});

// the scenario's offer comes with the choice (webapp/api_room.py post_chest): on the way back the home shows its plate at once, though the state (mocked without an offer) is not asked again
const NEWBIE = { percent: 50, left: 86_400, scope: "video", video_stars: 80, videos_url: "" };
// (its line may come in pieces: joined)
const plate = async (page: Page) => {
  const all = (await texts(page)).filter((t) => /Скидка|покупк/.test(t.text) && !t.off).map((t) => t.text);
  return all.length > 1 ? [all[0], all.slice(1).join(" ")] : all;
};
for (const [name, button] of [["one is taken", null], ["all are taken", /^Забрать все$/], ["it is sold", /^Продать$/]] as const)
  test(`${name}: the newbie's discount plate is on the home right after the choice`, async ({ page }) => {
    await toGift(page, { offer: NEWBIE });
    expect(await plate(page)).toEqual([]);
    if (button) await tapText(page, button, 30_000);
    else await buyChest(page, 1);
    await tapText(page, /^К колесу$/, 30_000);
    await saleGone(page);
    await backHome(page);
    await home(page);
    // the home comes back with its camera keys: the plate shows once that return has played (slow on CI)
    await expect.poll(() => plate(page), { timeout: 20_000 }).toEqual(["Скидка −50%"]);
  });

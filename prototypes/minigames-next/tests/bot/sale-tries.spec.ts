// Too few tries at the chests: their shop, and the purchase goes on by itself once the paid tries show in the wallet.
// The server shows them late (the first read of the state after the payment is still the old one), as it does for real: the
// demo gives them at once and hid that the page asked the wallet once, too early, and gave the purchase up.
import { test, expect, type Page } from "@playwright/test";
import sharp from "sharp";
import { peekLook } from "../../src/design/parts/peek";
import { saleLook } from "../../src/design/parts/sale";
import { buyChest, openChest } from "./reelsPage";
import { BILL, INVOICE_URL, NO_TRIES, TEN, home, installTelegram, json, mockServer, openGame, playBody, spinOnce, stateBody, tapText, texts, toasts, watch, type InvoiceOutcome } from "./tg";

const SALE = { percent: 20, price: 3, unit: 2, state: "held", chest: null, bought: 0, taken: [], count: 3, peeks: ["", "", ""] };
const hook = <T,>(page: Page, name: string) => page.evaluate((n) => (window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook(n), name) as Promise<T | undefined>;
const bought = async (page: Page) => (await hook<{ bought: number }>(page, "sale"))?.bought;

/** The server with `had` tries; the shop adds ten to them, which the page reads from the second look on (`hold`: not yet). */
async function server(page: Page, invoice: InvoiceOutcome, method: "stars" | "cryptobot" = "stars") {
  const w = watch(page), at = { paid: false, looks: 0, hold: false, had: 1 };
  const state = (tries: number) => {
    const s = stateBody({ tries, sapper: true });
    s.tries.methods = [method];
    const tier = s.games[0].tiers[0];
    s.games[0].tiers = [{ ...tier, sectors: tier.sectors.map((x) => (x.index === 2 ? { ...x, videos: 0, discount: 20 } : x)) }];
    return s;
  };
  await installTelegram(page, { invoice });
  await mockServer(page, state(1));
  await page.route("**/api/state", (r) => json(r, state(at.paid && !at.hold && ++at.looks > 1 ? at.had + 10 : at.had)));
  await page.route("**/api/tries/buy", (r) => ((at.paid = invoice !== "cancelled"), json(r, { url: INVOICE_URL, id: BILL, method })));
  return { w, at };
}

/** The sale's rules on that server: a purchase it has no tries for is refused. */
async function saleServer(page: Page, invoice: InvoiceOutcome, method: "stars" | "cryptobot" = "stars") {
  const s = await server(page, invoice, method);
  let taken: number[] = [];
  await page.route("**/api/play", (r) => json(r, playBody({ videos: 0, discount: 20, coupon: false, held: false, cards: undefined, product_name: "", tries: s.at.had, sale: SALE })));
  await page.route("**/api/play/sale", (r) => {
    const { action, chest, chests } = r.request().postDataJSON() as { action: string; chest: number | null; chests?: number[] };
    if (action === "skip") return json(r, { ...SALE, state: "done", bought: taken.length, taken });
    const more = action === "one" ? [chest!] : action === "some" ? chests! : [0, 1, 2].filter((i) => !taken.includes(i)), tries = s.at.had + (s.at.paid ? 10 : 0);
    if (tries < SALE.unit * more.length) return json(r, NO_TRIES, 400);
    s.at.had -= SALE.unit * more.length;
    taken = [...taken, ...more].sort();
    return json(r, { ...SALE, state: taken.length === 3 ? "done" : "rest", chest, bought: taken.length, taken, tries: tries - SALE.unit * more.length });
  });
  return s;
}
const saleOpen = (page: Page) => expect.poll(async () => !!(await hook(page, "sale")), { timeout: 30_000 }).toBe(true);
async function toSale(page: Page, invoice: InvoiceOutcome, method: "stars" | "cryptobot" = "stars", had = 1) {
  const s = await saleServer(page, invoice, method);
  s.at.had = had;
  await openGame(page);
  await home(page);
  await spinOnce(page, () => s.w.count("/api/play") > 0);
  await tapText(page, /^Открыть сундуки$/, 60_000);
  await saleOpen(page);
  return s;
}
/** «Забрать все», the payment, and the sheet gone while the server still shows no tries: the chests wait. */
async function toWaiting(page: Page, invoice: InvoiceOutcome = "paid") {
  const s = await toSale(page, invoice);
  s.at.hold = true;
  await tapText(page, /^Забрать все$/);
  await tapText(page, TEN);
  await expect.poll(() => s.w.count("/api/tries/buy"), { timeout: 10_000 }).toBe(1);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "ПОПЫТКИ"), { timeout: 10_000 }).toBe(false);
  return s;
}
type SaleHook = { asking: boolean; looked: number[]; cross: { x: number; y: number }; chests: { x: number; y: number }[] };
const shows = async (page: Page, text: string) => (await texts(page)).some((t) => t.text === text);
const cross = async (page: Page) => {
  const c = (await hook<SaleHook>(page, "sale"))!.cross;
  await page.mouse.click(c.x, c.y);
};
/** the tries show at last: the wallet's next read has them */
async function release(page: Page, s: { w: ReturnType<typeof watch>; at: { hold: boolean; looks: number } }): Promise<void> {
  s.at.looks = 1;
  s.at.hold = false;
  const before = s.w.count("/api/state");
  await expect.poll(() => s.w.count("/api/state"), { timeout: 10_000 }).toBeGreaterThan(before);
  await page.waitForTimeout(500);
}
const asked = (w: ReturnType<typeof watch>) => w.of("/api/play/sale").map((h) => [h.body?.action, h.body?.chest]);

test("«Забрать все» with too few tries: paid, the three are bought with no second tap", async ({ page }) => {
  const { w } = await toSale(page, "paid");
  await tapText(page, /^Забрать все$/);
  await tapText(page, TEN);
  await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(3);
  expect(asked(w), "the refused request and the one after the tries").toEqual([["all", null], ["all", null]]);
});

test("one open chest with too few tries: paid, that very chest is bought", async ({ page }) => {
  const { w } = await toSale(page, "paid");
  await tapText(page, /^Забрать все$/);
  await expect.poll(() => w.count("/api/play/sale"), { timeout: 10_000 }).toBe(1);
  await page.waitForTimeout(800);
  await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
  await page.waitForTimeout(800);
  await openChest(page, 2);
  await tapText(page, /^Забрать это$/);
  await tapText(page, TEN);
  await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(1);
  expect(asked(w)).toEqual([["all", null], ["one", 2], ["one", 2]]);
});

// the offer's half hour ran out: the server answers 200, «done», with nothing bought by this tap
test("a purchase after the offer ran out: it says so, and the way on", async ({ page }) => {
  const { w } = await toSale(page, "paid");
  await page.route("**/api/play/sale", (r) => json(r, { ...SALE, state: "done", tries: 3 }));
  await tapText(page, /^Забрать все$/);
  await expect.poll(async () => (await toasts(page)).join(" ").replace(/\s+/g, " "), { timeout: 15_000 }).toContain("Предложение больше не действует");
  await tapText(page, /^К колесу$/);
  await expect.poll(async () => !!(await hook(page, "sale")), { timeout: 10_000 }).toBe(false);
  expect(w.of("/api/play/sale").map((h) => h.body?.action), "nothing left to give back").not.toContain("skip");
});

test("the payment is cancelled: nothing is asked again and the button works", async ({ page }) => {
  const { w } = await toSale(page, "cancelled");
  await tapText(page, /^Забрать все$/);
  await tapText(page, TEN);
  await expect.poll(() => w.count("/api/tries/buy"), { timeout: 10_000 }).toBe(1);
  await page.waitForTimeout(800);
  await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
  // measures that nothing is sent by itself: a fixed wait on purpose
  await page.waitForTimeout(2500);
  expect(w.count("/api/play/sale")).toBe(1);
  await tapText(page, /^Забрать все$/);
  await expect.poll(() => w.count("/api/play/sale"), { timeout: 10_000 }).toBe(2);
});

test("CryptoBot: tries that come later buy nothing by themselves", async ({ page }) => {
  const { w, at } = await toSale(page, "paid", "cryptobot");
  await tapText(page, /^Забрать все$/);
  await tapText(page, TEN);
  await expect.poll(() => w.count("/api/tries/buy"), { timeout: 10_000 }).toBe(1);
  await page.waitForTimeout(800);
  at.looks = 1;
  const before = w.count("/api/state");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => w.count("/api/state"), { timeout: 10_000 }).toBeGreaterThan(before);
  await page.waitForTimeout(1500);
  expect(w.count("/api/play/sale")).toBe(1);
  await tapText(page, /^Забрать все$/);
  await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(3);
});

test("«Забрать эти» after one chest with too few tries: paid, the two are bought", async ({ page }) => {
  const { w } = await toSale(page, "paid", "stars", 3);
  await buyChest(page, 0);
  await page.waitForTimeout(1000); // the button hears nothing for a moment after a purchase
  await tapText(page, /^Забрать эти$/);
  await tapText(page, TEN);
  await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(3);
  expect(asked(w)).toEqual([["one", 0], ["rest", null], ["rest", null]]);
});

test("closed while the tries are on their way: nothing is bought, the chests go back", async ({ page }) => {
  const s = await toWaiting(page);
  await cross(page);
  await tapText(page, /^Закрыть$/);
  await expect.poll(async () => !!(await hook(page, "sale")), { timeout: 10_000 }).toBe(false);
  await release(page, s);
  await page.waitForTimeout(1500);
  expect(asked(s.w)).toEqual([["all", null], ["skip", null]]);
});

test("the tries come while «точно закрыть?» is asked: nothing is bought under it; «ОСТАТЬСЯ», and the button works", async ({ page }) => {
  const s = await toWaiting(page);
  await cross(page);
  await expect.poll(async () => (await hook<SaleHook>(page, "sale"))?.asking).toBe(true);
  await release(page, s);
  expect(asked(s.w)).toEqual([["all", null]]);
  await tapText(page, /^Остаться$/);
  await tapText(page, /^Забрать все$/);
  await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(3);
  expect(asked(s.w)).toEqual([["all", null], ["all", null]]);
});

test("«ОСТАТЬСЯ» before the tries come: they come, and the three are bought by themselves", async ({ page }) => {
  const s = await toWaiting(page);
  await cross(page);
  await tapText(page, /^Остаться$/);
  await release(page, s);
  await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(3);
  expect(asked(s.w)).toEqual([["all", null], ["all", null]]);
});

test("«Скидка сгорит!»: Back and a tap beside the window both stay, the prices are where they were", async ({ page }) => {
  const { w } = await toSale(page, "paid", "stars", 3);
  await page.waitForTimeout(3000); // the prices have come in under the chests
  const asking = async () => (await hook<SaleHook>(page, "sale"))?.asking;
  for (const stay of [() => page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back()), () => page.mouse.click(20, 400)]) {
    await cross(page);
    await expect.poll(asking).toBe(true);
    await page.waitForTimeout(700); // the window has come in
    await stay();
    await expect.poll(asking).toBe(false);
    await page.waitForTimeout(700);
  }
  expect(asked(w), "nothing is given up").toEqual([]);
  await buyChest(page, 0);
});

/** so many quick taps where the button stands */
async function drum(page: Page, times: number): Promise<void> {
  const at = (await hook<{ buttons: { x: number; y: number }[] }>(page, "sale"))!.buttons[0];
  for (let i = 0; i < times; i++) await page.mouse.click(at.x, at.y, { delay: 20 });
}

test("a finger that goes on tapping buys what the button said, never the chests left", async ({ page }) => {
  const { w, at } = await toSale(page, "paid", "stars", 9);
  await openChest(page, 1);
  await expect.poll(() => shows(page, "Забрать это")).toBe(true);
  await page.waitForTimeout(800); // the button stands
  await drum(page, 8);
  await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(1);
  expect(w.of("/api/play/sale").map((h) => h.body)).toMatchObject([{ action: "one", chest: 1 }]);
  // two are left, he takes one: the button says the same words again
  await buyChest(page, 0);
  await drum(page, 3);
  await page.waitForTimeout(300);
  expect(w.of("/api/play/sale").map((h) => (h.body as { action: string }).action), "one at a time").toEqual(["one", "one"]);
  expect(at.had).toBe(9 - 2 * SALE.unit);
});

test("a tap before the button is there buys nothing", async ({ page }) => {
  // the page itself taps, in every frame until the button has come in: the two taps of the test came after that on a busy machine, and
  // bought all three (CI 2026-12-26)
  await page.addInitScript((seen) => {
    interface Node { label?: string; visible: boolean; alpha: number; children: Node[] }
    const w = window as unknown as { __early: number; __probe?: { stage(): Node; hook(n: string): { buttons: { x: number; y: number }[] } | undefined } };
    w.__early = 0;
    const find = (n: Node, is: (n: Node) => boolean): Node | undefined => (is(n) ? n : n.children.map((c) => find(c, is)).find(Boolean));
    const look = (): void => {
      const at = w.__probe?.hook("sale")?.buttons[0], cv = document.querySelector("canvas");
      if (at && cv) {
        const bar = find(w.__probe!.stage(), (n) => n.label === "saleBuy" && n.visible);
        if (!bar || bar.alpha >= seen) return;
        for (const [type, buttons] of [["pointerdown", 1], ["pointerup", 0]] as const)
          cv.dispatchEvent(new PointerEvent(type, { clientX: at.x, clientY: at.y, buttons, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true, bubbles: true }));
        w.__early++;
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, saleLook.motion.taps);
  const { w } = await toSale(page, "paid", "stars", 9);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __early: number }).__early), "taps before the button is seen").toBeGreaterThan(1);
  await page.waitForTimeout(300);
  expect(asked(w)).toEqual([]);
});

test("closed after one purchase, the chests left are given back", async ({ page }) => {
  const { w } = await toSale(page, "paid", "stars", 9);
  await buyChest(page, 2);
  await cross(page);
  await expect.poll(() => w.of("/api/play/sale").map((h) => (h.body as { action: string }).action), { timeout: 10_000 }).toEqual(["one", "skip"]);
  await expect.poll(async () => !!(await hook(page, "sale")), { timeout: 10_000 }).toBe(false);
});

test("Back closes the page once all is bought", async ({ page }) => {
  await toSale(page, "paid", "stars", 9);
  await tapText(page, /^Забрать все$/);
  await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(3);
  await page.waitForTimeout(3000); // the chests have opened
  await page.evaluate(() => history.back());
  await expect.poll(async () => !!(await hook(page, "sale")), { timeout: 10_000 }).toBe(false);
});

test("a tap opens a chest and another one shuts it: nothing is paid to look, and the button takes the open ones alone", async ({ page }) => {
  const { w, at } = await toSale(page, "paid", "stars", 9);
  await openChest(page, 0);
  await expect.poll(() => shows(page, "Забрать это")).toBe(true);
  const { x, y } = (await hook<SaleHook>(page, "sale"))!.chests[0];
  await page.mouse.click(x, y); // the chest itself, as its price
  await expect.poll(async () => (await hook<SaleHook>(page, "sale"))?.looked).toEqual([]);
  await expect.poll(() => shows(page, "Забрать все")).toBe(true);
  await openChest(page, 2);
  await openChest(page, 0);
  expect(asked(w), "only looked at").toEqual([]);
  await tapText(page, /^Забрать эти$/);
  await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(2);
  expect(w.of("/api/play/sale").map((h) => h.body)).toMatchObject([{ action: "some", chest: null, chests: [0, 2], price: SALE.unit }]);
  expect(at.had, "two are paid for, not three").toBe(9 - 2 * SALE.unit);
  await expect.poll(() => shows(page, "Забрать это"), { timeout: 20_000, message: "the last one is left" }).toBe(true);
});

test("the tries never come: no tap buys twice meanwhile, then the button works again", async ({ page }) => {
  const s = await toWaiting(page);
  await tapText(page, /^Забрать все$/);
  expect(s.w.count("/api/play/sale"), "a tap while the tries are waited for").toBe(1);
  // the watch reads the wallet 8 times over ~15 s
  await page.waitForTimeout(16_000);
  expect(s.w.count("/api/play/sale")).toBe(1);
  s.at.paid = false;
  await tapText(page, /^Забрать все$/);
  await expect.poll(() => s.w.count("/api/play/sale"), { timeout: 10_000 }).toBe(2);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "ПОПЫТКИ"), { timeout: 10_000 }).toBe(true);
});

for (const how of ["pending", "failed"] as const)
  test(`the invoice is «${how}» and is paid a moment later: the three are bought`, async ({ page }) => {
    const s = await toWaiting(page, how);
    await release(page, s);
    await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(3);
    expect(asked(s.w)).toEqual([["all", null], ["all", null]]);
  });

test("the invoice opened in the chat is paid later than the page waits: nothing is bought by itself, the button works", async ({ page }) => {
  const s = await toWaiting(page, "failed");
  await page.waitForTimeout(16_000);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await release(page, s);
  expect(s.w.count("/api/play/sale")).toBe(1);
  await tapText(page, /^Забрать все$/);
  await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(3);
});

test("the sale won in «Сапёр»: paid, the three are bought with no second tap", async ({ page }) => {
  const { w } = await saleServer(page, "paid");
  await page.route("**/api/play", (r) => json(r, playBody({ game_id: 3, tier_id: 3, sector: 2, params: { reveal: [2, 2, 2], bomb: false }, videos: 0, discount: 20, coupon: false, held: false, cards: undefined, product_name: "", tries: 1, sale: SALE })));
  await openGame(page);
  await home(page);
  await tapText(page, /^Сапёр$/);
  await tapText(page, /^Играть$/);
  type Hats = { busy: boolean; win: boolean; hats: { x: number; y: number; state: string }[] };
  const field = () => hook<Hats>(page, "sapper");
  await expect.poll(() => page.evaluate(() => (window as unknown as { __probe: { busy(): boolean } }).__probe.busy()), { timeout: 20_000 }).toBe(false);
  await page.waitForTimeout(1500);
  for (const i of [0, 4, 8]) {
    const h = (await field())!.hats[i];
    await page.mouse.click(h.x, h.y);
    await expect.poll(async () => ((f) => f.hats[i].state === "open" && (!f.busy || f.win))((await field())!), { timeout: 20_000 }).toBe(true);
  }
  await tapText(page, /^Открыть сундуки$/, 30_000);
  await saleOpen(page);
  await tapText(page, /^Забрать все$/);
  await tapText(page, TEN);
  await expect.poll(() => bought(page), { timeout: 20_000 }).toBe(3);
  expect(asked(w)).toEqual([["all", null], ["all", null]]);
});

/** The newbie's chests on that server with the first one opened: «ЗАБРАТЬ ВСЕ» offers the two others. */
async function toRest(page: Page, invoice: InvoiceOutcome) {
  const { w, at } = await server(page, invoice);
  const S = peekLook.sheet;
  const sheet = await sharp({ create: { width: S.cell * S.cols, height: S.cell * Math.ceil(S.frames / S.cols), channels: 3, background: "#777" } }).webp().toBuffer();
  await page.route("**/next/peek/**", (r) => r.fulfill({ status: 200, contentType: "image/webp", body: sheet }));
  const PEEKS = [1, 2, 3].map((n) => `/next/peek/piece-${n}.webp`);
  await page.route("**/api/plays/last", (r) => json(r, playBody({ videos: 1, product_name: "1 видео", cards: undefined, chests: { count: 3, price: 6, left: 840, peeks: PEEKS } })));
  await page.route("**/api/play/chest", (r) => {
    const { action, chest } = r.request().postDataJSON() as { action: string; chest: number | null };
    if (action === "one") return json(r, { outcome: "one", chest, keys: 0, stars_balance: 30, tries: 1, rest: "held" });
    return at.paid ? json(r, { outcome: "one", chest: 0, keys: 0, stars_balance: 30, tries: 5, rest: "taken" }) : json(r, NO_TRIES, 400);
  });
  await openGame(page);
  await home(page);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "Открыть все"), { timeout: 40_000 }).toBe(true);
  await page.waitForTimeout(1500);
  const first = (await hook<{ chests: { x: number; y: number }[] }>(page, "trio"))!.chests[0];
  await page.mouse.click(first.x, first.y);
  await tapText(page, /^Забрать все$/, 30_000);
  return { w, at, asked: () => w.of("/api/play/chest").map((h) => h.body?.action) };
}

test("the newbie's two other chests with too few tries: paid, they are bought with no second tap", async ({ page }) => {
  const { asked } = await toRest(page, "paid");
  await tapText(page, TEN);
  await expect.poll(asked, { timeout: 20_000 }).toEqual(["one", "rest", "rest"]);
});

/** The invoice opened in the chat was not paid while the page waited, its button was tapped again and that shop closed: the
 *  first payment, watched again since the player is back, comes now. */
async function earlierPayment(page: Page, s: { w: ReturnType<typeof watch>; at: { paid: boolean; hold: boolean; looks: number } }, button: RegExp): Promise<void> {
  // the page reads the wallet 8 times in 14.8 s and the answers' own time (services/game/sync.ts watchWallet); its button waits dim till then
  await page.waitForTimeout(18_000);
  s.at.paid = false;
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await tapText(page, button);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "ПОПЫТКИ"), { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(800);
  await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
  await page.waitForTimeout(600);
  s.at.paid = true;
  await release(page, s);
  // measures that nothing is sent by itself: a fixed wait on purpose
  await page.waitForTimeout(1500);
}

test("the sale: an earlier payment comes after the next shop was closed unpaid, and buys nothing by itself", async ({ page }) => {
  const s = await toWaiting(page, "failed");
  await earlierPayment(page, s, /^Забрать все$/);
  expect(asked(s.w)).toEqual([["all", null], ["all", null]]);
});

test("the newbie's two others: an earlier payment comes after the next shop was closed unpaid, and buys nothing by itself", async ({ page }) => {
  const s = await toRest(page, "failed");
  s.at.hold = true;
  await tapText(page, TEN);
  await earlierPayment(page, s, /^Забрать все$/);
  expect(s.asked()).toEqual(["one", "rest", "rest"]);
});

/** The newbie's chests on a server that refuses «ОТКРЫТЬ ВСЕ» once, for a page that counts enough tries. */
async function toAll(page: Page, stateStatus: number) {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ tries: 10 }));
  await page.route("**/api/plays/last", (r) => json(r, playBody({ videos: 1, product_name: "1 видео", cards: undefined, chests: { count: 3, price: 6, left: 840 } })));
  let asks = 0;
  await page.route("**/api/play/chest", async (r) => {
    if (++asks === 1) return json(r, NO_TRIES, 400);
    await new Promise((done) => setTimeout(done, 300));
    return json(r, { outcome: "all", chest: null, keys: 0, stars_balance: 30, tries: 4, rest: null });
  });
  await page.route("**/api/tries/buy", (r) => json(r, { url: INVOICE_URL, id: BILL, method: "stars" }));
  await openGame(page);
  await home(page);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "Открыть все"), { timeout: 40_000 }).toBe(true);
  await page.route("**/api/state", (r) => json(r, stateBody({ tries: 10 }), stateStatus));
  await tapText(page, /^Открыть все$/);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "ПОПЫТКИ"), { timeout: 10_000 }).toBe(true);
  return w;
}

test("«ОТКРЫТЬ ВСЕ»: the tries came with the refusal, the shop is closed unpaid: nothing is bought by itself", async ({ page }) => {
  const w = await toAll(page, 200);
  await page.waitForTimeout(800);
  await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
  await page.waitForTimeout(2500);
  expect(w.count("/api/play/chest")).toBe(1);
});

test("«ОТКРЫТЬ ВСЕ»: paid while the page counts enough tries, and the three are asked for once", async ({ page }) => {
  const w = await toAll(page, 502);
  await tapText(page, TEN);
  await expect.poll(() => w.count("/api/play/chest"), { timeout: 10_000 }).toBeGreaterThan(1);
  await page.waitForTimeout(2500);
  expect(w.count("/api/play/chest"), "the refused request and the one after the payment").toBe(2);
});

/** «ОТКРЫТЬ ВСЕ» of the newbie's chests, paid, and the sheet gone while the server still shows no tries. */
async function toAllWaiting(page: Page) {
  const { w, at } = await server(page, "paid");
  at.hold = true;
  await page.route("**/api/plays/last", (r) => json(r, playBody({ videos: 1, product_name: "1 видео", cards: undefined, chests: { count: 3, price: 6, left: 840 } })));
  await page.route("**/api/play/chest", (r) => {
    const { action, chest } = r.request().postDataJSON() as { action: string; chest: number | null };
    if (action === "one") return json(r, { outcome: "one", chest, keys: 0, stars_balance: 30, tries: 1, rest: null });
    return at.paid && !at.hold ? json(r, { outcome: "all", chest: null, keys: 0, stars_balance: 30, tries: 5, rest: null }) : json(r, NO_TRIES, 400);
  });
  await openGame(page);
  await home(page);
  const shows = async (word: string) => (await texts(page)).some((t) => t.text === word);
  await expect.poll(() => shows("Открыть все"), { timeout: 40_000 }).toBe(true);
  await page.waitForTimeout(1500);
  await tapText(page, /^Открыть все$/);
  await tapText(page, TEN);
  await expect.poll(() => w.count("/api/tries/buy"), { timeout: 10_000 }).toBe(1);
  await expect.poll(() => shows("ПОПЫТКИ"), { timeout: 10_000 }).toBe(false);
  await page.waitForTimeout(600);
  return { w, at, shows, asked: () => w.of("/api/play/chest").map((h) => h.body?.action) };
}

test("«ОТКРЫТЬ ВСЕ»: tapped again while the paid tries are on their way: no second shop, the three are bought once", async ({ page }) => {
  const s = await toAllWaiting(page);
  await tapText(page, /^Открыть все$/);
  await page.waitForTimeout(1500);
  expect(await s.shows("ПОПЫТКИ"), "no second shop").toBe(false);
  expect(s.asked()).toEqual(["all"]);
  await release(page, s);
  await expect.poll(s.asked, { timeout: 20_000 }).toEqual(["all", "all"]);
  await page.waitForTimeout(2500);
  expect(s.asked()).toEqual(["all", "all"]);
});

test("«ОТКРЫТЬ ВСЕ»: one chest picked while the paid tries are on their way: the three are not bought after it", async ({ page }) => {
  const s = await toAllWaiting(page), errs: string[] = [];
  page.on("pageerror", (e) => errs.push(String(e)));
  const first = (await hook<{ chests: { x: number; y: number }[] }>(page, "trio"))!.chests[0];
  await page.mouse.click(first.x, first.y);
  await expect.poll(s.asked, { timeout: 10_000 }).toEqual(["all", "one"]);
  await release(page, s);
  await page.waitForTimeout(3000);
  expect(s.asked()).toEqual(["all", "one"]);
  expect(errs).toEqual([]);
});

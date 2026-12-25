// The player leaves in the middle: Back while the server still answers, or while the wheel turns. The answer that comes after
// it acts on nothing that is gone (no sheet over another screen, no error), and the room holds Back until its spin is over, as
// the wheel does. The chests also believe the server when the tries were spent on another device.
import { test, expect, type Page } from "@playwright/test";
import sharp from "sharp";
import { peekLook } from "../../src/design/parts/peek";
import { allFrames, BILL, INVOICE_URL, NO_TRIES, TEN, errors, go, home, installTelegram, json, mockServer, openGame, playBody, roomSpinBody, spinOnce, stateBody, tapText, texts, tgCalls, toasts, watch, withdrawBody } from "./tg";

type Probe = { hook(n: string): unknown; back(): void; depth(): number; busy(): boolean };
type Spot = { x: number; y: number };
const hook = <T,>(page: Page, name: string) => page.evaluate((n) => (window as unknown as { __probe: Probe }).__probe.hook(n), name) as Promise<T | undefined>;
const back = (page: Page) => page.evaluate(() => (window as unknown as { __probe: Probe }).__probe.back());
const depth = (page: Page) => page.evaluate(() => (window as unknown as { __probe: Probe }).__probe.depth());
const has = async (page: Page, word: string) => (await texts(page)).some((t) => t.text.replace(/\s+/g, " ") === word && !t.off);

/** the middle of the arrow that leads back, on the screen that stands */
const arrow = (page: Page) => page.evaluate(() => {
  interface Node { label?: string; children?: Node[]; visible: boolean; getBounds(): Spot & { width: number; height: number } }
  const find = (n: Node): Node | null => (!n.visible ? null : n.label === "back" ? n : (n.children ?? []).reduce<Node | null>((got, c) => got ?? find(c), null));
  const b = find((window as unknown as { __probe: { stage(): Node } }).__probe.stage())!.getBounds();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
});

/** An answer kept back until `send`: the test leaves the screen before it. */
function late() {
  let send!: () => void;
  const sent = new Promise<void>((r) => (send = r));
  return { sent, send };
}
/** the late answer has come and its work is done: measures that nothing follows, a fixed wait on purpose */
const quiet = (page: Page) => page.waitForTimeout(2500);

async function toTrio(page: Page, tries = 2, peeks?: string[]) {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ tries }));
  await page.route("**/api/plays/last", (r) => json(r, playBody({ videos: 1, product_name: "1 видео", cards: undefined, chests: { count: 3, price: 6, left: 840, peeks } })));
  await openGame(page);
  await home(page);
  await expect.poll(() => has(page, "Открыть все"), { timeout: 40_000 }).toBe(true);
  await page.waitForTimeout(1500);
  return w;
}
const tapChest = async (page: Page) => {
  const c = (await hook<{ chests: Spot[] }>(page, "trio"))!.chests[0];
  await page.mouse.click(c.x, c.y);
};
const trioGone = (page: Page) => expect.poll(async () => !!(await hook(page, "trio")), { timeout: 10_000 }).toBe(false);

test("the newbie's chests: Back before a chest's answer, and the answer opens nothing and says nothing", async ({ page }) => {
  const errs = errors(page), answer = late();
  const w = await toTrio(page);
  await page.route("**/api/play/chest", async (r) => (await answer.sent, json(r, { outcome: "one", chest: 0, keys: 0, stars_balance: 30, rest: null })));
  await tapChest(page);
  await expect.poll(() => w.count("/api/play/chest")).toBe(1);
  await back(page);
  await trioGone(page);
  answer.send();
  await quiet(page);
  expect(await toasts(page)).toEqual([]);
  expect(errs).toEqual([]);
});

test("the newbie's chests: Back before «ОТКРЫТЬ ВСЕ» is refused, and no shop comes over the wheel", async ({ page }) => {
  const answer = late();
  const w = await toTrio(page);
  await page.route("**/api/play/chest", async (r) => (await answer.sent, json(r, NO_TRIES, 400)));
  await tapText(page, /^Открыть все$/);
  await expect.poll(() => w.count("/api/play/chest")).toBe(1);
  await back(page);
  await trioGone(page);
  answer.send();
  await quiet(page);
  expect(await has(page, "ПОПЫТКИ")).toBe(false);
});

for (const [name, body, status] of [["taken", { outcome: "one", chest: 0, keys: 0, stars_balance: 30, tries: 4, rest: "taken" }, 200], ["refused", NO_TRIES, 400]] as const)
  test(`the newbie's two others: Back before «ЗАБРАТЬ ВСЕ» is ${name}, and nothing follows`, async ({ page }) => {
    const S = peekLook.sheet, answer = late(), errs = errors(page);
    const sheet = await sharp({ create: { width: S.cell * S.cols, height: S.cell * Math.ceil(S.frames / S.cols), channels: 3, background: "#777" } }).webp().toBuffer();
    await page.route("**/next/peek/**", (r) => r.fulfill({ status: 200, contentType: "image/webp", body: sheet }));
    const w = await toTrio(page, 10, [1, 2, 3].map((n) => `/next/peek/piece-${n}.webp`));
    await page.route("**/api/play/chest", async (r) => {
      const { action } = r.request().postDataJSON() as { action: string };
      if (action === "one") return json(r, { outcome: "one", chest: 0, keys: 0, stars_balance: 30, tries: 10, rest: "held" });
      if (action === "skip") return json(r, { outcome: "one", chest: 0, keys: 0, stars_balance: 30, tries: 10, rest: "gone" });
      await answer.sent;
      return json(r, body, status);
    });
    await tapChest(page);
    await tapText(page, /^Забрать все$/, 30_000);
    await expect.poll(() => w.of("/api/play/chest").map((h) => h.body?.action)).toEqual(["one", "rest"]);
    await back(page);
    await trioGone(page);
    answer.send();
    await quiet(page);
    expect(await has(page, "ПОПЫТКИ")).toBe(false);
    expect(await toasts(page)).toEqual([]);
    // the browser's own line about the 400 is not the game's
    expect(errs.filter((e) => !/400/.test(e))).toEqual([]);
  });

/** Closes the shop of tries and waits: how many times the purchase was asked for by then. */
async function closeShop(page: Page): Promise<void> {
  await expect.poll(() => has(page, "ПОПЫТКИ"), { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(800);
  await back(page);
  await quiet(page);
}

test("the newbie's chests, the tries spent on another device: the closed shop does not come back", async ({ page }) => {
  const w = await toTrio(page, 10);
  await page.route("**/api/state", (r) => json(r, stateBody({ tries: 0 })));
  await page.route("**/api/play/chest", (r) => json(r, NO_TRIES, 400));
  await tapText(page, /^Открыть все$/);
  await closeShop(page);
  expect(w.count("/api/play/chest")).toBe(1);
  expect(await has(page, "ПОПЫТКИ")).toBe(false);
});

test("the sale's chests, the tries spent on another device: the closed shop does not come back", async ({ page }) => {
  const w = watch(page);
  const state = (tries: number) => {
    const s = stateBody({ tries }), tier = s.games[0].tiers[0];
    s.games[0].tiers = [{ ...tier, sectors: tier.sectors.map((x) => (x.index === 2 ? { ...x, videos: 0, discount: 20 } : x)) }];
    return s;
  };
  const sale = { percent: 20, price: 3, unit: 2, state: "held", chest: null, bought: 0, taken: [], count: 3, peeks: ["", "", ""] };
  await installTelegram(page);
  await mockServer(page, state(10));
  await page.route("**/api/play", (r) => json(r, playBody({ videos: 0, discount: 20, coupon: false, held: false, cards: undefined, product_name: "", tries: 10, sale })));
  await page.route("**/api/play/sale", (r) => json(r, NO_TRIES, 400));
  await openGame(page);
  await home(page);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await tapText(page, /^Открыть сундуки$/, 60_000);
  await expect.poll(() => has(page, "ВЗЯТЬ ВСЕ"), { timeout: 60_000 }).toBe(true);
  await page.waitForTimeout(3000);
  await page.route("**/api/state", (r) => json(r, state(0)));
  await tapText(page, /^ВЗЯТЬ ВСЕ$/);
  await tapText(page, /^Купить попытки$/);
  await closeShop(page);
  expect(w.count("/api/play/sale")).toBe(1);
  expect(await has(page, "ПОПЫТКИ")).toBe(false);
});

test("the room: Back waits for the spin to end; its window closes with Back, and the next Back goes home", async ({ page }) => {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ keys: 2 }));
  await page.route("**/api/room/spin", (r) => json(r, { ...roomSpinBody, keys: 1 }));
  await openGame(page);
  await home(page);
  await go(page, "room");
  await page.waitForTimeout(2500);
  const hub = (await hook<Spot>(page, "roomHub"))!;
  await page.mouse.click(hub.x, hub.y);
  await expect.poll(() => w.count("/api/room/spin"), { timeout: 10_000 }).toBe(1);
  await page.waitForTimeout(1500);
  await back(page);
  // the browser's own Back is held too
  await page.goBack().catch(() => undefined);
  await page.waitForTimeout(1500);
  expect(await depth(page), "still in the room").toBe(2);
  await expect.poll(() => depth(page), { timeout: 40_000, message: "the win window" }).toBe(3);
  await page.waitForTimeout(1500);
  await back(page);
  await expect.poll(() => depth(page)).toBe(2);
  // the wheel settles back, then the room lets go
  await expect.poll(async () => (await back(page), depth(page)), { timeout: 10_000 }).toBe(1);
  await expect.poll(() => has(page, "Сапёр"), { timeout: 20_000 }).toBe(true);
  await quiet(page);
  expect(await depth(page), "nothing of the room is left over the home").toBe(1);
});

test("the room: a second tap on the arrow, while the way home covers the screen, does not reach the home's profile under it", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page, stateBody({ keys: 2 }));
  await openGame(page);
  await home(page);
  // the way home covers the screen once the portal is in, and it is taken in on the home alone, before the room's door is there. A player
  // enters by that door; gone past it, a slow machine came home by the shared change, whose new screen rightly takes a tap (CI 2026-12-26)
  await expect.poll(async () => (await hook<{ locked: boolean }>(page, "homeSlide"))?.locked, { timeout: 60_000, message: "the room's door" }).toBe(false);
  await go(page, "room");
  await page.waitForTimeout(2500);
  const at = await arrow(page);
  // the home is put in at once, unseen: these fall on it. The page itself taps, for as long as the change goes on: six taps of the test
  // came after it on a busy machine, and the last did open the profile
  const taps = page.evaluate(({ x, y }) => new Promise<void>((done) => {
    const probe = (window as unknown as { __probe: Probe }).__probe, cv = document.querySelector("canvas")!;
    let n = 0;
    const next = () => {
      if (n && !probe.busy()) return done();
      if (probe.busy()) {
        n++;
        for (const [type, buttons] of [["pointerdown", 1], ["pointerup", 0]] as const)
          cv.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, buttons, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true, bubbles: true }));
      }
      setTimeout(next, 50);
    };
    next();
  }), at);
  await page.mouse.click(at.x, at.y);
  await taps; // it ends only after one at least; some fifty here, but a machine busy with the other games had time for two (CI 2026-12-25)
  await expect.poll(() => has(page, "Сапёр"), { timeout: 20_000 }).toBe(true);
  await quiet(page);
  expect(await depth(page), "he is at home").toBe(1);
  // and the home answers again
  await page.mouse.click(at.x, at.y);
  await expect.poll(() => depth(page), { timeout: 10_000, message: "the profile" }).toBe(2);
});

test("«ВЫВЕСТИ» and Back before the answer: the stars are taken out once, no error", async ({ page }) => {
  const errs = errors(page), w = watch(page), answer = late();
  await installTelegram(page);
  await page.route("**/api/withdraw/seen", (r) => json(r, { ok: true }));
  await mockServer(page, stateBody({ stars: 600, withdraw: { ...withdrawBody({ state: "ready", available: 600 }), ask: true } }));
  await page.route("**/api/withdraw", async (r) => (await answer.sent, json(r, { amount: 600, stars_balance: 0, withdraw: withdrawBody() })));
  await openGame(page);
  await home(page);
  await tapText(page, /^Вывести 600/, 30_000);
  await expect.poll(() => w.count("/api/withdraw")).toBe(1);
  await back(page);
  await page.waitForTimeout(1000);
  answer.send();
  await quiet(page);
  // (an answer that a busy machine holds back for ten seconds is asked for again under the same number: the server takes it for one)
  expect(new Set(w.of("/api/withdraw").map((h) => h.body?.request_id)).size, "one withdrawal").toBe(1);
  expect(errs).toEqual([]);
});

test("a purchase refused after the shop was closed: no error", async ({ page }) => {
  const errs = errors(page), w = watch(page), answer = late();
  await toTrio(page);
  await page.route("**/api/play/chest", (r) => json(r, NO_TRIES, 400));
  await page.route("**/api/tries/buy", async (r) => (await answer.sent, json(r, { error: "notice", message: "Попробуйте позже." }, 400)));
  await tapText(page, /^Открыть все$/);
  await tapText(page, TEN);
  await expect.poll(() => w.count("/api/tries/buy"), { timeout: 10_000 }).toBe(1);
  await back(page);
  await page.waitForTimeout(1000);
  answer.send();
  await quiet(page);
  expect(errs).toEqual([]);
});

test("the shop closed before its invoice came: no invoice opens over the chests", async ({ page }) => {
  const w = await toTrio(page), answer = late();
  await page.route("**/api/play/chest", (r) => json(r, NO_TRIES, 400));
  await page.route("**/api/tries/buy", async (r) => (await answer.sent, json(r, { url: INVOICE_URL, id: BILL, method: "stars" })));
  await tapText(page, /^Открыть все$/);
  await tapText(page, TEN);
  await expect.poll(() => w.count("/api/tries/buy"), { timeout: 10_000 }).toBe(1);
  await back(page);
  await page.waitForTimeout(1000);
  answer.send();
  await quiet(page);
  expect((await tgCalls(page)).filter(([name]) => name === "openInvoice")).toEqual([]);
});

test("the shop closed over the home before its invoice came: no invoice opens", async ({ page }) => {
  const w = watch(page), answer = late();
  await installTelegram(page);
  await mockServer(page);
  await page.route("**/api/tries/buy", async (r) => (await answer.sent, json(r, { url: INVOICE_URL, id: BILL, method: "stars" })));
  await openGame(page);
  await home(page);
  await page.mouse.click(367, 37);
  await tapText(page, TEN);
  await expect.poll(() => w.count("/api/tries/buy"), { timeout: 10_000 }).toBe(1);
  await back(page);
  await page.waitForTimeout(1000);
  answer.send();
  await quiet(page);
  expect((await tgCalls(page)).filter(([name]) => name === "openInvoice")).toEqual([]);
});

test("the shop, paid, falls in full light, not greyed out", async ({ page }) => {
  await allFrames(page);
  await toTrio(page);
  await page.route("**/api/play/chest", (r) => json(r, NO_TRIES, 400));
  await page.route("**/api/tries/buy", (r) => json(r, { url: INVOICE_URL, id: BILL, method: "stars" }));
  await tapText(page, /^Открыть все$/);
  await expect.poll(() => has(page, "ПОПЫТКИ"), { timeout: 10_000 }).toBe(true);
  // every light the sheet's lines are given, and the one they go with. Not frame by frame: a busy machine draws none while the server
  // answers, nor any of a fall this short
  await page.evaluate(() => {
    type Node = { label?: string; alpha: number; children?: Node[]; destroy(...a: unknown[]): void };
    const w = window as unknown as { __probe: { stage(): Node }; __light: number[] };
    const find = (c: Node): Node | undefined => (c.label === "sheetContent" ? c : c.children?.map(find).find(Boolean));
    const content = find(w.__probe.stage())!, light: number[] = (w.__light = [content.alpha]);
    let proto = content as object;
    while (!Object.hasOwn(proto, "alpha")) proto = Object.getPrototypeOf(proto) as object;
    const { get, set } = Object.getOwnPropertyDescriptor(proto, "alpha")!;
    Object.defineProperty(content, "alpha", { configurable: true, get, set: (a: number) => (light.push(a), set!.call(content, a)) });
    const go = content.destroy;
    content.destroy = (...a) => (light.push(content.alpha), go.apply(content, a));
  });
  await tapText(page, TEN);
  await expect.poll(() => has(page, "ПОПЫТКИ"), { timeout: 10_000 }).toBe(false);
  const light = await page.evaluate(() => (window as unknown as { __light: number[] }).__light);
  expect(Math.min(...light), "greyed while the server and the invoice answer").toBeLessThan(1);
  expect(light.at(-1)).toBe(1);
});

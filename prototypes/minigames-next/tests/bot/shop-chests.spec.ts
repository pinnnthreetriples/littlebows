// The shop of tries opened by the chests that ask for more tries than there are: the smallest pack that covers them is marked, the
// player's own stars of the game pay for it as money does (the purchase goes on by itself), a pack too small says how many are still
// missing, and another price of the server's leaves the chests standing.
import { test, expect, type Page } from "@playwright/test";
import { LEFT, OWN, SURE } from "./shop";
import { NO_TRIES, home, installTelegram, json, mockServer, openGame, playBody, settle, spinOnce, stateBody, tapText, texts, watch } from "./tg";

const PRICE = 6, UNIT = 2, SALE = { percent: 20, price: 3, unit: UNIT, state: "held", chest: null, bought: 0, taken: [] as number[], count: 3, peeks: ["", "", ""] };
const CHANGED = { error: "price_changed", message: "Цена изменилась. Проверь новую цену и нажми ещё раз." };
type Node = { label?: string; text?: string; children?: Node[] };
const probe = <T,>(page: Page, name: string) => page.evaluate((n) => (window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook(n), name) as Promise<T | undefined>;
const seen = async (page: Page, re: RegExp) => (await texts(page)).some((t) => !t.off && re.test(t.text.replace(/\s+/g, " ").trim()));
const comes = (page: Page, re: RegExp) => expect.poll(() => seen(page, re), { timeout: 30_000, message: `${re} on the screen` }).toBe(true);
const pack = (n: number) => new RegExp(`^×\\s?${n}$`);
/** the packs that stand in the light */
const marked = (page: Page) => page.evaluate(() => {
  const words = (n: Node): string[] => [...(typeof n.text === "string" ? [n.text] : []), ...(n.children ?? []).flatMap(words)];
  const lit = (n: Node): Node[] => ((n.children ?? []).some((k) => k.label === "marked") ? [n] : (n.children ?? []).flatMap(lit));
  return lit((window as unknown as { __probe: { stage(): Node } }).__probe.stage()).map((c) => words(c).find((t) => t.startsWith("×"))?.replace(/\s/g, ""));
});

/** A server with one try and `play` stars to play with, where a pack bought with them brings its tries at once. */
async function server(page: Page, play: number) {
  const w = watch(page), state = stateBody({ tries: 1, free: false, wallet: { play, out: 0 }, account: true });
  const tier = state.games[0].tiers[0];
  state.games[0].tiers = [{ ...tier, sectors: tier.sectors.map((x) => (x.index === 2 ? { ...x, videos: 0, discount: 20 } : x)) }];
  await installTelegram(page);
  await mockServer(page, state);
  await page.route("**/api/tries/buy", (r) => {
    const { count, method, price } = r.request().postDataJSON() as { count: number; method: string; price: number };
    expect(method).toBe("wallet");
    state.wallet.play -= price;
    state.stars -= price;
    state.tries.balance += count;
    return json(r, { url: "", method });
  });
  return { w, state };
}
const buyOwn = async (page: Page, n: number) => {
  await tapText(page, pack(n));
  await comes(page, OWN);
  await settle(page);
  await tapText(page, OWN);
  await comes(page, LEFT);
  await settle(page);
  await tapText(page, SURE);
};

const ALL = { outcome: "one", chest: 0, keys: 0, tries: 0, rest: "taken", taken: [0, 1, 2] };
/** the three chests of a win, waiting for the choice; `answer`: what the server says to «Забрать все» */
async function win(page: Page, play: number, answer?: (action: string) => { body: unknown; status: number } | null) {
  const { w, state } = await server(page, play);
  await page.route("**/api/plays/last", (r) => json(r, playBody({ videos: 1, product_name: "1 видео", cards: undefined, tries: 1, chests: { count: 3, price: PRICE, left: 840 } })));
  await page.route("**/api/play/chest", (r) => {
    const said = answer?.((r.request().postDataJSON() as { action: string }).action);
    if (said) return json(r, said.body, said.status);
    if (state.tries.balance < PRICE) return json(r, NO_TRIES, 400);
    state.tries.balance -= PRICE;
    return json(r, { ...ALL, tries: state.tries.balance });
  });
  await openGame(page);
  await home(page);
  await comes(page, /^Забрать все$/);
  await page.waitForTimeout(1500);
  await tapText(page, /^Забрать все$/);
  return { w, state, bought: async () => (await probe<{ bought: number }>(page, "sale"))?.bought };
}

test("the chests of a won video, five tries short: the pack of 5 is marked, and paid with the player's own stars the three are taken by themselves", async ({ page }) => {
  const { w, state, bought } = await win(page, 230);
  await comes(page, pack(100));
  await settle(page);
  expect(await marked(page)).toEqual(["×5"]);
  await buyOwn(page, 5);
  await expect.poll(bought, { timeout: 20_000 }).toBe(3);
  expect(w.count("/api/tries/buy")).toBe(1);
  expect(w.count("/api/play/chest"), "the refused request and the one after the tries").toBe(2);
  expect(state.tries.balance).toBe(0);
  expect(state.wallet.play).toBe(230 - 115);
});

test("the chests of a won video, a pack too small is bought: it says how many are still missing, the chests stand", async ({ page }) => {
  const { w, bought } = await win(page, 230);
  await comes(page, pack(100));
  await settle(page);
  await buyOwn(page, 1);
  await comes(page, /^Не хватает 4 попыток$/);
  await page.waitForTimeout(1500);
  expect(w.count("/api/play/chest"), "nothing is asked for again").toBe(1);
  expect(await bought()).toBe(0);
  await tapText(page, /^Забрать все$/);
  await expect.poll(() => w.count("/api/play/chest"), { timeout: 10_000 }).toBe(2);
});

// (what is not free costs another price now: the free one of those he wanted is his, the others are not taken for a price he has not seen)
test("the chests of a won video, the owner has changed the price: the free one is his, for the others it is said", async ({ page }) => {
  const FREE = { ...ALL, rest: "held", taken: [0], tries: 9 };
  const { w, bought } = await win(page, 0, (action) => (action === "one" ? { body: FREE, status: 200 } : { body: CHANGED, status: 409 }));
  await expect.poll(bought, { timeout: 20_000 }).toBe(1);
  await page.waitForTimeout(1500); // the button hears nothing for a moment after a purchase
  await tapText(page, /^Забрать эти$/);
  await comes(page, /Цена изменилась/);
  expect(await bought()).toBe(1);
  expect(w.of("/api/play/chest").map((h) => [h.body?.action, h.body?.price])).toEqual([["some", 6], ["one", undefined], ["some", 6]]);
});

/** the chests of a «Скидка» sector; `answer`: what the server says to a purchase */
async function sale(page: Page, play: number, answer?: () => { body: unknown; status: number } | null) {
  const { w, state } = await server(page, play);
  state.tries.balance = 2; // one is spent by the play
  await page.route("**/api/play", (r) => {
    state.tries.balance = 1;
    return json(r, playBody({ videos: 0, discount: 20, coupon: false, held: false, cards: undefined, product_name: "", tries: 1, sale: SALE }));
  });
  await page.route("**/api/play/sale", (r) => {
    const said = answer?.();
    if (said) return json(r, said.body, said.status);
    if (state.tries.balance < 3 * UNIT) return json(r, NO_TRIES, 400);
    state.tries.balance -= 3 * UNIT;
    return json(r, { ...SALE, state: "done", bought: 3, taken: [0, 1, 2], tries: state.tries.balance });
  });
  await openGame(page);
  await home(page);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await tapText(page, /^Открыть сундуки$/, 60_000);
  await tapText(page, /^Забрать все$/, 60_000);
  return { w, state, bought: async () => (await probe<{ bought: number }>(page, "sale"))?.bought };
}

test("the chests of a discount, five tries short: the pack of 5 is marked, and paid with the player's own stars the three are bought", async ({ page }) => {
  const { w, state, bought } = await sale(page, 230);
  await comes(page, pack(100));
  await settle(page);
  expect(await marked(page)).toEqual(["×5"]);
  await buyOwn(page, 5);
  await expect.poll(bought, { timeout: 20_000 }).toBe(3);
  expect(w.count("/api/play/sale")).toBe(2);
  expect(state.tries.balance).toBe(0);
});

test("the chests of a discount, the owner has changed the price: it is said, and the discount still stands", async ({ page }) => {
  let changed = true;
  const { w, bought } = await sale(page, 0, () => (changed ? { body: CHANGED, status: 409 } : { body: { ...SALE, state: "done", bought: 3, taken: [0, 1, 2], tries: 0 }, status: 200 }));
  await comes(page, /Цена изменилась/);
  expect(await bought()).toBe(0);
  changed = false;
  await tapText(page, /^Забрать все$/);
  await expect.poll(bought, { timeout: 20_000 }).toBe(3);
  expect(w.count("/api/play/sale")).toBe(2);
});

test("the shop opened by the tickets marks nothing", async ({ page }) => {
  await server(page, 0);
  await openGame(page);
  await home(page);
  await page.mouse.click(367, 37);
  await comes(page, pack(100));
  await settle(page);
  expect(await marked(page)).toEqual([]);
});

// «Сапёр» against the server (services/games/sapper.py): the tile opens only when the state has the game, the hats show what
// the play said in its order, a lost answer is asked again with the same request_id, a deck left half-way opens at the home.
import { test, expect, type Page } from "@playwright/test";
import { TOO_OFTEN, errors, home, installTelegram, json, mockServer, openGame, playBody, stateBody, stillness, tapText, texts, toasts, watch } from "./tg";

interface State { busy: boolean; playing: boolean; win: boolean; hats: { x: number; y: number; state: string }[] }
const state = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): State | undefined } }).__probe.hook("sapper"));
async function start(page: Page): Promise<ReturnType<typeof watch>> {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ sapper: true }));
  return w;
}
async function enter(page: Page): Promise<void> {
  await openGame(page);
  await home(page);
  await tapText(page, /^Сапёр$/);
  await expect.poll(async () => !!(await state(page)), { timeout: 20_000 }).toBe(true);
  // «КАК ИГРАТЬ» opens on every entry (owner 2026-12-21): its «ИГРАТЬ» gives the field back
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "КАК ИГРАТЬ"), { timeout: 20_000 }).toBe(true);
  await tapText(page, /^Играть$/);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "КАК ИГРАТЬ"), { timeout: 10_000 }).toBe(false);
  // a hat takes a tap only once the way in is over (scenes/sapper.ts `can`: no scene change under way); it plays on the
  // frames, and a runner whose drawing lags (CI's software GL right after the start) holds it for seconds
  await expect.poll(() => page.evaluate(() => (window as unknown as { __probe: { busy(): boolean } }).__probe.busy()), { timeout: 20_000 }).toBe(false);
  // and the hats stand in their places (a tap goes to where the hat is reported)
  const still = stillness(page, async () => JSON.stringify((await state(page))!.hats.map((h) => [Math.round(h.x), Math.round(h.y)])), (a, b) => a === b);
  await expect.poll(still, { timeout: 20_000, intervals: [150], message: "the hats holding still" }).toBe(true);
}
async function tap(page: Page, i: number): Promise<void> {
  const h = (await state(page))!.hats[i];
  await page.mouse.click(h.x, h.y);
}
async function open(page: Page, i: number): Promise<State> {
  await tap(page, i);
  await expect.poll(async () => ((s) => s.hats[i].state === "open" && (!s.busy || s.win))((await state(page))!), { timeout: 20_000 }).toBe(true);
  return (await state(page))!;
}
const mines = (reveal: number[], over: Record<string, unknown> = {}) => playBody({ game_id: 3, tier_id: 3, sector: reveal[reveal.length - 1], params: { reveal, bomb: reveal[reveal.length - 1] === 3 }, ...over });

test("a won game: one request, the hats in the server's order, the window with the prize, then the deck", async ({ page }) => {
  const errs = errors(page);
  const w = await start(page);
  await page.route("**/api/play", (r) => json(r, mines([0, 1, 0, 0])));
  await enter(page);
  for (const i of [8, 3, 0]) expect((await open(page, i)).win).toBe(false);
  expect((await open(page, 4)).win).toBe(true);
  await expect.poll(() => w.of("/api/play/shown").map((h) => h.body?.hats), "the hats of held videos").toEqual(["8304"]);
  expect(w.of("/api/play").map((h) => ({ ...h.body, request_id: !!h.body?.request_id }))).toEqual([{ game_id: 3, tier_id: 3, request_id: true, deck: true }]);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "+3 видео"), { timeout: 10_000 }).toBe(true);
  await tapText(page, /^Открыть/);
  await expect.poll(async () => page.evaluate(() => (window as unknown as { __probe: { depth(): number } }).__probe.depth()), { timeout: 20_000 }).toBeGreaterThan(2);
  expect(errs).toEqual([]);
});

test("the bomb: the window «не повезло», the server learns it was shown", async ({ page }) => {
  const w = await start(page);
  await page.route("**/api/play", (r) => json(r, mines([1, 3], { videos: 0, held: false, cards: [], product_name: "Пусто", order_id: null })));
  await enter(page);
  expect((await open(page, 4)).win).toBe(false);
  expect((await open(page, 5)).win).toBe(true);
  await expect.poll(() => w.of("/api/play/shown").map((h) => h.body?.hats)).toEqual(["45"]);
  await tapText(page, /^Играть ещё$/);
  await expect.poll(async () => (await state(page))!.hats.every((h) => h.state === "closed"), { timeout: 10_000 }).toBe(true);
  expect(w.count("/api/play"), "the next game is asked for at its first hat").toBe(1);
});

test("the network drops twice: the same request_id again, then the hat opens", async ({ page }) => {
  const w = await start(page);
  let n = 0;
  await page.route("**/api/play", (r) => (++n <= 2 ? r.abort("internetdisconnected") : json(r, mines([2, 0, 2, 2]))));
  await enter(page);
  await open(page, 4);
  expect(w.count("/api/play")).toBe(3);
  expect(new Set(w.of("/api/play").map((h) => h.body?.request_id)).size).toBe(1);
});

test("a refusal: its words in the toast, the hat is closed again", async ({ page }) => {
  const w = await start(page);
  await page.route("**/api/play", (r) => json(r, TOO_OFTEN, 400));
  await enter(page);
  await tap(page, 4);
  await expect.poll(async () => (await toasts(page)).join(" | "), { timeout: 10_000 }).toContain(TOO_OFTEN.message);
  expect(await state(page)).toMatchObject({ busy: false, playing: false });
  expect((await state(page))!.hats[4].state).toBe("closed");
  expect(w.count("/api/play")).toBe(1);
});

const back = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
const depth = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { depth(): number } }).__probe.depth());

test("left after the first hat: the same round goes on, nothing is paid again", async ({ page }) => {
  const errs = errors(page);
  const w = await start(page);
  await page.route("**/api/play", (r) => json(r, mines([0, 0, 1, 0])));
  await enter(page);
  await open(page, 4);
  await back(page);
  await expect.poll(async () => await state(page), { timeout: 10_000 }).toBeUndefined();
  await page.waitForTimeout(2500); // measures that nothing opens at the home by itself: a fixed wait on purpose
  expect(await depth(page)).toBe(1);
  await tapText(page, /^Сапёр$/);
  await expect.poll(async () => !!(await state(page)), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __probe: { busy(): boolean } }).__probe.busy()), { timeout: 20_000 }).toBe(false);
  await page.waitForTimeout(1500);
  expect((await state(page))!.hats.map((h) => h.state)).toEqual(["closed", "closed", "closed", "closed", "open", "closed", "closed", "closed", "closed"]);
  expect((await texts(page)).some((t) => t.text === "КАК ИГРАТЬ"), "no rules over a round").toBe(false);
  for (const i of [8, 3]) expect((await open(page, i)).win).toBe(false);
  expect((await open(page, 0)).win).toBe(true);
  expect(w.count("/api/play")).toBe(1);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "+3 видео"), { timeout: 10_000 }).toBe(true);
  expect(errs).toEqual([]);
});

// «?» tapped while «КАК ИГРАТЬ» is still falling: the lines are the same objects in both windows (made once, kept), and the falling
// one took them out of the new one when its fall ended. The new window stood with its frame and title only.
for (const wait of [0, 50, 150, 300]) {
  test(`the rules opened again ${wait} ms after «ИГРАТЬ»: the lines and the button are there`, async ({ page }) => {
    await start(page);
    await openGame(page);
    await home(page);
    await tapText(page, /^Сапёр$/);
    await tapText(page, /^Играть$/);
    const help = await page.evaluate(() => {
      interface N { label?: string; children?: N[]; getBounds(): { x: number; y: number; width: number; height: number } }
      const find = (n: N): N | null => (n.label === "help" ? n : (n.children ?? []).map(find).find(Boolean) ?? null);
      const b = find((window as unknown as { __probe: { stage(): N } }).__probe.stage())!.getBounds(), c = document.querySelector("canvas")!.getBoundingClientRect();
      return { x: c.left + b.x + b.width / 2, y: c.top + b.y + b.height / 2 };
    });
    await page.waitForTimeout(wait);
    await page.mouse.click(help.x, help.y);
    // the first window's fall is long over, the second one stands whole
    await page.waitForTimeout(1500);
    const seen = (await texts(page)).filter((t) => !t.off).map((t) => t.text);
    expect(seen, "the window is open").toContain("КАК ИГРАТЬ");
    expect(seen, "its button").toContain("Играть");
    expect(seen.length, `its lines: ${seen.join(" | ")}`).toBeGreaterThan(8);
  });
}

test("the last 25 stars and the answer lost: the next hat brings the same game with its prize, nothing is sold", async ({ page }) => {
  const w = await start(page), s = stateBody({ sapper: true, tries: 0, wallet: { play: 25, out: 0 }, free: false });
  let away = false;
  await page.route("**/api/state", (r) => (away ? r.abort("internetdisconnected") : json(r, s)));
  await page.route("**/api/play", (r) => ((away = true), r.abort("internetdisconnected")));
  await enter(page);
  await tap(page, 4);
  await expect.poll(() => w.count("/api/play"), { timeout: 20_000 }).toBe(3);
  Object.assign(s, { stars: 0, wallet: { play: 0, out: 0 } });
  away = false;
  await page.route("**/api/play", (r) => json(r, mines([1, 0, 1, 1], { videos: 0, won_tries: 2, held: false, cards: [], product_name: "2 попытки", order_id: null, stars_balance: 0 })));
  await expect.poll(async () => (await state(page))!.busy, { timeout: 20_000 }).toBe(false);
  await page.waitForTimeout(3000);
  await open(page, 4);
  expect(new Set(w.of("/api/play").map((h) => h.body?.request_id)).size, "one game").toBe(1);
  expect((await texts(page)).some((t) => !t.off && /^(НЕТ ПОПЫТОК|ПОЧТИ ХВАТАЕТ)$/.test(t.text.replace(/\s+/g, " "))), "nothing is sold").toBe(false);
});

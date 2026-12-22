// The player leaves in the middle: Back while the server still answers, or while the wheel turns. The answer that comes after
// it acts on nothing that is gone (no sheet over another screen, no error), and the room holds Back until its spin is over, as
// the wheel does.
import { test, expect, type Page } from "@playwright/test";
import { errors, go, home, installTelegram, json, mockServer, openGame, playBody, roomSpinBody, stateBody, tapText, texts, watch, withdrawBody } from "./tg";

type Probe = { hook(n: string): unknown; back(): void; depth(): number };
type Spot = { x: number; y: number };
const hook = <T,>(page: Page, name: string) => page.evaluate((n) => (window as unknown as { __probe: Probe }).__probe.hook(n), name) as Promise<T | undefined>;
const back = (page: Page) => page.evaluate(() => (window as unknown as { __probe: Probe }).__probe.back());
const depth = (page: Page) => page.evaluate(() => (window as unknown as { __probe: Probe }).__probe.depth());
const has = async (page: Page, word: string) => (await texts(page)).some((t) => t.text.replace(/\s+/g, " ") === word && !t.off);
const NO_STARS = { error: "no_stars", message: "Не хватает звёзд. Пополните счёт." };

/** An answer kept back until `send`: the test leaves the screen before it. */
function late() {
  let send!: () => void;
  const sent = new Promise<void>((r) => (send = r));
  return { sent, send };
}
/** the late answer has come and its work is done: measures that nothing follows, a fixed wait on purpose */
const quiet = (page: Page) => page.waitForTimeout(2500);

async function toTrio(page: Page, stars = 30) {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ stars }));
  await page.route("**/api/plays/last", (r) => json(r, playBody({ videos: 1, product_name: "1 видео", cards: undefined, chests: { count: 3, price: 120, left: 840 } })));
  await openGame(page);
  await home(page);
  await expect.poll(() => has(page, "ОТКРЫТЬ ВСЕ"), { timeout: 40_000 }).toBe(true);
  await page.waitForTimeout(1500);
  return w;
}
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
  await expect.poll(() => has(page, "КОСТИ"), { timeout: 20_000 }).toBe(true);
  await quiet(page);
  expect(await depth(page), "nothing of the room is left over the home").toBe(1);
});

test("«ВЫВЕСТИ» and Back before the answer: the stars are taken out once, no error", async ({ page }) => {
  const errs = errors(page), w = watch(page), answer = late();
  await installTelegram(page);
  await page.route("**/api/withdraw/seen", (r) => json(r, { ok: true }));
  await mockServer(page, stateBody({ stars: 600, withdraw: { ...withdrawBody({ state: "ready", available: 600 }), ask: true } }));
  await page.route("**/api/withdraw", async (r) => (await answer.sent, json(r, { amount: 600, stars_balance: 0, withdraw: withdrawBody() })));
  await openGame(page);
  await home(page);
  await tapText(page, /^ВЫВЕСТИ 600/, 30_000);
  await expect.poll(() => w.count("/api/withdraw")).toBe(1);
  await back(page);
  await page.waitForTimeout(1000);
  answer.send();
  await quiet(page);
  expect(w.count("/api/withdraw")).toBe(1);
  expect(errs).toEqual([]);
});

test("a top-up refused after its sheet was closed: no error", async ({ page }) => {
  const errs = errors(page), w = watch(page), answer = late();
  await toTrio(page);
  await page.route("**/api/play/chest", (r) => json(r, NO_STARS, 400));
  await page.route("**/api/wallet/topup", async (r) => (await answer.sent, json(r, { error: "notice", message: "Попробуйте позже." }, 400)));
  await tapText(page, /^ОТКРЫТЬ ВСЕ$/);
  await tapText(page, /^ОПЛАТИТЬ$/);
  await expect.poll(() => w.count("/api/wallet/topup"), { timeout: 10_000 }).toBe(1);
  await back(page);
  await page.waitForTimeout(1000);
  answer.send();
  await quiet(page);
  expect(errs).toEqual([]);
});

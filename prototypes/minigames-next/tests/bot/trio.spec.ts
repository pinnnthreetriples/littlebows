// The newbie's three chests in the bot's own build: the server holds a one-video play as three closed chests (no card,
// no name, no address reaches the page); a tap on a chest sends that chest's number, the page shows what the server
// answered; «ОТКРЫТЬ ВСЕ» refused for too few stars opens the top-up sheet and asks the server nothing more by itself.
import { test, expect, type Page } from "@playwright/test";
import { home, installTelegram, json, mockServer, openGame, playBody, texts, watch } from "./tg";

const CHESTS = playBody({ videos: 1, product_name: "1 видео", cards: undefined, chests: { count: 3, price: 120, left: 840 } });
const NO_STARS = { error: "no_stars", message: "Не хватает звёзд. Пополните счёт." };
type Hook = { chests: { x: number; y: number }[]; outcome: string | null };
const hook = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook("trio") as Hook | undefined);
const has = async (page: Page, word: string) => (await texts(page)).some((t) => t.text.replace(/\s+/g, " ").toUpperCase() === word);

async function toTrio(page: Page): Promise<ReturnType<typeof watch>> {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page);
  // the chests left undecided: the home opens them by itself
  await page.route("**/api/plays/last", (r) => json(r, CHESTS));
  await openGame(page);
  await home(page);
  await expect.poll(async () => !!(await hook(page)), { timeout: 40_000 }).toBe(true);
  await expect.poll(() => has(page, "ОТКРЫТЬ ВСЕ"), { timeout: 20_000 }).toBe(true);
  await page.waitForTimeout(1500);
  return w;
}

test("a tap on a chest sends its number; the page opens the chest the server named", async ({ page }) => {
  await page.route("**/api/play/chest", (r) => json(r, { outcome: "one", chest: 2, keys: 0, stars_balance: 30 }));
  const w = await toTrio(page);
  const at = (await hook(page))!.chests[0];
  await page.mouse.click(at.x, at.y);
  await expect.poll(() => w.count("/api/play/chest"), { timeout: 15_000 }).toBe(1);
  expect(w.of("/api/play/chest")[0].body).toEqual({ play_id: 41, action: "one", chest: 0 });
  await expect.poll(async () => (await hook(page))?.outcome, { timeout: 15_000 }).toBe("one");
  await expect.poll(() => has(page, "К КОЛЕСУ"), { timeout: 15_000 }).toBe(true);
  expect(w.count("/api/play/chest"), "one choice, one request").toBe(1);
});

test("«open all» refused for too few stars: the top-up sheet, no retry by itself", async ({ page }) => {
  await page.route("**/api/play/chest", (r) => json(r, NO_STARS, 400));
  const w = await toTrio(page);
  const b = (await texts(page)).find((t) => t.text.replace(/\s+/g, " ").toUpperCase() === "ОТКРЫТЬ ВСЕ")!;
  await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
  await expect.poll(() => w.count("/api/play/chest"), { timeout: 15_000 }).toBe(1);
  expect(w.of("/api/play/chest")[0].body).toEqual({ play_id: 41, action: "all", chest: null });
  await expect.poll(() => has(page, "ПОПОЛНИТЬ"), { timeout: 15_000 }).toBe(true);
  // measures that the refusal is not retried by itself: a fixed wait on purpose
  await page.waitForTimeout(4000);
  expect(w.count("/api/play/chest")).toBe(1);
  expect((await hook(page))?.outcome ?? null).toBe(null);
});

// the scenario's offer comes with the choice (webapp/api_room.py post_chest): on the way back the home shows its plate
// at once, though the state (mocked without an offer) is not asked again
const NEWBIE = { percent: 50, left: 86_400, scope: "video", pack: { count: 5, stars: 250, cents: 500 }, videos_url: "" };
// the plate as #202 draws it: the title and its line (the line may come in pieces: joined)
const plate = async (page: Page) => {
  const all = (await texts(page)).filter((t) => /СКИДКА|покупк/.test(t.text) && !t.off).map((t) => t.text);
  return all.length > 1 ? [all[0], all.slice(1).join(" ")] : all;
};
for (const [action, word] of [["one", null], ["all", "ОТКРЫТЬ ВСЕ"], ["sell", "ПРОДАТЬ"]] as const)
  test(`«${action}»: the newbie's discount plate is on the home right after the choice`, async ({ page }) => {
    const keys = action === "sell" ? 1 : 0;
    await page.route("**/api/play/chest", (r) => json(r, { outcome: action, chest: action === "one" ? 1 : null, keys, stars_balance: 30, offer: NEWBIE }));
    await toTrio(page);
    expect(await plate(page)).toEqual([]);
    if (word) {
      const b = (await texts(page)).find((t) => t.text.replace(/\s+/g, " ").toUpperCase() === word)!;
      await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
    } else {
      const at = (await hook(page))!.chests[1];
      await page.mouse.click(at.x, at.y);
    }
    await expect.poll(() => has(page, "К КОЛЕСУ"), { timeout: 20_000 }).toBe(true);
    await page.waitForTimeout(800);
    const back = (await texts(page)).find((t) => t.text.replace(/\s+/g, " ").toUpperCase() === "К КОЛЕСУ")!;
    await page.mouse.click(back.x + back.w / 2, back.y + back.h / 2);
    // from the wheel back to the home
    const depth = async () => {
      const t = Date.now();
      const d = await page.evaluate(() => (window as unknown as { __probe: { depth(): number } }).__probe.depth());
      console.log(`[${new Date().toISOString().slice(14, 23)}] HUNT depth ${d} in ${Date.now() - t} ms`);
      return d;
    };
    for (let i = 0; i < 4 && (await depth()) > 1; i++) {
      const t = Date.now();
      await page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
      console.log(`[${new Date().toISOString().slice(14, 23)}] HUNT back() in ${Date.now() - t} ms`);
      await page.waitForTimeout(2000);
    }
    await expect.poll(depth).toBe(1);
    await home(page);
    // the home comes back with its camera keys: the plate shows once that return has played (slow on CI)
    await expect.poll(() => plate(page), { timeout: 20_000 }).toEqual(["СКИДКА −50%"]);
  });

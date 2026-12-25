// The windows of «СУПЕР-ПРИЗ» and «ПОЛНЫЙ ДОСТУП» (screens/sheets/prize.ts): a gift is asked for once, a refusal leaves it to be
// taken again, and a window opened again while the last one falls keeps its lines whatever comes meanwhile.
import { test, expect, type Page } from "@playwright/test";
import { backHome, errors, go, home, installTelegram, mockServer, openGame, stateBody, tapText, texts, watch } from "./tg";

type Item = NonNullable<ReturnType<typeof stateBody>["gifts"]>["items"][number];
const item = (kind: "super" | "full", state: Item["state"]): Item => ({
  kind, state, goal: kind === "super" ? 1000 : 3000, count: kind === "super" ? 50 : 0, url: state === "taken" && kind === "full" ? "https://example.com/" : null,
});
const gifts = (spent: number, s: Item["state"], f: Item["state"] = "save") => ({ spent, items: [item("super", s), item("full", f)] });
interface Node { label?: string; children?: Node[]; getBounds(): { x: number; y: number; width: number; height: number } }
interface Probe { depth(): number; back(): void; freeze(ms: number | null): void; stage(): Node; hook(n: string): { made: boolean } | undefined }

const has = (page: Page, text: RegExp) => async () => (await texts(page)).some((t) => text.test(t.text));
async function start(page: Page, g: ReturnType<typeof gifts>): Promise<ReturnType<typeof stateBody>> {
  const state = stateBody({ gifts: g });
  await installTelegram(page);
  await mockServer(page, state);
  await openGame(page);
  await home(page);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __probe: Probe }).__probe.hook("prizes")?.made === true), { timeout: 60_000 }).toBe(true);
  await page.mouse.move(195, 500);
  await page.mouse.wheel(0, 2000);
  await page.waitForTimeout(700);
  return state;
}
async function tapCard(page: Page, label: string): Promise<void> {
  const at = await page.evaluate((label) => {
    const find = (n: Node): Node | null => (n.label === label ? n : (n.children ?? []).map(find).find(Boolean) ?? null);
    const b = find((window as unknown as { __probe: Probe }).__probe.stage())!.getBounds();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }, label);
  await page.mouse.click(at.x, at.y);
}

test("a gift is asked for once, and the window then says it is taken", async ({ page }) => {
  const errs = errors(page), net = watch(page);
  await start(page, gifts(1200, "ready"));
  await page.route("**/api/gift", async (r) => {
    await new Promise((ok) => setTimeout(ok, 500));
    await r.fulfill({ json: { gifts: gifts(1200, "taken") } });
  });
  await tapCard(page, "superPrize");
  await expect.poll(has(page, /^В.чат$|^Забрать$/), { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(900);
  const button = (await texts(page)).filter((t) => t.text === "Забрать").sort((a, b) => b.y - a.y)[0];
  await page.mouse.click(button.x + button.w / 2, button.y + button.h / 2);
  await page.mouse.click(button.x + button.w / 2, button.y + button.h / 2);
  await expect.poll(has(page, /^В.чат$/), { timeout: 10_000 }).toBe(true);
  expect(net.of("/api/gift").map((h) => h.body)).toEqual([{ kind: "super" }]);
  expect(errs).toEqual([]);
});

test("a refusal leaves the gift to be taken again", async ({ page }) => {
  const net = watch(page);
  await start(page, gifts(3100, "taken", "ready"));
  let refuse = true;
  await page.route("**/api/gift", (r) => (refuse ? r.fulfill({ status: 400, json: { error: "refused", message: "Подарок ещё собирается." } }) : r.fulfill({ json: { gifts: gifts(3100, "taken", "taken") } })));
  await tapCard(page, "fullAccess");
  await expect.poll(has(page, /^Открыть архив$/), { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(900);
  await tapText(page, /^Открыть архив$/);
  await expect(page.getByText("Подарок ещё собирается.")).toBeVisible();
  refuse = false;
  await page.waitForTimeout(500);
  await tapText(page, /^Открыть архив$/);
  await expect.poll(has(page, /Архив/), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => net.count("/api/gift")).toBe(2);
});

test("a window opened again while the last one falls keeps its lines", async ({ page }) => {
  const errs = errors(page), net = watch(page);
  await start(page, gifts(640, "save"));
  await tapCard(page, "superPrize");
  await expect.poll(has(page, /^Крутить$/), { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(900);
  await page.evaluate(() => (window as unknown as { __probe: Probe }).__probe.back());
  await page.waitForTimeout(60);
  await tapCard(page, "superPrize");
  await page.waitForTimeout(1200);
  // another size and the stars spent on another device: both ask for other lines
  await page.route("**/api/state", (r) => r.fulfill({ json: stateBody({ gifts: gifts(665, "save") }) }));
  const reads = net.count("/api/state");
  await page.setViewportSize({ width: 390, height: 840 });
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => net.count("/api/state"), { message: "the state is read again" }).toBeGreaterThan(reads);
  await page.waitForTimeout(2500);
  expect(await has(page, /^50 видео$/)(), "the window's lines").toBe(true);
  expect(errs).toEqual([]);
});

// The lines of the old state were taken apart with their rise still to come: it then wrote to destroyed lines, and one such error
// inside GSAP's `revert` switches every later `tl.call` and `delayedCall` of the page off (`_reverting` is never cleared). The way
// home from the secret room waits for such a call: it began and never ended (seen 2026-12-23).
test("a gift that changes while its window is still rising breaks nothing: the way home from the secret room ends", async ({ page }) => {
  test.slow();
  const errs = errors(page);
  await start(page, gifts(1200, "ready"));
  const freeze = (on: boolean) => page.evaluate((on) => (window as unknown as { __probe: Probe }).__probe.freeze(on ? performance.now() : null), on);
  // the window is on the page, none of its lines has begun to rise
  await freeze(true);
  await tapCard(page, "superPrize");
  await expect.poll(() => page.evaluate(() => (window as unknown as { __probe: Probe }).__probe.depth())).toBe(2);
  // the gift was taken on another device: the next answer of the server says so
  await page.route("**/api/state", (r) => r.fulfill({ json: stateBody({ gifts: gifts(1200, "taken") }) }));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(has(page, /^В.чат$/), { timeout: 10_000, message: "the window says the gift is taken" }).toBe(true);
  await freeze(false);
  await page.waitForTimeout(1500);
  await backHome(page);
  await go(page, "room");
  await backHome(page);
  expect(errs).toEqual([]);
});

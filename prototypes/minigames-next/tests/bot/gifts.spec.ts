// The windows of «СУПЕР-ПРИЗ» and «ПОЛНЫЙ ДОСТУП» (screens/sheets/prize.ts): a gift is asked for once, a refusal leaves it to be
// taken again, a window opened again while the last one falls keeps its lines whatever comes meanwhile, and a gift taken while the
// window's lines are still coming in leaves no motion behind.
import { test, expect, type Page } from "@playwright/test";
import { errors, home, installTelegram, mockServer, openGame, stateBody, tapText, texts, watch } from "./tg";

type Item = NonNullable<ReturnType<typeof stateBody>["gifts"]>["items"][number];
const item = (kind: "super" | "full", state: Item["state"]): Item => ({
  kind, state, goal: kind === "super" ? 1000 : 3000, count: kind === "super" ? 50 : 0, url: state === "taken" && kind === "full" ? "https://example.com/" : null,
});
const gifts = (spent: number, s: Item["state"], f: Item["state"] = "save") => ({ spent, items: [item("super", s), item("full", f)] });
interface Node { label?: string; alpha: number; children?: Node[]; getBounds(): { x: number; y: number; width: number; height: number } }
interface Probe { deadTweens(): string[]; depth(): number; back(): void; stage(): Node; hook(n: string): { made: boolean } | undefined }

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
  await expect.poll(has(page, /^В.ЧАТ$|^ЗАБРАТЬ$/), { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(900);
  const button = (await texts(page)).filter((t) => t.text === "ЗАБРАТЬ").sort((a, b) => b.y - a.y)[0];
  await page.mouse.click(button.x + button.w / 2, button.y + button.h / 2);
  await page.mouse.click(button.x + button.w / 2, button.y + button.h / 2);
  await expect.poll(has(page, /^В.ЧАТ$/), { timeout: 10_000 }).toBe(true);
  expect(net.of("/api/gift").map((h) => h.body)).toEqual([{ kind: "super" }]);
  expect(errs).toEqual([]);
});

test("a refusal leaves the gift to be taken again", async ({ page }) => {
  const net = watch(page);
  await start(page, gifts(3100, "taken", "ready"));
  let refuse = true;
  await page.route("**/api/gift", (r) => (refuse ? r.fulfill({ status: 400, json: { error: "refused", message: "Подарок ещё собирается." } }) : r.fulfill({ json: { gifts: gifts(3100, "taken", "taken") } })));
  await tapCard(page, "fullAccess");
  await expect.poll(has(page, /^ОТКРЫТЬ АРХИВ$/), { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(900);
  await tapText(page, /^ОТКРЫТЬ АРХИВ$/);
  await expect(page.getByText("Подарок ещё собирается.")).toBeVisible();
  refuse = false;
  await page.waitForTimeout(500);
  await tapText(page, /^ОТКРЫТЬ АРХИВ$/);
  await expect.poll(has(page, /Архив/), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => net.count("/api/gift")).toBe(2);
});

test("a window opened again while the last one falls keeps its lines", async ({ page }) => {
  const errs = errors(page), net = watch(page);
  await start(page, gifts(640, "save"));
  await tapCard(page, "superPrize");
  await expect.poll(has(page, /^КРУТИТЬ$/), { timeout: 10_000 }).toBe(true);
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
  expect(await has(page, /^50 ВИДЕО$/)(), "the window's lines").toBe(true);
  expect(errs).toEqual([]);
});

/** the clock of the game's motions runs `k` times as fast (the page gives the game's gsap to `__gsapHook`: tg.ts) */
const clock = (page: Page, k: number) => page.evaluate((k) => void (window as unknown as { __gsap: { globalTimeline: { timeScale(k: number): void } } }).__gsap.globalTimeline.timeScale(k), k);
/** the window's button: where it is and how much of it has come in */
const button = (page: Page) => page.evaluate(() => {
  const find = (n: Node, label: string): Node | null => (n.label === label ? n : (n.children ?? []).map((k) => find(k, label)).find(Boolean) ?? null);
  const lines = find((window as unknown as { __probe: Probe }).__probe.stage(), "sheetContent")?.children;
  if (!lines?.length) return null;
  const b = lines[lines.length - 1].getBounds();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, bottom: b.y + b.height, alpha: lines[lines.length - 1].alpha };
});
for (const { kind, card, before, after } of [
  { kind: "super", card: "superPrize", before: gifts(1200, "ready"), after: gifts(1200, "taken") },
  { kind: "full", card: "fullAccess", before: gifts(3100, "taken", "ready"), after: gifts(3100, "taken", "taken") },
] as const) {
  test(`a gift taken while the window is still coming in: ${kind}`, async ({ page }) => {
    const errs = errors(page), net = watch(page);
    await page.addInitScript(() => {
      const w = window as unknown as Record<string, unknown>;
      let own: ((g: unknown) => void) | undefined;
      Object.defineProperty(w, "__gsapHook", { get: () => (g: unknown) => (own?.(g), (w.__gsap = g)), set: (f) => (own = f) });
    });
    await start(page, before);
    await page.route("**/api/gift", (r) => r.fulfill({ json: { gifts: after } }));
    // slow enough for a tap to come before the last lines have begun to rise, on a slow machine too
    await clock(page, 0.05);
    await tapCard(page, card);
    await expect.poll(async () => ((await button(page))?.bottom ?? Infinity) < 844, { timeout: 30_000, intervals: [50], message: "the button is on the screen" }).toBe(true);
    const at = (await button(page))!;
    expect(at.alpha, "the button has not begun to come in").toBe(0);
    await page.mouse.click(at.x, at.y);
    await expect.poll(() => net.count("/api/gift")).toBe(1);
    await expect.poll(async () => (await button(page))?.alpha, { message: "the lines of the taken gift stand" }).toBe(1);
    await clock(page, 1);
    await page.waitForTimeout(1500);
    expect(errs).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as { __probe: Probe }).__probe.deadTweens()), "no motion of the lines taken away").toEqual([]);
  });
}

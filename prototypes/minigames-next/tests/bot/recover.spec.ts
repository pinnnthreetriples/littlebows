// What the page does when its own pieces fail (contract C6, rows "Any startup failure", "WebGL context lost" and
// "Lazy chunk fails or a scene's acquire() rejects"): the «no connection» screen whose button reloads through /next/
// (query and hash kept), a reload when the GPU context is lost for good, and one reload (not a loop) when a piece
// loaded on the way into a screen fails.
import { test, expect, type Page } from "@playwright/test";
import { HASH, QUERY, downShown, entries, go, home, homeAtRest, installTelegram, json, mockServer, openGame, settle, stateBody } from "./tg";

const isEntry = (url: string) => new URL(url).pathname === "/next/";

/** Returns how many times the first load asked for the broken piece. */
async function brokenPiece(page: Page, pattern: string): Promise<number> {
  const asked: string[] = [];
  const like = new RegExp("/assets/" + pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", "[^/]*") + "$");
  page.on("request", (r) => like.test(new URL(r.url()).pathname) && asked.push(r.url()));
  await installTelegram(page);
  await mockServer(page);
  await page.route(`**/assets/${pattern}`, (r) => r.abort("failed"));
  await openGame(page);
  await expect(downShown(page)).toBeVisible({ timeout: 30_000 });
  // the start-failure screen (the contract's "Deviations", item 2)
  await expect(downShown(page)).toContainText("Игра не загрузилась");
  // a short code of where the start failed, for the player to read out (the step, the error's kind)
  await expect(downShown(page)).toContainText(/#(gl|pics|home) \w+/);
  const firstLoad = asked.length;
  // the gold button reloads the game the way the bot opens it: /next/ + the same query and hash
  const reload = page.waitForRequest((r) => r.isNavigationRequest() && isEntry(r.url()), { timeout: 10_000 });
  await downShown(page).locator("button").first().click();
  const req = await reload;
  expect(new URL(req.url()).search).toBe(QUERY);
  await page.waitForURL((u) => u.pathname === "/next/", { timeout: 10_000 });
  expect(new URL(page.url()).hash, "the hash (Telegram's data) survives the reload").toBe(HASH);
  return firstLoad;
}

test("the list of pictures comes in the script: no manifest.json is asked", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => r.url().includes("manifest") && asked.push(r.url()));
  await installTelegram(page);
  await mockServer(page);
  await openGame(page);
  // at rest: what the home fetches ahead by itself is asked for too by then
  await homeAtRest(page);
  expect(asked).toEqual([]);
});

test("an atlas's sheet does not load: «no connection» screen, its button reloads via /next/", async ({ page }) => {
  // asked again on the way (Pixi's retries) before the start gives up; the first ask is the page's early one (boot/loader.js)
  expect(await brokenPiece(page, "core/core*.json")).toBeGreaterThanOrEqual(3);
});

test("an atlas does not load: «no connection» screen, its button reloads via /next/", async ({ page }) => {
  await brokenPiece(page, "core/core*.webp");
});

test("no WebGL at all: the start-failure screen, not a game that throws on every frame", async ({ page }) => {
  const thrown: string[] = [];
  page.on("pageerror", (e) => thrown.push(String(e)));
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return /webgl/.test(kind) ? null : (get as (...a: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof get;
    Object.defineProperty(navigator, "gpu", { value: undefined });
  });
  await installTelegram(page);
  await mockServer(page);
  await openGame(page);
  await expect(downShown(page)).toBeVisible({ timeout: 30_000 });
  await expect(downShown(page)).toContainText("Игра не загрузилась");
  await page.waitForTimeout(1500);
  expect(thrown.filter((t) => /validateRenderable|renderPipe/.test(t))).toEqual([]);
});

test("WebGL context lost and never restored: the page reloads via /next/ after the game's 3 s wait", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  await openGame(page);
  await home(page);
  // Armed before the trigger. The game waits 3 s after the loss (src/core/app.ts, watchLost) and then reloads; on a loaded
  // machine (CI, software GL) that timer and the navigation itself run late, so the budget is the game's 3 s plus a wide
  // margin for a slow machine, not a tight ~5 s that only a quiet one meets.
  const GAME_WAIT_MS = 3_000;
  const reload = page.waitForRequest((r) => r.isNavigationRequest() && isEntry(r.url()), { timeout: GAME_WAIT_MS + 25_000 });
  // the real signal: the page itself saw the context go (the event), so the game's timer is surely running
  const lost = await page.evaluate(async () => {
    const c = document.querySelector("#app canvas") as HTMLCanvasElement | null;
    const gl = (c?.getContext("webgl2") ?? c?.getContext("webgl")) as WebGLRenderingContext | null;
    const ext = gl?.getExtension("WEBGL_lose_context");
    if (!c || !ext) return false;
    const seen = new Promise<void>((res) => c.addEventListener("webglcontextlost", () => res(), { once: true }));
    ext.loseContext();
    await seen;
    return true;
  });
  expect(lost, "the game's canvas has a WebGL context to lose, and the page saw it lost").toBe(true);
  const req = await reload;
  expect(new URL(req.url()).search).toBe(QUERY);
});

/** Opens a screen whose piece fails: the first time the page reloads via /next/ (query kept); the second time within
 * 30 s it shows the «no connection» screen instead of reloading again. */
async function failsTwice(page: Page, open: () => Promise<void>): Promise<void> {
  const reloads = entries(page);
  // the page is on /next/ already and loaded: wait for the NEW page's own load. Its request, the address and the load state all hold
  // while the old page still stands, and a look at it then is cut off by the change of pages (CI 2026-12-22)
  const back = page.waitForEvent("load", { timeout: 30_000 });
  await open();
  await expect.poll(() => reloads.length, { timeout: 10_000, message: "a reload via /next/" }).toBe(1);
  expect(new URL(reloads[0]).search).toBe(QUERY);
  await back;
  expect(new URL(page.url()).hash).toBe(HASH);
  await home(page);
  await open();
  await expect(downShown(page)).toBeVisible({ timeout: 10_000 });
  // measures that no second reload comes: a fixed wait on purpose
  await page.waitForTimeout(5_000);
  expect(reloads.length, "no reload loop").toBe(1);
}

test("the room's pictures fail when the home's door asks for them (acquire rejects): one reload via /next/, then the screen", async ({ page }) => {
  // the door stands on every home, a newbie's too (owner 2026-12-15): its pictures (the room's) come behind the home
  await installTelegram(page);
  await mockServer(page, stateBody({ keys: 0 }));
  await page.route("**/assets/room/**", (r) => r.abort("failed"));
  const reloads = entries(page);
  await openGame(page);
  // the first load (the bot's own /next/), then the page reloads itself once the same way, query and hash kept
  await expect.poll(() => reloads.length, { timeout: 30_000, message: "a reload via /next/" }).toBe(2);
  expect(new URL(reloads[1]).search).toBe(QUERY);
  // the second time within 30 s: the «no connection» screen, not another reload
  await expect(downShown(page)).toBeVisible({ timeout: 30_000 });
  expect(new URL(page.url()).hash).toBe(HASH);
  // measures that no second reload comes: a fixed wait on purpose
  await page.waitForTimeout(5_000);
  expect(reloads.length, "no reload loop").toBe(2);
});

test("the owner's file fails when the owner opens it: one reload via /next/, then the screen", async ({ page }) => {
  await installTelegram(page);
  // the owner: /api/state says so (`admin`), so the profile shows the gear
  await mockServer(page, stateBody({ admin: true }));
  await page.route("**/api/admin/**", (r) => json(r, r.request().url().endsWith("/module") ? { key: "test-key" } : { sectors: [] }));
  let chunkAsked = 0;
  await page.route("**/owner/owner-*.js**", (r) => (chunkAsked++, r.abort("failed")));
  await openGame(page);
  await home(page);
  // the gear has no text: its place on a 390×844 screen (as tests/e2e/nav.spec.ts)
  const openEditor = async () => {
    await go(page, "profile");
    await settle(page);
    await page.waitForTimeout(1000);
    const before = chunkAsked;
    await page.mouse.click(353, 41);
    await expect.poll(() => chunkAsked, { timeout: 5_000, message: "the gear asked for the editor's chunk" }).toBeGreaterThan(before);
  };
  await failsTwice(page, openEditor);
});

// What the page does when its own pieces fail (contract C6, rows "Any startup failure" and "WebGL context lost"):
// the «no connection» screen whose button reloads through /next/ (query and hash kept), and a reload when the GPU
// context is lost for good.
import { test, expect, type Page } from "@playwright/test";
import { HASH, QUERY, downShown, home, installTelegram, mockServer, openGame } from "./tg";

const isEntry = (url: string) => new URL(url).pathname === "/next/";

/** Returns how many times the first load asked for the broken piece. */
async function brokenPiece(page: Page, pattern: string): Promise<number> {
  const asked: string[] = [];
  page.on("request", (r) => r.url().includes(pattern.replaceAll("*", "")) && asked.push(r.url()));
  await installTelegram(page);
  await mockServer(page);
  await page.route(`**/assets/${pattern}`, (r) => r.abort("failed"));
  await openGame(page);
  await expect(downShown(page)).toBeVisible({ timeout: 30_000 });
  const firstLoad = asked.length;
  // the gold button reloads the game the way the bot opens it: /next/ + the same query and hash
  const reload = page.waitForRequest((r) => isEntry(r.url()), { timeout: 10_000 });
  await downShown(page).locator("button").first().click();
  const req = await reload;
  expect(new URL(req.url()).search).toBe(QUERY);
  await page.waitForURL((u) => u.pathname.endsWith("/index.html"), { timeout: 10_000 });
  expect(new URL(page.url()).hash, "the hash (Telegram's data) survives the reload").toBe(HASH);
  return firstLoad;
}

test("manifest.json does not load: «no connection» screen (after one retry), its button reloads via /next/", async ({ page }) => {
  // the first page load asked twice (one retry) before giving up
  expect(await brokenPiece(page, "manifest.json")).toBeGreaterThanOrEqual(2);
});

test("an atlas does not load: «no connection» screen, its button reloads via /next/", async ({ page }) => {
  await brokenPiece(page, "core/core*.webp");
});

test("WebGL context lost and never restored: the page reloads via /next/ within ~5 s", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  await openGame(page);
  await home(page);
  const reload = page.waitForRequest((r) => isEntry(r.url()), { timeout: 8_000 });
  const lost = await page.evaluate(() => {
    const c = document.querySelector("#app canvas") as HTMLCanvasElement | null;
    const gl = (c?.getContext("webgl2") ?? c?.getContext("webgl")) as WebGLRenderingContext | null;
    const ext = gl?.getExtension("WEBGL_lose_context");
    ext?.loseContext();
    return !!ext;
  });
  expect(lost, "the game's canvas has a WebGL context to lose").toBe(true);
  const req = await reload;
  expect(new URL(req.url()).search).toBe(QUERY);
});

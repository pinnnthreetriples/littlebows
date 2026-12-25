// Telegram's own script comes from telegram.org, not from our server. Where that site is silent (blocked, slowed down) the game opens
// without it; where it is only slow, the game waits for it and gets all of Telegram.
import { test, expect, type Page } from "@playwright/test";
import { HASH, QUERY, home, installTelegram, json, mockServer, openGame, stateBody, tgCalls, watch } from "./tg";

const SCRIPT = "https://telegram.org/js/telegram-web-app.js";
type W = { Telegram?: unknown; __late?: unknown; __tgCalls: unknown[][] };
/** the page as the player has it: no window.Telegram until its script has run */
async function onlyByScript(page: Page): Promise<void> {
  await installTelegram(page);
  await page.addInitScript(() => {
    const w = window as unknown as W;
    w.__late = w.Telegram;
    delete w.Telegram;
  });
}

test("telegram.org never answers: the game opens all the same", async ({ page }) => {
  const w = watch(page);
  await onlyByScript(page);
  await mockServer(page);
  await page.route(SCRIPT, () => new Promise(() => undefined));
  // (`goto` waits for the load event, which a script that never comes holds back)
  await page.goto(`next/${QUERY}${HASH}`, { waitUntil: "commit" });
  await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains("ready")), { timeout: 40_000, message: "the game is ready" }).toBe(true);
  await home(page);
  expect(w.count("/api/state")).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as unknown as W).Telegram)).toBeUndefined();
});

test("telegram.org answers late: the game has waited, with Telegram's calls and its sign-in", async ({ page }) => {
  const names: string[] = [], who: unknown[] = [];
  await onlyByScript(page);
  await mockServer(page, stateBody({ events: true }));
  await page.route("**/api/events", async (r) => {
    for (const e of (JSON.parse(r.request().postData() ?? "{}") as { events: { name: string; props: Record<string, unknown> }[] }).events) {
      names.push(e.name);
      if (e.name === "page_open") who.push(e.props.platform);
    }
    await json(r, { ok: true });
  });
  await page.route(SCRIPT, async (r) => {
    await new Promise((f) => setTimeout(f, 2000));
    await r.fulfill({ status: 200, contentType: "text/javascript", body: "window.Telegram = window.__late;" });
  });
  await openGame(page);
  await home(page);
  const calls = (await tgCalls(page)).map((c) => c[0]);
  // the page's own first words, then the game's
  for (const c of ["expand", "requestFullscreen", "ready", "disableVerticalSwipes"]) expect.soft(calls, c).toContain(c);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => who, { timeout: 15_000, message: `page_open among ${names.join(" ")}` }).toEqual(["android"]);
});

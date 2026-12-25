// The bot build's start (contract C6, rows "Normal start", "/api/state network failure", "No wheel / empty wheel",
// "HTTP 404 … the owner's switch is off", "Start check of the switch", "HTTP 401 or initData auth_date older than 24 h",
// "setHeaderColor on a client < 6.9").
import { test, expect, type Page } from "@playwright/test";
import { bootLook } from "../../src/design/parts/boot";
import { allFrames, HASH, QUERY, UNAUTHORIZED, downShown, errors, home, homeAtRest, installTelegram, isReady, json, mockServer, openGame, stateBody, texts, tgCalls, watch } from "./tg";

const NET_CHECK = /Проверь интернет/;
// the screens' texts (the contract's "Deviations", item 2)
const EMPTY = "Сейчас нечего выиграть";
const OFF = "Идут технические работы";
const AUTH = "Открой игру из бота";

test("normal start: Telegram's loader gives way to the loading screen, only our server asked, no errors, nothing refused by the CSP", async ({ page }) => {
  const errs = errors(page);
  const w = watch(page);
  const failed: string[] = [];
  page.on("response", (r) => r.status() >= 400 && failed.push(`${r.status()} ${r.url()}`));
  page.on("requestfailed", (r) => failed.push(`failed ${r.url()}`));
  await installTelegram(page);
  await mockServer(page);
  await openGame(page);
  // the pieces the home asks for once it rests too: one that is lost, refused or broken is an error of the start
  await homeAtRest(page);
  // soft: every broken promise of the start is reported, not only the first
  const calls = await tgCalls(page);
  expect.soft(calls.map((c) => c[0])).toContain("ready");
  const at = await page.evaluate(() => (window as unknown as { __tgReadyAt?: { scene: boolean; call: number } }).__tgReadyAt);
  // Telegram's ready() comes once the loading screen is there: the player never sees an empty page
  expect.soft(at?.scene, "the loading screen was in the page when ready() was called").toBe(true);
  expect.soft(at?.call, "ready() was not the first Telegram call").toBeGreaterThan(1);
  const origin = new URL(page.url()).origin;
  const away = w.all.map((r) => r.url()).filter((u) => !u.startsWith(origin) && !u.startsWith("data:") && !u.startsWith("blob:") && u !== "https://telegram.org/js/telegram-web-app.js");
  expect.soft(away, "requests off the bot's own site").toEqual([]);
  expect.soft(w.all.map((r) => new URL(r.url()).pathname).filter((p) => /demo/i.test(p)), "the demo is not in the bot build").toEqual([]);
  expect.soft(w.count("/api/state")).toBe(1);
  expect.soft(errs).toEqual([]);
  expect.soft(failed).toEqual([]);
  expect.soft(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);
  // the loading screen shows the home's own pictures: the same files, not a second size of them
  const scene = new Set(w.all.map((r) => new URL(r.url()).pathname).filter((p) => /bg_(curtain|portal)/.test(p)));
  expect.soft([...scene], "one file of the curtain and one of the portal").toHaveLength(2);
  await expect(page.locator("#lb-boot")).toHaveCount(0);
});

// The page's first script asks for the start's pictures before the game runs (src/boot/loader.js). A file it names and the
// game does not ask, or the other way round, is downloaded for nothing: every file must be asked by both (the routes
// here switch the browser's cache off, so both show).
for (const q of ["high", "lite"])
  test(`the pictures asked before the game runs are the ones the game asks (${q})`, async ({ page }) => {
    const w = watch(page);
    await installTelegram(page);
    await mockServer(page);
    await page.goto(`next/${QUERY}&q=${q}${HASH}`);
    await home(page);
    const asked = new Map<string, number>();
    for (const r of w.all) {
      const file = /\/assets\/((?:core|home|wheel)\/.+)$/.exec(new URL(r.url()).pathname)?.[1];
      if (file) asked.set(file, (asked.get(file) ?? 0) + 1);
    }
    expect(asked.size).toBeGreaterThan(10);
    expect([...asked].filter(([, n]) => n < 2)).toEqual([]);
  });

test("/api/state unreachable: «no connection» screen, then it recovers by itself when the server answers", async ({ page }) => {
  let down = true;
  await installTelegram(page);
  await mockServer(page);
  await page.route("**/api/state", (r) => (down ? r.abort("internetdisconnected") : json(r, stateBody())));
  await openGame(page);
  await expect(downShown(page)).toBeVisible({ timeout: 30_000 });
  await expect(downShown(page)).toContainText(NET_CHECK);
  await expect(page.locator("#lb-boot.lost"), "the loading scene stays behind it, its lights out").toBeVisible();
  await expect(page.locator("#lb-boot .dm-down"), "the screen stands on the scene").toBeVisible();
  down = false;
  // the screen retries every 5 s by itself
  await expect.poll(() => isReady(page), { timeout: 15_000 }).toBe(true);
  await expect(page.locator(".dm-down")).toHaveCount(0);
});

for (const wheel of ["none", "empty"] as const) {
  test(`no wheel to play (${wheel}): «nothing to win» screen, no automatic retry, the button still retries`, async ({ page }) => {
    const w = watch(page);
    await installTelegram(page);
    await mockServer(page, stateBody({ wheel }));
    await openGame(page);
    await expect(downShown(page)).toBeVisible({ timeout: 30_000 });
    await expect(downShown(page)).toContainText(EMPTY);
    await expect(downShown(page)).not.toContainText(NET_CHECK);
    await expect(downShown(page).getByRole("button", { name: "Редактор" }), "a player is not offered the editor").toBeHidden();
    const asked = w.count("/api/state");
    // measures that nothing happens: a fixed wait on purpose (the old screen retried every 5 s)
    await page.waitForTimeout(7_000);
    expect(w.count("/api/state"), "no retry timer for an empty wheel").toBe(asked);
    await downShown(page).locator("button").first().click();
    await expect.poll(() => w.count("/api/state")).toBe(asked + 1);
  });
}

test("404 from /api/wallet/history at start (the owner's switch is off): «maintenance», nowhere else to go, no retry", async ({ page }) => {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page);
  await page.route("**/api/wallet/history**", (r) => r.fulfill({ status: 404, contentType: "text/plain", body: "404: Not Found" }));
  await openGame(page);
  await expect(downShown(page)).toContainText(OFF, { timeout: 15_000 });
  await expect(downShown(page).locator("button:visible")).toHaveCount(0);
  const before = page.url(), asked = w.count("/api/state");
  // measures that nothing happens: a fixed wait on purpose
  await page.waitForTimeout(7_000);
  expect([page.url(), w.count("/api/state")]).toEqual([before, asked]);
});

test("401 from the server: «reopen from the bot» screen, no retry loop", async ({ page }) => {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page);
  for (const p of ["**/api/state", "**/api/plays/last", "**/api/wallet/history**"]) await page.route(p, (r) => json(r, UNAUTHORIZED, 401));
  await openGame(page);
  await expect(downShown(page)).toBeVisible({ timeout: 30_000 });
  await expect(downShown(page)).toContainText(AUTH);
  await expect(downShown(page)).not.toContainText(NET_CHECK);
  const asked = w.count("/api/state");
  // measures that nothing happens: a fixed wait on purpose
  await page.waitForTimeout(7_000);
  expect(w.count("/api/state"), "no retry loop after 401").toBe(asked);
  expect(new URL(page.url()).pathname).not.toBe("/");
});

test("initData older than 24 h: «reopen from the bot» screen even when the server would answer", async ({ page }) => {
  await installTelegram(page, { authAge: 25 * 3600 });
  await mockServer(page);
  await openGame(page);
  await expect(downShown(page)).toBeVisible({ timeout: 30_000 });
  await expect(downShown(page)).toContainText(AUTH);
  expect(await isReady(page)).toBe(false);
});

test("Telegram 6.4 whose setHeaderColor throws on a hex colour: the game still starts, no hex colour is sent", async ({ page }) => {
  await installTelegram(page, { version: "6.4", throwOnHexHeader: true });
  await mockServer(page);
  await openGame(page);
  await expect.poll(() => isReady(page), { timeout: 60_000 }).toBe(true);
  const hex = (await tgCalls(page)).filter((c) => c[0] === "setHeaderColor" && /^#/.test(String(c[1])));
  expect(hex, "setHeaderColor with a hex colour on a client < 6.9").toEqual([]);
});

const asksFullscreen = async (page: Page) => (await tgCalls(page)).map((c) => c[0]).filter((n) => n === "requestFullscreen" || n === "ready");
for (const platform of ["android", "android_x", "ios"])
  test(`a phone (${platform}): the whole screen is asked for once, before Telegram's own loader goes`, async ({ page }) => {
    await installTelegram(page, { platform });
    await mockServer(page);
    await openGame(page);
    await home(page);
    const calls = await asksFullscreen(page);
    expect(calls[0]).toBe("requestFullscreen");
    expect(calls.filter((n) => n === "requestFullscreen")).toHaveLength(1);
  });
for (const [why, o] of [["a computer", { platform: "tdesktop" }], ["a client older than 8.0", { version: "7.10" }]] as const)
  test(`${why}: the game stays in its window`, async ({ page }) => {
    await installTelegram(page, o);
    await mockServer(page);
    await openGame(page);
    await home(page);
    expect(await asksFullscreen(page)).not.toContain("requestFullscreen");
  });

test("over the whole screen the home's texts stay below the phone's bar and Telegram's buttons", async ({ page }) => {
  await installTelegram(page, { platform: "ios", fullscreen: { safe: 59, content: 46 } });
  await mockServer(page);
  await openGame(page);
  await home(page);
  const tops = (await texts(page)).filter((t) => !t.off).map((t) => t.y);
  expect(Math.min(...tops)).toBeGreaterThanOrEqual(59 + 46);
});

// The owner's recording 2026-12-23: the scene was hung for Telegram's sheet, stood small over a dark strip once the window had
// grown to the whole screen, and was blown up to it at the end of the loading, at every opening.
interface Place { x: number; y: number; w: number; gap: number }
/** A phone (390x844) that opens the page in its sheet (390x720) and grows it when asked. innerHeight still names the sheet for a
 *  moment after the window has grown, as on an iPhone. Every place the loading scene takes is kept in __places. */
async function phoneThatGrows(page: Page): Promise<void> {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.addInitScript(() => {
    for (const [k, v] of [["width", 390], ["height", 844]] as const) Object.defineProperty(screen, k, { get: () => v });
    let named = innerHeight;
    Object.defineProperty(window, "innerHeight", { get: () => named });
    addEventListener("resize", () => setTimeout(() => {
      named = document.documentElement.clientHeight;
      const tg = (window as unknown as { Telegram: { WebApp: { viewportHeight: number; viewportStableHeight: number } } }).Telegram.WebApp;
      tg.viewportHeight = tg.viewportStableHeight = named;
      window.visualViewport!.dispatchEvent(new Event("resize"));
    }, 100));
    const seen: Place[] = ((window as unknown as { __places: Place[] }).__places = []);
    const look = (): void => {
      const root = document.getElementById("lb-boot"), pic = root?.querySelector(".pic");
      if (root && pic) {
        const r = pic.getBoundingClientRect(), last = seen[seen.length - 1];
        const now = { x: r.left, y: r.top, w: r.width, gap: Math.max(0, root.clientHeight - r.bottom) };
        if (!last || Math.abs(last.y - now.y) + Math.abs(last.w - now.w) + Math.abs(last.gap - now.gap) > 0.01) seen.push(now);
      }
      requestAnimationFrame(look);
    };
    look();
  });
  // the window grows while the game still loads
  await page.route("**/assets/core/core*.webp", async (r) => {
    await new Promise((done) => setTimeout(done, 2_000));
    await r.continue();
  });
}
const opening = async (page: Page): Promise<Place[]> => {
  await page.setViewportSize({ width: 390, height: 720 });
  await openGame(page);
  await expect.poll(async () => (await tgCalls(page)).some((c) => c[0] === "requestFullscreen"), { timeout: 20_000 }).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await home(page);
  return page.evaluate(() => (window as unknown as { __places: Place[] }).__places);
};
const spread = (p: Place[], k: keyof Place) => Math.max(...p.map((o) => o[k])) - Math.min(...p.map((o) => o[k]));

test("a phone's window grows to the whole screen under the loading screen: its scene covers it all the time and does not grow", async ({ page }) => {
  await allFrames(page);
  await installTelegram(page, { platform: "ios", fullscreen: { safe: 47, content: 46 } });
  await mockServer(page);
  await phoneThatGrows(page);
  const first = await opening(page);
  // (under a pixel: the pictures' sizes are whole numbers)
  expect(Math.max(...first.map((p) => p.gap)), `no strip under the scene: ${JSON.stringify(first)}`).toBeLessThan(1);
  expect(spread(first, "w"), "the scene keeps its size").toBeLessThanOrEqual(1);
  // the same slide as in any window not opened in yet (tests/e2e/boot-handoff.spec.ts FIRST)
  expect(spread(first, "y"), "the first opening slides a little at most").toBeLessThanOrEqual(20);
  // the home's place is known now
  await page.goto("about:blank");
  const again = await opening(page);
  expect(Math.max(...again.map((p) => p.gap))).toBeLessThan(1);
  for (const k of ["x", "y", "w"] as const) expect(spread(again, k), `the second opening: nothing moves (${k})`).toBeLessThanOrEqual(0.5);
});

test("once the game is up the last of the light comes in its time: every bulb lit, the room bright, nothing waited for after it", async ({ page }) => {
  // what the loading screen has still to play at that moment, read as it starts it
  await page.addInitScript(() => {
    type Boot = { step(name: string, part?: number): void };
    let boot: Boot;
    Object.defineProperty(window, "lbBoot", { get: () => boot, set: (b: Boot) => {
      const step = b.step;
      b.step = (name, part) => {
        step(name, part);
        if (name !== "home" || part !== undefined) return;
        const left: number[] = [], end = new Map<Element, unknown>();
        for (const a of document.getAnimations()) {
          const e = a.effect as KeyframeEffect;
          if (!e.target?.matches("#lb-boot .b, #lb-boot .dark")) continue;
          left.push((Number(e.getComputedTiming().endTime) - Number(a.currentTime ?? 0)) / a.playbackRate);
          end.set(e.target, e.getKeyframes().at(-1)!.opacity);
        }
        const bulbs = [...document.querySelectorAll("#lb-boot .b")];
        (window as unknown as { __end: unknown }).__end = { ms: Math.max(...left), dim: bulbs.filter((x) => end.get(x) !== "1").length, bulbs: bulbs.length, dark: end.get(document.querySelector("#lb-boot .dark")!) };
      };
      boot = b;
    } });
  });
  await installTelegram(page);
  await mockServer(page);
  await openGame(page);
  await home(page);
  const end = await page.evaluate(() => (window as unknown as { __end: { ms: number; dim: number; bulbs: number; dark: string } }).__end);
  expect(end.ms, "the player waits for the light no longer than this").toBeLessThanOrEqual(bootLook.end.litMs + 1);
  expect(end.bulbs).toBeGreaterThan(0);
  expect({ dim: end.dim, dark: end.dark }, "all the bulbs lit, no dark left").toEqual({ dim: 0, dark: "0" });
});

test("the light behind the wheel never burns before the wheel stands over it", async ({ page }) => {
  await allFrames(page);
  await page.addInitScript(() => {
    const seen: { wheel: number; aura: number }[] = ((window as unknown as { __entrance: unknown }).__entrance = []);
    const look = (): void => {
      const now = (window as unknown as { __probe?: { hook(n: string): { wheel: number; aura: number } | undefined } }).__probe?.hook("homeEntrance");
      if (now) seen.push(now);
      requestAnimationFrame(look);
    };
    look();
  });
  await installTelegram(page);
  await mockServer(page);
  await openGame(page);
  await home(page);
  const entrance = () => page.evaluate(() => (window as unknown as { __entrance: { wheel: number; aura: number }[] }).__entrance);
  // the last frame that looked may be of just before the light came up whole (CI 2026-12-25)
  await expect.poll(async () => (await entrance()).at(-1), { message: "the home at rest has its light" }).toEqual({ wheel: 1, aura: 1 });
  const seen = await entrance();
  expect(seen[0], "both wait for the loading screen to go").toEqual({ wheel: 0, aura: 0 });
  expect(seen.filter((s) => s.aura > 0 && s.wheel < 1), "the light with a wheel still growing").toEqual([]);
});

test("a slow start (the pictures take long): the loading screen at once, the light comes up as the game loads, no words on it, then the home", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  // the first atlas answers only after 6 s
  await page.route("**/assets/core/core*.webp", async (r) => {
    await new Promise((done) => setTimeout(done, 6_000));
    await r.continue();
  });
  // the dark over the stage as the page draws it, from its first frame on: a busy machine's first look from outside may come when the
  // light is up as far as it goes without the pictures
  await page.addInitScript(() => {
    const seen: number[] = ((window as unknown as { __dark: number[] }).__dark = []);
    const look = (): void => {
      const el = document.querySelector("#lb-boot .dark");
      if (el) seen.push(+getComputedStyle(el).opacity);
      requestAnimationFrame(look);
    };
    look();
  });
  await openGame(page);
  await expect.poll(async () => (await tgCalls(page)).some((c) => c[0] === "ready")).toBe(true);
  const boot = page.locator("#lb-boot");
  await expect(boot).toBeVisible();
  expect((await boot.innerText()).trim(), "no words, no step's code").toBe("");
  // the light is the room's: the dark over the stage thins as the game loads (never to nothing before the game is up)
  const dark = () => page.evaluate(() => (window as unknown as { __dark: number[] }).__dark);
  await expect.poll(async () => (await dark()).at(-1)! < (await dark())[0]).toBe(true);
  expect((await dark()).at(-1), "not all the light before the pictures are here").toBeGreaterThan(0);
  expect(await isReady(page)).toBe(false);
  // the light is the loading itself: the share of the way is on the screen, and it never reads «done» before the game is up
  const way = () => boot.evaluate((el) => 1 - +el.style.getPropertyValue("--d"));
  expect(await way(), "not all the way before the pictures are here").toBeLessThan(1);
  expect(await boot.evaluate((el) => el.classList.contains("fin"))).toBe(false);
  // the shimmer is the browser's own (it goes on while the game's script is busy): the lit garland twinkles on the compositor
  expect(await boot.locator(".grp").first().evaluate((el) => el.getAnimations().map((x) => x.playState))).toEqual(["running"]);
  await home(page);
  await expect(boot).toHaveCount(0);
  await expect(page.locator(".dm-down")).toHaveCount(0);
});

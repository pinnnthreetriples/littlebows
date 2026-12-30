// The analytics events (services/events.ts): sent only when the server takes them (/api/state `events`), in batches to
// /api/events with Telegram's sign-in, when the page hides; the words and numbers the server's list knows (webapp/events.py).
import { test, expect, type Page } from "@playwright/test";
import { enter, server, until } from "./reelsPage";
import { home, installTelegram, json, mockServer, openGame, settle, spinOnce, stateBody, tapLabel, watch } from "./tg";

interface Sent { auth: string; events: { name: string; props: Record<string, unknown>; ago: number }[] }

async function open(page: Page, events: boolean | undefined): Promise<{ sent: Sent[]; w: ReturnType<typeof watch> }> {
  const sent: Sent[] = [];
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page, stateBody(events === undefined ? {} : { events }));
  await page.route("**/api/events", async (r) => {
    sent.push({ auth: r.request().headers()["authorization"] ?? "", events: JSON.parse(r.request().postData() ?? "{}").events });
    await r.fulfill({ status: 204 });
  });
  await openGame(page);
  await home(page);
  return { sent, w };
}

/** The page hides (the player switched away): what waits is sent. */
const hide = (page: Page) => page.evaluate(() => {
  Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
});
const names = (sent: Sent[]) => sent.flatMap((s) => s.events.map((e) => e.name));
const find = (sent: Sent[], name: string) => sent.flatMap((s) => s.events).find((e) => e.name === name);

test("events taken: the start, the screens and a spin go in batches with the sign-in", async ({ page }) => {
  const { sent, w } = await open(page, true);
  await hide(page);
  await expect.poll(async () => {
    await hide(page);
    return names(sent);
  }, { timeout: 10_000 }).toEqual(expect.arrayContaining(["page_open", "assets_ready", "game_ready", "game_shown"]));
  const ready = find(sent, "game_ready")!;
  expect(ready.props.platform).toBe("android");
  expect(ready.props.load_ms as number).toBeGreaterThan(0);
  expect(["lite", "low", "high", "ultra"]).toContain(ready.props.quality);
  // the whole wait, with the loading screen's ending; a phone that had never opened the game
  const shown = find(sent, "game_shown")!.props;
  expect(shown).toMatchObject({ first: true, platform: "android", quality: ready.props.quality });
  expect(shown.ms as number).toBeGreaterThanOrEqual(ready.props.load_ms as number);
  expect(find(sent, "page_open")!.props.tg_version).toMatch(/^\d+\.\d+$/);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await expect.poll(async () => {
    await hide(page);
    return names(sent);
  }, { timeout: 45_000 }).toEqual(expect.arrayContaining(["scene_view", "game_start", "game_finish"]));
  const views = sent.flatMap((s) => s.events).filter((e) => e.name === "scene_view").map((e) => e.props);
  expect(views.slice(0, 2)).toEqual([{ scene: "home", from: "boot" }, { scene: "wheel", from: "home" }]);
  expect(find(sent, "game_start")!.props).toEqual({ game: "wheel", paid: false });
  const finish = find(sent, "game_finish")!;
  expect(finish.props.game).toBe("wheel");
  expect(finish.props.ms as number).toBeGreaterThan(0);
  for (const s of sent) {
    expect(s.auth).toMatch(/^tma /);
    expect(s.events.length).toBeLessThanOrEqual(25);
    for (const e of s.events) expect(e.ago).toBeGreaterThanOrEqual(0);
  }
});

test("events not taken (no key on the server): nothing is sent", async ({ page }) => {
  const { sent, w } = await open(page, undefined);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await hide(page);
  await page.waitForTimeout(1500);
  expect(sent).toEqual([]);
});

test("a sampled session: the frames of the home and of the first spin, and a tap on nothing", async ({ page }) => {
  // one session in ten is sampled: this one is
  await page.addInitScript(() => {
    (globalThis as { __lbSample?: boolean }).__lbSample = true;
  });
  const { sent, w } = await open(page, true);
  // the super prize's bar at the bottom: it shows, it does not answer a tap
  await page.mouse.click(195, 780);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await expect.poll(async () => {
    await hide(page);
    return names(sent);
  }, { timeout: 45_000 }).toEqual(expect.arrayContaining(["game_finish", "perf_summary", "dead_tap"]));
  const looks = () => sent.flatMap((s) => s.events).filter((e) => e.name === "perf_summary").map((e) => e.props);
  await expect.poll(async () => {
    await hide(page);
    return looks().map((p) => p.scene);
  }, { timeout: 15_000 }).toContain("wheel");
  // the home's was sent as he went to the wheel, once
  expect(looks().map((p) => p.scene)).toEqual(["home", "wheel"]);
  for (const p of looks()) {
    expect(["lt20", "20_30", "30_45", "45_55", "55_up"]).toContain(p.fps_p95);
    // (a slow machine shows few of the home before he goes on: that is told too)
    expect(p.frames as number).toBeGreaterThan(p.scene === "wheel" ? 10 : 0);
    expect(p.over_18 as number).toBeLessThanOrEqual(p.frames as number);
    expect(p.over_50 as number).toBeLessThanOrEqual(p.over_18 as number);
  }
  const tap = find(sent, "dead_tap")!.props;
  expect(tap).toEqual({ scene: "home", x: 50, y: 92 });
  // the taps that hit something (the wheel that opened the game, its hub) are not dead ones
  expect(names(sent).filter((n) => n === "dead_tap")).toHaveLength(1);
});

test("a sampled session on a very slow phone: the home's few frames are told too", async ({ page }) => {
  await page.addInitScript(() => {
    (globalThis as { __lbSample?: boolean }).__lbSample = true;
  });
  await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: 20 });
  const { sent } = await open(page, true);
  // (not at once: a screen only passed through is not told)
  await page.waitForTimeout(1000);
  await expect.poll(async () => {
    await hide(page);
    return find(sent, "perf_summary")?.props.scene;
  }, { timeout: 15_000 }).toBe("home");
});

test("not enough stars for a spin: the sheet's opening is counted with what is missing", async ({ page }) => {
  const { sent, w } = await open(page, true);
  // the server says the stars ran out (the wallet the page had was older)
  await page.route("**/api/play", (r) => json(r, { error: "no_stars", message: "Не хватает звёзд" }, 400));
  await page.route("**/api/state", (r) => json(r, stateBody({ tries: 0, stars: 5, free: false, events: true })));
  await spinOnce(page, () => w.count("/api/play") > 0);
  await expect.poll(async () => {
    await hide(page);
    return names(sent);
  }, { timeout: 15_000 }).toContain("short_open");
  expect(find(sent, "short_open")!.props.what).toBe("stars");
});

test("only neutral spins, then the demo buy button: one visit and one click", async ({ page }) => {
  const sent: Sent[] = [];
  const w = watch(page);
  await server(page, { tries: 0, stars: 0, keys: 0 });
  await page.route("**/api/state", (r) => json(r, stateBody({ events: true, reels: true, free: false, tries: 0 })));
  await page.route("**/api/events", (r) => {
    sent.push(r.request().postDataJSON());
    return r.fulfill({ status: 204 });
  });
  await enter(page);
  await settle(page);
  for (let i = 0; i < 2; i++) {
    await tapLabel(page, "gem");
    await until(page, (r) => r.spinMode === "demo", "demo started");
    await until(page, (r) => !r.busy, "demo stopped");
  }
  expect(w.count("/api/reels/spin")).toBe(0);
  await tapLabel(page, "demoBadge");
  await hide(page);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await expect.poll(() => names(sent).filter((n) => n.startsWith("reels_")).sort()).toEqual(["reels_demo_buy", "reels_visit"]);
  const visit = find(sent, "reels_visit")!, buy = find(sent, "reels_demo_buy")!;
  expect(visit.props).toMatchObject({ spins: 0, demo_spins: 2, runs: 0, cost: 0, n_empty: 0 });
  expect(buy.props).toEqual({ demo_spins: 2, ms: expect.any(Number) });
  expect(buy.props.ms as number).toBeGreaterThan(0);
  expect(visit.ago).toBeGreaterThan(buy.ago);
});

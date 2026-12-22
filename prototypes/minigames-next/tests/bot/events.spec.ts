// The analytics events (services/events.ts): sent only when the server takes them (/api/state `events`), in batches to
// /api/events with Telegram's sign-in, when the page hides; the words and numbers the server's list knows (webapp/events.py).
import { test, expect, type Page } from "@playwright/test";
import { home, installTelegram, json, mockServer, openGame, spinOnce, stateBody, watch } from "./tg";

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
  await expect.poll(() => names(sent), { timeout: 10_000 }).toEqual(expect.arrayContaining(["page_open", "assets_ready", "game_ready"]));
  const ready = find(sent, "game_ready")!;
  expect(ready.props.platform).toBe("android");
  expect(ready.props.load_ms as number).toBeGreaterThan(0);
  expect(["lite", "low", "high", "ultra"]).toContain(ready.props.quality);
  expect(find(sent, "page_open")!.props.tg_version).toMatch(/^\d+\.\d+$/);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await expect.poll(async () => {
    await hide(page);
    return names(sent);
  }, { timeout: 45_000 }).toEqual(expect.arrayContaining(["scene_view", "game_start", "game_finish"]));
  const views = sent.flatMap((s) => s.events).filter((e) => e.name === "scene_view").map((e) => e.props);
  expect(views.slice(0, 2)).toEqual([{ scene: "home", from: "boot" }, { scene: "wheel", from: "home" }]);
  expect(find(sent, "game_start")!.props).toEqual({ game: "wheel", paid: false, play: expect.any(Number) });
  expect(ready.props.build, "which build the page is").toMatch(/^[\w-]{8}$/);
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

test("a sampled session: the first spin's frames and a tap on nothing", async ({ page }) => {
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
  const perf = find(sent, "perf_summary")!.props;
  expect(perf.scene).toBe("wheel");
  expect(["lt20", "20_30", "30_45", "45_55", "55_up"]).toContain(perf.fps_p95);
  expect(perf.frames as number).toBeGreaterThan(10);
  const tap = find(sent, "dead_tap")!.props;
  expect(tap).toEqual({ scene: "home", x: 50, y: 92 });
  // the taps that hit something (the wheel that opened the game, its hub) are not dead ones
  expect(names(sent).filter((n) => n === "dead_tap")).toHaveLength(1);
});

test("not enough stars for a spin: the sheet's opening is counted with what is missing", async ({ page }) => {
  const { sent, w } = await open(page, true);
  // the server says the stars ran out (the wallet the page had was older)
  await page.route("**/api/play", (r) => json(r, { error: "no_stars", message: "Не хватает звёзд" }, 400));
  await spinOnce(page, () => w.count("/api/play") > 0);
  await expect.poll(async () => {
    await hide(page);
    return names(sent);
  }, { timeout: 15_000 }).toContain("short_open");
  expect(find(sent, "short_open")!.props).toMatchObject({ what: "stars", scene: "wheel" });
});

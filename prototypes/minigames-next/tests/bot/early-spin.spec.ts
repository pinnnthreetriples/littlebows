// A player quicker than the turbo's pictures. The start does not wait for them (art.ts, the bundle "turbo"): the home asks for them
// right after it (scenes/home.ts `build`), and the first press on the ruby waits for them if they are still on their way
// (`turboReady`). Here they are held back: the camera comes into the game all the same, no play is asked and nothing turns before
// they are in, and then the spin shows the whole button «ЖМИ!» as soon as its camera stands, as in any other spin. What the home fetches
// for later (the prize window's pictures, the secret room's slide) waits behind them: side by side they made the first play 9 s later.
// The turbo's code is a piece of its own that comes with the pictures (games/wheel/turboPiece.ts): without it the press waits the same way.
import { test, expect, type Page } from "@playwright/test";
import { entries, errors, holdable, installTelegram, mockServer, openGame, toasts, watch } from "./tg";

interface Show { camSettled: boolean; z: number; meterVisible: boolean; wheel: { x: number; y: number } }
/** one drawn frame: the camera of the spin (0 before it), whether it stands, the button, the wheel's middle */
interface Frame { t: number; z: number; settled: boolean; bar: boolean; y: number }
type Win = { __probe?: { hook(n: string): Show | undefined; stage(): Node }; __rec: Frame[]; __hold?: (ms: number) => void };
interface Node { label?: string; visible: boolean; children?: Node[]; texture?: { source?: { width: number; destroyed: boolean; resource: unknown } } }

const PICTURES = "**/assets/turbo/**", CODE = "**/assets/turbo-*.js";
/** The turbo's pictures (or its code) wait for `free()`; `held` says whether the page has asked for them. */
async function holdTurbo(page: Page, what = PICTURES): Promise<{ held(): boolean; free(): void }> {
  let free = (): void => {}, asked = false;
  const gate = new Promise<void>((go) => (free = go));
  await page.route(what, async (r) => {
    asked = true;
    await gate;
    await r.continue().catch(() => undefined); // the page may be closed by then
  });
  return { held: () => asked, free: () => free() };
}

/** ms of the game's clock from one written frame to another: a frame over 250 ms counts as 33 (core/loop.ts, lagSmoothing) */
const played = (rec: Frame[], from: number, to: number): number =>
  rec.slice(from + 1, to + 1).reduce((ms, f, i) => ms + (f.t - rec[from + i].t > 250 ? 33 : f.t - rec[from + i].t), 0);

const show = (page: Page) => page.evaluate(() => (window as unknown as Win).__probe?.hook("spinShow"));
/** longer than the whole way of the spin's camera (1.36 s, src/design/parts/spin.ts) */
const PAUSE = 2000;
/** Taps the wheel the moment the loading screen is off the page; from then on every frame is written down. A page that can hold its
 *  frames (`holdable`) stops for PAUSE in the first one of the spin's camera. */
async function tapAtOnce(page: Page): Promise<void> {
  await page.waitForFunction(() => document.documentElement.classList.contains("ready") && !document.getElementById("lb-boot"), null, { timeout: 60_000 });
  await page.evaluate((pause) => {
    const w = window as unknown as Win;
    w.__rec = [];
    const look = (): void => {
      const s = w.__probe?.hook("spinShow");
      if (s && !s.camSettled && w.__rec.at(-1)?.settled) w.__hold?.(pause);
      if (s) w.__rec.push({ t: performance.now(), z: s.z, settled: s.camSettled, bar: s.meterVisible, y: s.wheel.y });
      requestAnimationFrame(look);
    };
    look();
  }, PAUSE);
  await page.mouse.click(195, 376);
}
/** The camera has come into the game: the wheel's middle no longer moves and is off its home place. */
async function inGame(page: Page): Promise<void> {
  // the home place was written down before the tap: a busy page would answer now only once the camera has arrived
  const from = await page.evaluate(() => (window as unknown as Win).__rec[0].y);
  let last = from, still = 0;
  await expect.poll(async () => {
    const y = (await show(page))!.wheel.y;
    still = Math.abs(y - last) < 0.5 && Math.abs(y - from) > 1 ? still + 1 : 0;
    last = y;
    return still >= 3;
  }, { timeout: 15_000, intervals: [100], message: "the camera is in the game" }).toBe(true);
}
const press = async (page: Page): Promise<void> => {
  const at = (await show(page))!.wheel;
  await page.mouse.click(at.x, at.y);
};

test("a tap right after the opening, the turbo's pictures on a slow net: the camera comes in, the spin waits for them and shows the whole button", async ({ page }) => {
  const errs = errors(page), w = watch(page);
  // the player's clock: on the wall clock a pause of the drawing longer than the whole way of the camera (no GPU on CI) hid it from the
  // written frames, while a player still sees all of it after the pause (red on main 2026-12-23): it is made here on purpose
  await holdable(page);
  await installTelegram(page, { playersClock: true });
  await mockServer(page);
  const turbo = await holdTurbo(page);
  const later: string[] = [];
  page.on("request", (r) => /\/assets\/(win|night|room|portal)\//.test(r.url()) && later.push(r.url()));
  await openGame(page);
  await tapAtOnce(page);
  expect(turbo.held(), "the home has asked for the turbo's pictures by itself").toBe(true);
  await inGame(page);
  await press(page);
  // measures that nothing begins without them: a fixed wait on purpose
  await page.waitForTimeout(1500);
  expect(w.count("/api/play"), "no play before the button can be shown").toBe(0);
  expect((await show(page))!.z, "the spin's camera has not begun").toBe(0);
  expect(later, "pictures for later that take the turbo's place on the line").toEqual([]);
  turbo.free();
  await expect.poll(() => w.count("/api/play"), { timeout: 10_000 }).toBe(1);
  await expect.poll(async () => (await show(page))!.meterVisible, { timeout: 30_000, message: "the button is on the screen" }).toBe(true);
  // every layer of the button has its picture (its source: the charge's own frame is 1 px wide while it is empty)
  const layers = await page.evaluate(() => {
    const out = { all: 0, empty: [] as string[] };
    const find = (n: Node): Node | undefined => (n.label === "turboButton" ? n : (n.children ?? []).map(find).find(Boolean));
    const walk = (n: Node, path = ""): void => {
      // (a Graphics has a method of this name, not a picture)
      if (typeof n.texture === "object") {
        const src = n.texture.source;
        out.all++;
        if (!src || src.width <= 1 || src.destroyed || !src.resource) out.empty.push(path);
      }
      (n.children ?? []).forEach((c, i) => walk(c, `${path}/${c.label || i}`));
    };
    walk(find((window as unknown as Win).__probe!.stage())!);
    return out;
  });
  expect(layers.all, "the button's layers").toBeGreaterThan(40);
  expect(layers.empty, "layers without a picture").toEqual([]);
  // the frames of the spin: its camera goes from its first step to its rest without a stop, and the button follows at once
  const rec = await page.evaluate(() => (window as unknown as Win).__rec);
  const go = rec.findIndex((f) => !f.settled), stand = rec.findIndex((f, i) => i > go && f.settled), bar = rec.findIndex((f) => f.bar);
  expect(go, "the camera of the spin moved").toBeGreaterThan(0);
  expect(stand, "the camera has come to its rest by the time the button is there").toBeGreaterThan(go);
  expect(Math.max(...rec.map((f, i) => (i ? f.t - rec[i - 1].t : 0))), "the picture did stop on the way").toBeGreaterThan(PAUSE - 100);
  expect(stand - go, "frames of the camera's way: the game's clock waited for the pause (core/loop.ts, lagSmoothing)").toBeGreaterThan(3);
  expect(bar, "the button comes once the camera stands").toBeGreaterThanOrEqual(stand);
  expect(played(rec, stand, bar), "ms from the camera's rest to the button").toBeLessThan(700);
  expect(errs).toEqual([]);
});

for (const [name, what] of [["pictures do", PICTURES], ["code does", CODE]]) test(`the turbo's ${name} not come at all: the press says there is no connection, no try is spent, and the next press spins`, async ({ page }) => {
  const errs = errors(page), w = watch(page);
  await installTelegram(page);
  await mockServer(page);
  const turbo = await holdTurbo(page, what);
  await openGame(page);
  await tapAtOnce(page);
  expect(turbo.held(), "the home has asked for it by itself").toBe(true);
  await inGame(page);
  await press(page);
  await expect.poll(async () => (await toasts(page)).join(" | "), { timeout: 15_000 }).toMatch(/Нет связи/);
  expect(w.count("/api/play"), "no try spent").toBe(0);
  turbo.free();
  await expect.poll(async () => {
    if (!w.count("/api/play")) await press(page);
    return w.count("/api/play");
  }, { timeout: 15_000, intervals: [1000] }).toBe(1);
  await expect.poll(async () => (await show(page))!.meterVisible, { timeout: 15_000 }).toBe(true);
  // (a press that did not wait would trip over what is missing and say the same words)
  expect(errs, "refused, not broken").toEqual([]);
});

test("the turbo's pictures fail: no play is asked, the page starts over like for any lost piece", async ({ page }) => {
  const w = watch(page), opened = entries(page);
  await installTelegram(page);
  await mockServer(page);
  await page.route(PICTURES, (r) => r.abort("failed"));
  await openGame(page);
  await tapAtOnce(page);
  await inGame(page);
  await press(page);
  await expect.poll(() => opened.length, { timeout: 30_000, message: "the page opens again" }).toBe(2);
  expect(w.count("/api/play"), "no try spent").toBe(0);
});

test("the turbo's code fails once: the page starts over by itself like for any lost piece, no try is spent, and the press spins there", async ({ page }) => {
  const w = watch(page), opened = entries(page);
  await installTelegram(page);
  await mockServer(page);
  let failed = 0;
  await page.route(CODE, (r) => (failed++ ? r.continue() : r.abort("failed")));
  await openGame(page);
  await expect.poll(() => opened.length, { timeout: 30_000, message: "the page opens again" }).toBe(2);
  await tapAtOnce(page);
  await inGame(page);
  expect(w.count("/api/play"), "no try spent").toBe(0);
  await press(page);
  await expect.poll(() => w.count("/api/play"), { timeout: 15_000 }).toBe(1);
  await expect.poll(async () => (await show(page))!.meterVisible, { timeout: 15_000 }).toBe(true);
  expect(opened.length, "started over once").toBe(2);
});

// A spin against a shaky server (contract C6, rows "Spin: network error or 502/503/504" and "Spin: 400"):
// re-sent with the same request_id after ~1.5 s and ~3.5 s, never «Error <n>» in the toast.
import { test, expect, type Page } from "@playwright/test";
import { allFrames, TOO_OFTEN, home, installTelegram, json, mockServer, openGame, playBody, spinOnce, toasts, watch, type Hit } from "./tg";

async function ready(page: Page): Promise<ReturnType<typeof watch>> {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page);
  return w;
}

const ids = (hits: Hit[]) => hits.map((h) => h.body?.request_id);
const gaps = (hits: Hit[]) => hits.slice(1).map((h, i) => h.at - hits[i].at);
const noErrorToast = async (page: Page) => expect((await toasts(page)).filter((t) => /Error/i.test(t)), "a toast with «Error»").toEqual([]);

test("spin: the network drops twice, then the play goes through with the same request_id after a backoff", async ({ page }) => {
  const w = await ready(page);
  let n = 0;
  await page.route("**/api/play", (r) => (++n <= 2 ? r.abort("internetdisconnected") : json(r, playBody())));
  await openGame(page);
  await home(page);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await expect.poll(() => w.count("/api/play"), { timeout: 20_000 }).toBe(3);
  const hits = w.of("/api/play");
  expect(new Set(ids(hits)).size, "one request_id for every resend").toBe(1);
  expect(ids(hits)[0]).toBeTruthy();
  const [g1, g2] = gaps(hits);
  expect(g1, "first resend after ~1.5 s").toBeGreaterThanOrEqual(1000);
  expect(g2, "second resend after ~3.5 s").toBeGreaterThanOrEqual(2500);
  await page.waitForTimeout(1500);
  await noErrorToast(page);
});

test("spin: 502 then 200 — resent after a backoff with the same request_id, no «Error 502»", async ({ page }) => {
  const w = await ready(page);
  let n = 0;
  await page.route("**/api/play", (r) => (++n === 1 ? r.fulfill({ status: 502, contentType: "text/html", body: "<html>Bad gateway</html>" }) : json(r, playBody())));
  await openGame(page);
  await home(page);
  await spinOnce(page, () => w.count("/api/play") > 0);
  await expect.poll(() => w.count("/api/play"), { timeout: 15_000 }).toBe(2);
  const hits = w.of("/api/play");
  expect(new Set(ids(hits)).size).toBe(1);
  expect(gaps(hits)[0], "resend after ~1.5 s").toBeGreaterThanOrEqual(1000);
  await page.waitForTimeout(1500);
  await noErrorToast(page);
});

test("spin: every try fails — state and the last play are read again, the toast speaks of the network", async ({ page }) => {
  const w = await ready(page);
  await page.route("**/api/play", (r) => r.abort("internetdisconnected"));
  await openGame(page);
  await home(page);
  const [state0, last0] = [w.count("/api/state"), w.count("/api/plays/last")];
  await spinOnce(page, () => w.count("/api/play") > 0);
  await expect.poll(() => w.count("/api/play"), { timeout: 15_000 }).toBe(3);
  await expect.poll(async () => (await toasts(page)).join(" | "), { timeout: 10_000 }).toMatch(/Нет связи/);
  await expect.poll(() => w.count("/api/state"), { timeout: 10_000 }).toBeGreaterThan(state0);
  await expect.poll(() => w.count("/api/plays/last"), { timeout: 10_000 }).toBeGreaterThan(last0);
  expect(new Set(ids(w.of("/api/play"))).size).toBe(1);
  await noErrorToast(page);
});

test("spin: 400 with the server's message (cooldown) — that message in the toast, no resend, state read again", async ({ page }) => {
  const w = await ready(page);
  await page.route("**/api/play", (r) => json(r, TOO_OFTEN, 400));
  await openGame(page);
  await home(page);
  const state0 = w.count("/api/state");
  await spinOnce(page, () => w.count("/api/play") > 0);
  await expect.poll(async () => (await toasts(page)).join(" | "), { timeout: 10_000 }).toContain(TOO_OFTEN.message);
  await expect.poll(() => w.count("/api/state"), { timeout: 10_000 }).toBeGreaterThan(state0);
  // (on a busy machine `spinOnce` taps twice, and the second tap is a play of its own: what must not come is the refused one again)
  const asked = w.count("/api/play");
  // measures that nothing is resent: a fixed wait on purpose (a resend would come within ~5 s)
  await page.waitForTimeout(5_000);
  expect(w.count("/api/play"), "a refusal is final").toBe(asked);
  expect(new Set(ids(w.of("/api/play"))).size, "no play is asked for twice").toBe(asked);
});

test("spin: the win's own sparks leave room for its coins (a trail counted in seconds, not in milliseconds)", async ({ page }) => {
  allFrames(page.context());
  const w = await ready(page);
  await openGame(page);
  await home(page);
  await page.evaluate(() => {
    type N = { label?: string; count?: number; live?: { flipY: boolean; vf: number }[]; children?: N[] };
    const g = window as unknown as { __probe: { stage(): N }; __fx: { all: number; coins: number } };
    g.__fx = { all: 0, coins: 0 };
    const walk = (c: N, win: boolean): void => {
      if (win && c.label === "particles") {
        g.__fx.all = Math.max(g.__fx.all, c.count ?? 0);
        g.__fx.coins = Math.max(g.__fx.coins, (c.live ?? []).filter((p) => p.vf && !p.flipY).length);
      }
      for (const k of c.children ?? []) walk(k, win || c.label === "win");
    };
    const look = (): void => (walk(g.__probe.stage(), false), void requestAnimationFrame(look));
    look();
  });
  await spinOnce(page, () => w.count("/api/play") > 0);
  const fx = () => page.evaluate(() => (window as unknown as { __fx: { all: number; coins: number } }).__fx);
  await expect.poll(async () => (await fx()).coins, { timeout: 40_000, message: "coins fly out of the win" }).toBeGreaterThan(0);
  expect((await fx()).all, "particles at once: far from the emitter's limit of 700").toBeLessThan(300);
});

// The error reports (services/errors.ts, services/sentry.ts): Sentry is a piece of its own, fetched only after the home is
// ready and only when the server takes reports (/api/state `reports`); the errors before it are kept by the page's first
// script (src/boot/early.js) and sent then. Everything goes to /report on the bot's own site (webapp/tunnel.py).
import { test, expect, type Page, type Request } from "@playwright/test";
import { downShown, home, installTelegram, mockServer, openGame, stateBody } from "./tg";

interface Sent { at: number; auth: string; body: string }

async function open(page: Page, reports: boolean | undefined): Promise<{ sent: Sent[]; chunk: () => number | null }> {
  const sent: Sent[] = [];
  let chunkAt: number | null = null;
  page.on("request", (r: Request) => {
    if (/\/assets\/sentry-[\w-]+\.js$/.test(new URL(r.url()).pathname)) chunkAt ??= Date.now();
  });
  await installTelegram(page);
  // an error before the reports start: kept by the early script
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      setTimeout(() => {
        throw new Error("early boom");
      });
    });
  });
  await mockServer(page, stateBody(reports === undefined ? {} : { reports }));
  await page.route("**/report", async (r) => {
    sent.push({ at: Date.now(), auth: r.request().headers()["authorization"] ?? "", body: r.request().postData() ?? "" });
    await r.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await openGame(page);
  await home(page);
  return { sent, chunk: () => chunkAt };
}

/** ms from the home being ready to the start of Sentry's piece, by the page's own clock. Ready is the mark "lb-ready", or the moment
 *  the page asked for the tests' own probe: a player's page has no probe and sets the mark right there (main.ts), and on a busy
 *  machine that piece came later than the home's first rest. */
const afterReady = (page: Page) => page.evaluate(() => {
  const asked = (name: RegExp) => performance.getEntriesByType("resource").find((e) => name.test(e.name))?.startTime;
  const piece = asked(/\/assets\/sentry-[\w-]+\.js$/), probe = asked(/\/assets\/probePage-[\w-]+\.js$/), ready = performance.getEntriesByName("lb-ready")[0];
  return piece !== undefined && probe !== undefined && ready ? piece - Math.min(ready.startTime, probe) : null;
});

test("reports taken: Sentry comes after the home, sends the early error and a later one, with the sign-in", async ({ page }) => {
  const { sent, chunk } = await open(page, true);
  await expect.poll(chunk, { timeout: 30_000 }).not.toBeNull();
  // the page records the piece only once it has finished loading, which on a slow runner is a while after the request
  await expect.poll(() => afterReady(page), { timeout: 30_000 }).not.toBeNull();
  // nothing of Sentry before the home was ready
  expect(await afterReady(page)).toBeGreaterThan(0);
  await expect.poll(() => sent.some((s) => s.body.includes("early boom")), { timeout: 20_000 }).toBe(true);
  await page.evaluate(() => setTimeout(() => {
    throw new Error("later boom");
  }));
  await expect.poll(() => sent.some((s) => s.body.includes("later boom")), { timeout: 20_000 }).toBe(true);
  for (const s of sent) {
    expect(s.auth).toMatch(/^tma /);
    // the placeholder DSN: the page carries no Sentry key (the server swaps it)
    expect(s.body.split("\n")[0]).toContain("report.invalid");
  }
  const event = JSON.parse(sent.find((s) => s.body.includes("later boom"))!.body.split("\n")[2]);
  expect(event.tags.scene).toBe("home");
  expect(event.breadcrumbs ?? []).toEqual([]);
});

test("reports not taken (an older server says nothing): no Sentry, nothing sent", async ({ page }) => {
  const { sent, chunk } = await open(page, undefined);
  await page.evaluate(() => setTimeout(() => {
    throw new Error("later boom");
  }));
  await page.waitForTimeout(6000);
  expect(chunk()).toBeNull();
  expect(sent).toEqual([]);
});

test("the start breaks (no WebGL): the start-failure screen, and the error is sent at once", async ({ page }) => {
  const sent: string[] = [];
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return /webgl/.test(kind) ? null : (get as (...a: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof get;
    Object.defineProperty(navigator, "gpu", { value: undefined });
  });
  await installTelegram(page);
  await mockServer(page, stateBody({ reports: true }));
  await page.route("**/report", async (r) => {
    sent.push(r.request().postData() ?? "");
    await r.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await openGame(page);
  await expect(downShown(page)).toContainText("Игра не загрузилась", { timeout: 30_000 });
  await expect.poll(() => sent.length, { timeout: 20_000 }).toBeGreaterThan(0);
  expect(sent.join("\n")).toContain('"exception"');
});

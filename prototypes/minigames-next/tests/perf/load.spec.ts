// How the bot's build loads and rests (`npm run build:bot && npm run perf`; not part of CI: its numbers are for the PR's
// «До / После», measured on one machine). Per quality level, on a mobile-like network (PERF_RTT ms, PERF_KBPS kbit/s):
// the cold open (seconds and bytes until the home is ready, then 9 s later), frames a second at rest on the home and the
// profile, the home's texture memory, and the second open (the page's 304 and the files from the browser's cache).
// One line per level: PERF {...}.
import { test, type Page } from "@playwright/test";
import { HASH, installTelegram, playBody, QUERY, roomSpinBody, stateBody } from "../bot/tg";

const LEVELS = (process.env.PERF_Q ?? "high,low").split(",");
const NET = {
  offline: false,
  latency: Number(process.env.PERF_RTT ?? 85),
  downloadThroughput: (Number(process.env.PERF_KBPS ?? 9000) * 1024) / 8,
  uploadThroughput: (1500 * 1024) / 8,
};
type Tele = { counts(): { rafs: number; renders: number }; snapshot(): { textureMiB: number; resolution: number } };

async function perSecond(page: Page, ms: number): Promise<{ raf: number; render: number }> {
  const count = () => page.evaluate(() => (window as unknown as { __tele: Tele }).__tele.counts());
  const a = await count(), t = Date.now();
  await page.waitForTimeout(ms);
  const b = await count(), s = (Date.now() - t) / 1000;
  return { raf: Math.round((b.rafs - a.rafs) / s), render: Math.round((b.renders - a.renders) / s) };
}

for (const q of LEVELS) {
  test(`load and rest, ${q}`, async ({ page, context, request }) => {
    // PERF_REPORTS=1: the server takes error reports, so Sentry's piece comes once the home rests (services/errors.ts)
    const state = stateBody(process.env.PERF_REPORTS === "1" ? { reports: true } : {});
    await request.put("__mock", {
      data: {
        "/api/state": state, "/api/plays/last": null, "/api/wallet/history": { items: [], next: null }, "/api/play": playBody(),
        "/api/play/shown": { ok: true }, "/api/room/spin": roomSpinBody, "/api/room/enter": { withdraw: state.withdraw, opened_now: false },
      },
    });
    await page.addInitScript(() => {
      (globalThis as { __lbProbe?: boolean }).__lbProbe = true;
      localStorage.setItem("lbIntro.done", "1");
    });
    // the fake Telegram without its route: any page.route turns the browser's cache off. The real telegram-web-app.js then
    // loads (as on a phone) and is kept from replacing the fake one.
    await installTelegram(page);
    await page.unroute("https://telegram.org/**");
    await page.addInitScript(() => {
      const T = (window as unknown as { Telegram: object }).Telegram;
      Object.freeze(T);
      Object.defineProperty(window, "Telegram", { value: T, writable: false, configurable: false });
    });
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", NET);
    const sent = async () => (await (await request.get("__stats")).json()) as { kb: number; n: number; per: Record<string, number> };
    const open = async () => {
      await page.goto("about:blank"); // a real load each time: the same address with a # would only move to the mark
      await request.get("__reset");
      const t = Date.now();
      await page.goto(`next/${QUERY}&tele=1&q=${q}${HASH}`);
      await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 150_000 });
      return { s: (Date.now() - t) / 1000, ...(await sent()) };
    };

    const cold = await open();
    await page.waitForTimeout(9000);
    const after9 = await sent();
    const restHome = await perSecond(page, 4000);
    const { textureMiB, resolution } = await page.evaluate(() => (window as unknown as { __tele: Tele }).__tele.snapshot());
    await page.evaluate(() => (window as unknown as { __probe: { go(id: string): Promise<void> } }).__probe.go("profile"));
    await page.waitForTimeout(4000);
    const restProfile = await perSecond(page, 3000);
    const second = await open();
    console.log("PERF " + JSON.stringify({ q, resolution, cold, after9, restHome, restProfile, homeMiB: textureMiB, second }));
  });
}

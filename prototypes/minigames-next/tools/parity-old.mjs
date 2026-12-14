// Films the OLD game (the reference: what shell/v3.html reaches, on the test stand) at 390x844 in demo mode.
// Usage: node tools/parity-old.mjs <step-name> ...   (PW_CHROME may point at an installed Chromium)
// Each step is a function below; pictures go to docs/parity/old/<name>.png.
import { chromium } from "@playwright/test";
const BASE = process.env.OLD_BASE ?? "https://games-test.noxxshop.com/proto/c322c9b/";
const OUT = "docs/parity/old/";
const b = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, locale: "ru-RU" });
await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false }));
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const shot = (n, o = {}) => page.screenshot({ path: OUT + n + ".png", ...o });
const go = async (path, wait = 5000) => { await page.goto(BASE + path); await page.waitForTimeout(wait); };
const tap = async (sel, wait = 1500) => { await page.locator(sel).first().click({ force: true }); await page.waitForTimeout(wait); };
const frame = (sel) => page.frameLocator(sel);
const ui = async () => page.evaluate(() => [...document.querySelectorAll("button,[role=button],a,[id]")].filter((e) => e.getBoundingClientRect().width > 0).map((e) => `${e.tagName.toLowerCase()}${e.id ? "#" + e.id : ""}${e.className && typeof e.className === "string" ? "." + e.className.split(" ").join(".") : ""} ${(e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 30)}`).slice(0, 80));
const H = "shell/v3.html?demo&secret=1";
const steps = {
  async home() {
    await go(H, 7000); await shot("home");
    await page.evaluate(() => document.getElementById("scroll").scrollTo(0, 99999)); await page.waitForTimeout(1500); await shot("home-more");
  },
  async sheets() {
    await go(H, 7000);
    await tap("#bal", 1500); await shot("shop-tries"); await tap("#shop .x", 1000);
    await tap("#stars", 2000); await shot("stars-tap"); console.log(page.url());
    await go(H, 7000);
    await tap("#offer", 1500); await shot("offer");
  },
  async game() {
    await go(H, 7000);
    await tap("#heroTap", 3500); await shot("game"); console.log(page.url());
  },
  async wins() {
    for (let i = 0; i < 8; i++) { await go(`index.html?demo&secret=1&show=${i}`, 7000); await shot(`win-${i}`); }
  },
  async spin() {
    await go("index.html?demo&secret=1&to=6", 5000); await shot("wheel-page");
    await page.mouse.click(195, 420); await page.waitForTimeout(2500); await shot("spin-start");
    for (let i = 0; i < 20; i++) { await page.mouse.click(195, 700); await page.waitForTimeout(70); }
    await shot("turbo"); await page.waitForTimeout(14000); await shot("spin-win");
  },
  async profile() {
    await go(H, 8000);
    await tap("#me", 3500); await shot("profile"); console.log(page.url());
    const f = page.frames().find((x) => x.url().includes("profile.html")) ?? page.mainFrame();
    console.log("profile frame", f.url());
    console.log((await f.evaluate(() => [...document.querySelectorAll("button,[id]")].filter((e) => e.getBoundingClientRect().width > 0).map((e) => `${e.tagName}#${e.id}.${e.className} ${(e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 25)}`))).join("\n"));
  },
  async profilePage() {
    await go("shell/profile.html?demo&secret=1", 6000); await shot("profile-page");
    await page.evaluate(() => scrollTo(0, 99999)); await page.waitForTimeout(1200); await shot("profile-bottom");
    await page.evaluate(() => scrollTo(0, 0));
    const t = page.locator("#topup"); if (await t.count()) { await t.first().click({ force: true }); await page.waitForTimeout(1500); await shot("topup"); }
  },
  async editor() { await go("admin/editor.html?demo", 6000); await shot("editor"); await page.evaluate(() => scrollTo(0, 99999)); await page.waitForTimeout(800); await shot("editor-bottom"); console.log((await ui()).join("\n")); },
  async small() {
    await go("funnel/almost.html?demo&have=15", 5000); await shot("almost");
    await go("funnel/nokeys.html?demo&home=1", 5000); await shot("nokeys");
    await go("shell/v3.html?secret=1", 8000); await shot("netdown");
  },
  async chest() {
    await go("funnel/chest.html?kind=normal&from=shop&secret=1&demo&v=lll", 2500); await shot("chest-1");
    await page.waitForTimeout(2500); await shot("chest-2");
    await page.waitForTimeout(5000); await shot("deck");
    console.log((await ui()).join("\n"));
  },
  async door() {
    await go("shell/v3.html?demo&secret=1&found=1&keys=2", 8000); await shot("home-door");
    console.log((await ui()).filter((x) => /door|key/i.test(x)).join("\n"));
  },
  async room() {
    await go("index.html?set=star&night=1&demo&keys=2", 7000); await shot("room");
    console.log((await ui()).join("\n"));
  },
  async deck() {
    await go("funnel/chest.html?kind=normal&from=shop&secret=1&demo&v=lll&fresh=1", 10000);
    await page.mouse.move(195, 400); await page.mouse.down();
    for (let i = 1; i <= 8; i++) { await page.mouse.move(195 - i * 9, 404); await page.waitForTimeout(40); }
    await page.waitForTimeout(300); await shot("deck-drag-left");
    for (let i = 8; i >= -8; i--) { await page.mouse.move(195 - i * 9, 404); await page.waitForTimeout(30); }
    await page.waitForTimeout(300); await shot("deck-drag-right");
    await page.mouse.move(195, 400); await page.mouse.up(); await page.waitForTimeout(800);
    await page.locator("button.main.cta.lb.v").first().click({ force: true }); await page.waitForTimeout(1500); await shot("deck-after-sell");
    await page.locator("button.main.cta.lb.idle").first().click({ force: true }); await page.waitForTimeout(1500);
    await page.locator("button.main.cta.lb.v").first().click({ force: true }); await page.waitForTimeout(2500); await shot("deck-summary");
    await page.waitForTimeout(3000); await shot("deck-summary-2"); console.log((await ui()).join("\n"));
  },
  async gamespin() {
    await go(H, 7000); await tap("#heroTap", 3500);
    await page.mouse.click(195, 420); await page.waitForTimeout(2500); await shot("spin");
    for (let i = 0; i < 20; i++) { await page.mouse.click(195, 700); await page.waitForTimeout(70); }
    await shot("turbo"); await page.waitForTimeout(15000); await shot("spin-win");
  },
  async roomspin() {
    await go("index.html?set=star&night=1&demo&keys=2", 7000); await tap("#go", 2500); await shot("room-spin");
    await page.waitForTimeout(12000); await shot("room-win");
  },
  // the first key: a deck without the room found, every card sold, «В КОМНАТУ» → the scene (room/reveal.js), filmed in beats
  async firstkey() {
    await go("funnel/chest.html?kind=normal&from=shop&demo&v=lll&fresh=1&secret&found=0", 10000); // the deck (secret) with the room not yet found
    for (let i = 0; i < 12; i++) {
      // the deck's «ПРОДАТЬ» (left column of .duo); stop once the summary's «В КОМНАТУ» is there (its «К КОЛЕСУ» shares the class)
      if (await page.locator(".dsum").count()) break; // the summary is up (its title)
      const sell = page.locator(".duo .col:first-child button.main").first();
      if (!(await sell.isVisible().catch(() => false))) { await page.waitForTimeout(1000); continue; }
      await sell.click({ force: true }); await page.waitForTimeout(1200);
    }
    await page.waitForTimeout(4000); await shot("firstkey-0");
    // «В КОМНАТУ» is the right column of the summary's .duo (its label is painted, not text)
    await page.locator(".dsum ~ * .duo .col:nth-child(2) button.main, .duo .col:nth-child(2) button.main").last().click({ force: true }).catch(async () => { console.log((await ui()).join("\n")); });
    for (const [n, t] of [[1, 700], [2, 900], [3, 1600], [4, 1900], [5, 1000], [6, 900]]) { await page.waitForTimeout(t); await shot("firstkey-" + n); }
  },
  async explore() { await go(process.env.P ?? "shell/v3.html?demo&secret=1", 7000); await shot(process.env.N ?? "explore"); console.log((await ui()).join("\n")); },
};
for (const s of process.argv.slice(2)) { console.log("== " + s); await steps[s](); }
console.log("errors", errors.slice(0, 5));
await b.close();

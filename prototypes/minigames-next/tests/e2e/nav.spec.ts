// One app, one history: every screen, sheet and entry point opens inside the page (the address never changes, no frame
// is ever made), and Back — Telegram's (the app's own back()) and the browser's — walks back to the home.
import { test, expect, type Page } from "./fast";
import { nightSpot, open, settle, texts } from "./helpers";

const depth = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { depth(): number } }).__probe.depth());
const busy = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { busy(): boolean } }).__probe.busy());
/** no change of scene plays: a Back asked during one is kept and taken after it (core/nav.ts), later than a fixed wait */
const still = (page: Page) => expect.poll(() => busy(page), { timeout: 20_000, message: "the change of scene is over" }).toBe(false);
const tgBack = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());
/** a screen `d` deep is open and stands still: its parts come in one by one, and on a busy machine later than a fixed wait */
const stands = async (page: Page, d: number) => {
  await expect.poll(async () => (await depth(page)) >= d && !(await busy(page)), { timeout: 20_000 }).toBe(true);
  await settle(page);
};
/** The scene is drawn, though its change may still play: from here on the player sees it and its buttons take a tap. Never a
 *  fixed wait: a change waits for a few drawn frames, and a frame is 8 times longer on the fast clock (fast.ts). Back to the
 *  drawn home took 0.2 s in real time and 0.5-0.8 s there (2026-12-23), so a tap 0.48 s after Back fell on the cover. */
const drawn = (page: Page, scene: "home" | "profile") => page.waitForFunction((label) => {
  const c = (window as unknown as { __probe: { stage(): { getChildByLabel(l: string, d: boolean): { visible: boolean; renderable: boolean } | null } } }).__probe.stage().getChildByLabel(label, true);
  return !!c && c.visible && c.renderable;
}, scene, { timeout: 20_000 });
const tap = async (page: Page, x: number, y: number, wait = 2000) => {
  await page.mouse.click(x, y);
  await page.waitForTimeout(wait);
};
const tapText = async (page: Page, re: RegExp, wait = 2000) => {
  const t = (await texts(page)).find((x) => re.test(x.text));
  if (!t) throw new Error(`no text ${re} among: ${(await texts(page)).map((x) => x.text).join(" | ")}`);
  await tap(page, t.x + t.w / 2, t.y + t.h / 2, wait);
};

/** opens the home, then `walk`; checks it went deeper; then backs out (Telegram and browser Back by turns) to the home */
async function path(page: Page, query: string, walk: (page: Page) => Promise<void>, minDepth = 2): Promise<void> {
  await page.setViewportSize({ width: 390, height: 844 });
  const paths: string[] = [];
  page.on("framenavigated", (f) => f === page.mainFrame() && paths.push(new URL(f.url()).pathname));
  await open(page, `q=high&disc=50&${query}`);
  const start = await page.evaluate(() => location.pathname);
  if (!/show=/.test(query)) {
    await expect.poll(async () => (await texts(page)).map((t) => t.text).join(" "), { timeout: 20_000 }).toMatch(/СКИДКА/);
    await stands(page, 1);
  }
  await walk(page);
  await expect.poll(() => depth(page), { timeout: 10_000 }).toBeGreaterThanOrEqual(minDepth);
  await still(page);
  for (let i = 0; i < 8 && (await depth(page)) > 1; i++) {
    if (i % 2) await page.goBack();
    else await tgBack(page);
    await page.waitForTimeout(1600);
    await still(page);
  }
  expect(await depth(page)).toBe(1);
  expect(await page.evaluate(() => location.pathname)).toBe(start);
  expect(new Set(paths)).toEqual(new Set([start]));
  expect(page.frames().length).toBe(1);
  expect(await page.evaluate(() => document.querySelectorAll("iframe").length)).toBe(0);
  // the home is what shows: its offer card and no screen over the canvas
  expect(await page.evaluate(() => [...document.querySelectorAll(".dm-screen")].filter((e) => !(e as HTMLElement).hidden).length)).toBe(0);
  // (the home's entrance lays its parts in one by one: wait for it to finish)
  await expect.poll(async () => (await texts(page)).map((t) => t.text).join(" "), { timeout: 20_000 }).toMatch(/СКИДКА/);
}

test("tries chip → «ПОПЫТКИ» and back", ({ page }) => path(page, "keys=0", (p) => tap(p, 367, 37)));
test("stars chip → «ВЫВОД ЗВЁЗД» and back", ({ page }) => path(page, "keys=0", (p) => tap(p, 211, 37)));
test("offer card → «ЛИЧНАЯ СКИДКА» and back", ({ page }) => path(page, "keys=0", (p) => tapText(p, /^СКИДКА/)));
test("profile → «ПОПОЛНИТЬ» sheet (the owner has the top-up open), back twice", ({ page }) =>
  path(page, "keys=0&topup", async (p) => {
    await tap(p, 36, 34, 3000);
    await stands(p, 2);
    await tapText(p, /^ПОПОЛНИТЬ$/);
  }, 3));
test("profile → the owner's gear → the editor, back twice", ({ page }) =>
  path(page, "keys=0&owner=1", async (p) => {
    await tap(p, 36, 34, 3000);
    await stands(p, 2);
    await tap(p, 353, 41, 3000);
    await expect.poll(async () => (await texts(p)).some((t) => t.text === "НАСТРОЙКИ"), { timeout: 10_000, message: "the editor's tabs" }).toBe(true);
  }, 3));
test("the wheel → the game mode and back", ({ page }) => path(page, "keys=0", (p) => tap(p, 195, 376, 3500)));
test("the game with no tries and almost enough stars (22 of 25) → «ПОЧТИ ХВАТАЕТ» over the game, back twice", ({ page }) =>
  path(page, "keys=0&tr=0&free=0&bal=22", async (p) => {
    await tap(p, 195, 376, 3500);
    // nothing to play with: the way into the game opens the window over it by itself, a tap more would close it
    await stands(p, 3);
    await expect.poll(async () => (await texts(p)).map((t) => t.text).join(" "), { timeout: 20_000 }).toMatch(/ПОЧТИ ХВАТАЕТ/);
  }, 3));
test("the door → the room and back", ({ page }) => path(page, "keys=2&found=1", async (p) => { const s = await nightSpot(p); await tap(p, s.x, s.y, 7000); }));
test("a win window → back to the home", ({ page }) => path(page, "keys=0&show=1", (p) => p.waitForTimeout(4000)));
test("the deck (chest opened from a win) → back to the home", ({ page }) =>
  path(page, "keys=0&show=4", async (p) => {
    // the window's button comes at the end of its entrance (slow in the software-drawn test browser)
    await expect.poll(async () => (await texts(p)).some((t) => t.text === "ОТКРЫТЬ СУНДУК"), { timeout: 30_000 }).toBe(true);
    await p.waitForTimeout(1000);
    await tapText(p, /^ОТКРЫТЬ СУНДУК$/, 14000);
  }));

test("home & profile use no active stencil masks, profile backdrop sleeps when hidden, rapid trips never drift", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "q=high&disc=50&keys=2");

  const activeStencilMasks = () => page.evaluate(() => {
    const stage = (window as unknown as { __probe: { stage(): { children: unknown[] } } }).__probe.stage();
    const out: string[] = [];
    const walk = (c: { visible?: boolean; mask?: { constructor?: { name?: string } } | null; _maskOptions?: { channel?: string }; label?: string; children?: unknown[] }, path: string): void => {
      if (c.visible === false) return;
      const here = `${path}/${c.label || "?"}`;
      // alpha masks (ticker fade) are safe; stencil masks (Graphics / NineSlice) break iOS Metal
      if (c.mask && c._maskOptions?.channel !== "alpha") out.push(`${here} (${c.mask.constructor?.name ?? "mask"})`);
      for (const ch of c.children ?? []) walk(ch as typeof c, here);
    };
    walk(stage as { children: unknown[] }, "");
    return out;
  });

  expect(await activeStencilMasks(), "home has zero active stencil masks").toEqual([]);

  // Open profile once to capture settled baseline
  await tap(page, 36, 36, 1200);
  await stands(page, 2);
  expect(await activeStencilMasks(), "profile has zero active stencil masks").toEqual([]);
  const readProf = () => page.evaluate(() => {
    const stage = (window as unknown as { __probe: { stage(): { getChildByLabel(l: string, d: boolean): unknown } } }).__probe.stage();
    const prof = stage.getChildByLabel("profile", true) as { getChildByLabel(l: string, d: boolean): unknown };
    const col = prof.getChildByLabel("column", true) as { children: { label: string; children: { y: number; alpha: number }[] }[] };
    const back = prof.getChildByLabel("back", true) as { y: number; alpha: number };
    return {
      backY: Math.round(back.y),
      backAlpha: +back.alpha.toFixed(2),
      cards: col.children.slice(1).map((w) => ({ y: Math.round(w.children[0].y), a: +w.children[0].alpha.toFixed(2) })),
    };
  });
  const base = await readProf();
  await tgBack(page);
  await stands(page, 1);

  // Profile backdrop must sleep when hidden
  const sleeping = await page.evaluate(() => {
    const stage = (window as unknown as { __probe: { stage(): { getChildByLabel(l: string, d: boolean): unknown } } }).__probe.stage();
    const prof = stage.getChildByLabel("profile", true) as { getChildByLabel(l: string, d: boolean): { sleeping?: boolean } };
    return prof.getChildByLabel("backdrop", true).sleeping;
  });
  expect(sleeping, "profile backdrop sleeps after leave()").toBe(true);

  // Rapid Profile <-> Home round-trips interrupting profile.entrance() mid-flight: each tap and Back comes as soon as its
  // screen is drawn, while the change still plays, and none of them may be lost
  for (let i = 0; i < 5; i++) {
    await page.mouse.click(36, 36);
    await drawn(page, "profile");
    await tgBack(page);
    await drawn(page, "home");
  }
  await tap(page, 36, 36, 1200);
  await stands(page, 2);
  expect(await readProf(), "profile header and cards never drift after rapid round-trips").toEqual(base);
  expect(errors).toEqual([]);
});

test("right-edge secret-room tab appears immediately on Home and opens the night slide on tap", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("index.html?demo&q=high&keys=2");
  await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60_000 });
  await page.waitForFunction(() => !document.getElementById("lb-boot"), null, { timeout: 15_000 });
  // Must appear right with Home's entrance (< 1.5s), not after the 2.5s+1.1s night bundle wait
  await expect.poll(async () => {
    const r = await page.evaluate(() => (window as unknown as { __probe: { hook(n: string): { tab: { x: number; y: number; w: number; h: number } | null } } }).__probe.hook("homeRects"));
    return !!r?.tab && r.tab.x < 390;
  }, { timeout: 1500, message: "EdgeTab visible immediately on Home" }).toBe(true);

  // Wait for entrance to settle, then tap the edge tab and verify it slides to the night door
  await settle(page);
  const tab = await page.evaluate(() => (window as unknown as { __probe: { hook(n: string): { tab: { x: number; y: number; w: number; h: number } | null } } }).__probe.hook("homeRects").tab!);
  await page.mouse.click(Math.min(385, tab.x + 20), tab.y + tab.h / 2);
  await expect.poll(async () => {
    const s = await page.evaluate(() => (window as unknown as { __probe: { hook(n: string): { slide: number; p: number } } }).__probe.hook("homeSlide"));
    return s?.slide === 1 && s?.p > 0.95;
  }, { timeout: 20_000, message: "tapping EdgeTab opens the night door slide" }).toBe(true);
  expect(errors).toEqual([]);
});

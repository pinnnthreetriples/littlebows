// The first-visit tutorial (src/ui/intro): the welcome read point by point, the wheel, the edge tab the player taps, the door; Back closes it and sets the device flag, a second
// visit shows nothing, and at every window size of the matrix the letters are readable, the lit window sits on the live
// object and nothing is off the screen. `&intro=1` forces it in the demo; `&intro=auto` is the demo as a newcomer.
import { test, expect } from "./fast";
import type { Page } from "@playwright/test";
import { open, settle, texts, type TextReport } from "./helpers";
import { legible } from "../../src/design/tokens";

/** sizes where the wheel at its floor (comp.floorK) leaves no free side for the card (it may overlap the lit window, see card.placeOver) */
const NO_ROOM = new Set(["320x480", "360x540"]);
const SIZES: [number, number][] = [[320, 480], [360, 540], [360, 640], [360, 800], [375, 667], [390, 844], [402, 874], [430, 932], [420, 600], [768, 1024], [844, 390]];
interface Hook { step: number; point: number; win: number; spot: { x: number; y: number; w: number; h: number } | null; card: { x: number; y: number; w: number; h: number } | null; shapes: { kind: string; x: number; y: number; r?: number; w?: number; h?: number }[] | null }
const hook = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook("intro") as Hook | undefined);
const has = async (page: Page, re: RegExp) => (await texts(page)).some((t) => re.test(t.text) && !t.off);
const waitText = (page: Page, re: RegExp) => expect.poll(() => has(page, re), { timeout: 30_000, message: `${re} on the stage` }).toBe(true);
async function tap(page: Page, re: RegExp): Promise<void> {
  await waitText(page, re);
  await settle(page);
  const t = (await texts(page)).find((x) => re.test(x.text))!;
  await page.mouse.click(t.x + t.w / 2, t.y + t.h / 2);
}
const at = (page: Page, name: string) => page.evaluate((l) => {
  const o = (window as unknown as { __probe: { stage(): { getChildByLabel(l: string, deep: boolean): { getGlobalPosition(): { x: number; y: number } } | null } } }).__probe.stage().getChildByLabel(l, true);
  const p = o?.getGlobalPosition();
  return p ? { x: p.x, y: p.y } : null;
}, name);
/** the welcome read to its last point by the arrow, one tap a point, with no pause between them; then its button */
async function read(page: Page): Promise<void> {
  await expect.poll(async () => (await hook(page))?.step, { timeout: 30_000 }).toBe(1);
  await settle(page);
  const a = (await at(page, "introArrow"))!;
  for (let i = 1; i <= 3; i++) {
    await page.mouse.click(a.x, a.y);
    expect((await hook(page))!.point, `tap ${i} lights point ${i + 1}`).toBe(i);
  }
  await tap(page, /^Поехали$/);
}
/** the edge tab is lit and tapped: the home slides to the door */
async function toDoor(page: Page): Promise<void> {
  await expect.poll(async () => { const h = await hook(page); return h?.step === 3 && !!h.card; }, { timeout: 30_000 }).toBe(true);
  await settle(page);
  const s = (await hook(page))!.spot!, W = page.viewportSize()!.width;
  await page.mouse.click((s.x + Math.min(W, s.x + s.w)) / 2, s.y + s.h / 2);
  await waitText(page, /^Понятно$/);
  expect((await hook(page))?.step).toBe(4);
}
const flag = (page: Page) => page.evaluate(() => localStorage.getItem("lbIntro.done"));

test("the steps in order; «ПОНЯТНО» closes it on the home (not the wheel) and sets the flag", async ({ page }) => {
  const errors = await open(page, "lang=ru&intro=1&keys=0");
  await waitText(page, /^ДОБРО ПОЖАЛОВАТЬ$/);
  expect(await has(page, /^Выигрывай видео/)).toBe(true);
  // the big line breaks by the window's width: «звёзды» ends one of its lines
  expect(await has(page, /звёзды$/)).toBe(true);
  // the welcome is the list of four points, and has no «skip» link (owner 2026-12-17)
  for (const n of ["1.", "2.", "3.", "4."]) expect(await has(page, new RegExp(`^${n.replace(".", "\\.")}$`)), n).toBe(true);
  expect(await has(page, /^Пропустить$/)).toBe(false);
  await read(page);
  await waitText(page, /^Дальше$/);
  expect((await hook(page))?.step).toBe(2);
  expect(await has(page, /^ДОБРО ПОЖАЛОВАТЬ$/)).toBe(false);
  const wheelX = (await at(page, "wheel"))!.x;
  await tap(page, /^Дальше$/);
  await toDoor(page);
  // the step says what is at stake and where a key comes from; no number of stars (owner 2026-12-16: «до 100 за одно вращение» removed)
  // (the line comes in pieces and breaks by the window's width: read joined)
  const room = (await texts(page)).filter((t) => !t.off).map((t) => t.text).join(" ").replace(/\s+/g, " ");
  expect(room).toContain("ключ — редкость");
  expect(await has(page, /до 100|за одно вращение/)).toBe(false);
  expect(await has(page, /проданное/)).toBe(true);
  expect(await flag(page)).toBeNull();
  await tap(page, /^Понятно$/);
  await expect.poll(() => hook(page), { timeout: 10_000 }).toBeUndefined();
  expect(await flag(page)).toBe("1");
  // the button only closes the tutorial: the player stays on the home, the ordinary wheel does not open
  await page.waitForTimeout(1500);
  // (a slow machine is still scrolling back after that)
  await expect.poll(async () => (await at(page, "wheel"))!.x, { timeout: 15_000, message: "the home is back at the wheel" }).toBeCloseTo(wheelX, 0);
  expect(await has(page, /^Барабаны$/), "still on the home (its tiles), not in the wheel").toBe(true);
  expect(errors).toEqual([]);
});

test("Back closes it and sets the flag; a second visit has no tutorial", async ({ page }) => {
  await open(page, "lang=ru&intro=auto");
  await waitText(page, /^ДОБРО ПОЖАЛОВАТЬ$/);
  await settle(page);
  await page.goBack();
  await expect.poll(() => hook(page), { timeout: 10_000 }).toBeUndefined();
  expect(await flag(page)).toBe("1");
  await page.reload();
  await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60_000 });
  // the home's parts come in once the loading screen is off the page
  await page.waitForFunction(() => !document.getElementById("lb-boot"), null, { timeout: 15_000 });
  // measures that nothing opens: past the delay the tutorial would have taken (it is 2.2 s of game time)
  await page.waitForTimeout(1500);
  expect(await hook(page)).toBeUndefined();
  expect(await has(page, /^ДОБРО ПОЖАЛОВАТЬ$/)).toBe(false);
});

test("«правилам Telegram» in the welcome's last point opens Telegram's rules on the 21 days, the tutorial stays", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __opened: string[] }).__opened = [];
    window.open = (u?: string | URL) => ((window as unknown as { __opened: string[] }).__opened.push(String(u)), null);
  });
  await open(page, "lang=ru&intro=1");
  await waitText(page, /^правилам$/);
  await settle(page);
  const link = (await texts(page)).find((x) => x.text === "правилам")!;
  // in the shade, before its point is lit, it does not answer
  await page.mouse.click(link.x + link.w / 2, link.y + link.h / 2);
  expect(await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened)).toEqual([]);
  const a = (await at(page, "introArrow"))!;
  for (let i = 0; i < 3; i++) await page.mouse.click(a.x, a.y);
  await tap(page, /^правилам$/);
  expect(await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened)).toEqual(["https://telegram.org/tos/content-creator-rewards#4-1-balance"]);
  expect((await hook(page))?.step).toBe(1);
});

test("the demo shows nothing without the flag, and &intro=0 shows nothing", async ({ page }) => {
  for (const q of ["lang=ru", "lang=ru&intro=0"]) {
    await open(page, q);
    await page.waitForTimeout(1500);
    expect(await hook(page), q).toBeUndefined();
  }
});

test("nothing under the dim answers a tap", async ({ page }) => {
  await open(page, "lang=ru&intro=1");
  await waitText(page, /^ДОБРО ПОЖАЛОВАТЬ$/);
  await settle(page);
  // the avatar of the home sits at the top left: a tap there must not open the profile
  await page.mouse.click(40, 40);
  await page.waitForTimeout(600);
  expect((await hook(page))?.step).toBe(1);
  expect(await has(page, /^ДОБРО ПОЖАЛОВАТЬ$/)).toBe(true);
});

const MAIN = /^(Добро пожаловать|Выигрывай видео|Поехали|Дальше|Понятно)/i;
for (const [w, h] of SIZES)
  test(`steps at ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errors = await open(page, "lang=ru&intro=1&q=low");
    const check = async (step: number, label: string) => {
      await settle(page);
      await page.waitForTimeout(400);
      await settle(page);
      const t: TextReport[] = await texts(page);
      // only the tutorial's own words: the home under the dim keeps its own checks (matrix.spec)
      const mine = t.filter((x) => x.y >= 0);
      const small = mine.filter((x) => x.px < legible.px || x.squeeze < legible.squeeze).map((x) => `${x.text} ${x.px}px`);
      const main = t.filter((x) => MAIN.test(x.text) && x.px < 16).map((x) => `${x.text} ${x.px}px`);
      const off = t.filter((x) => x.off).map((x) => `${x.text} @${x.x},${x.y} ${x.w}x${x.h}`);
      const hk = (await hook(page))!;
      expect(hk.step, label).toBe(step);
      if (hk.card && hk.spot) {
        const c = hk.card, s = hk.spot;
        expect(c.x >= -1 && c.y >= -1 && c.x + c.w <= w + 1 && c.y + c.h <= h + 1, `${label}: card on the screen ${JSON.stringify(c)}`).toBe(true);
        // (a pixel or two of the window's own swell is not an overlap)
        const over = (b: { x: number; y: number; w: number; h: number }) => c.x < b.x + b.w - 2 && c.x + c.w > b.x + 2 && c.y < b.y + b.h - 2 && c.y + c.h > b.y + 2;
        if (!NO_ROOM.has(`${w}x${h}`) && step !== 4) expect(over(s), `${label}: card clear of the lit window ${JSON.stringify([c, s])}`).toBe(false);
        // (where the wheel keeps its floor size (comp.floorK) the card may have no free side: the fallback placement over the
        // dim, card.placeOver, may stand over the wheel's edge but never over a box of the window: the ticket, the door)
        // the door fills the hero: with no free side its card may stand over it
        const boxes = (step === 4 ? [] : hk.shapes ?? []).filter((q) => q.kind === "box").map((q) => ({ x: q.x, y: q.y, w: q.w!, h: q.h! }));
        expect(boxes.some(over), `${label}: card clear of the ticket/door ${JSON.stringify([c, boxes])}`).toBe(false);
      }
      await page.screenshot({ path: `docs/shots/intro/${w}x${h}-${step}.png` });
      expect(small, `${label}: letters too small`).toEqual([]);
      expect(main, `${label}: main words under 16 px`).toEqual([]);
      expect(off, `${label}: texts off the screen`).toEqual([]);
      return hk;
    };
    await check(1, "welcome");
    await read(page);
    await waitText(page, /^Дальше$/);
    const two = await check(2, "wheel");
    // the lit window is on the live wheel: its circle's middle is the wheel's middle
    const wheel = await page.evaluate(() => {
      const st = (window as unknown as { __probe: { stage(): { getChildByLabel(l: string, deep: boolean): { getGlobalPosition(): { x: number; y: number } } | null } } }).__probe.stage();
      const p = st.getChildByLabel("wheel", true)?.getGlobalPosition();
      return p ? { x: p.x, y: p.y } : null;
    });
    const circle = two.shapes!.find((s) => s.kind === "circle")!;
    expect(Math.hypot(circle.x - wheel!.x, circle.y - wheel!.y), "window on the wheel").toBeLessThan(2);
    await tap(page, /^Дальше$/);
    await expect.poll(async () => (await hook(page))?.step, { timeout: 30_000 }).toBe(3);
    await check(3, "tab");
    await toDoor(page);
    await check(4, "door");
    expect(errors).toEqual([]);
  });

test("the door step: what is at stake and where a key comes from, no number of stars", async ({ page }) => {
  await open(page, "lang=ru&intro=1&keys=0");
  await read(page);
  await tap(page, /^Дальше$/);
  await toDoor(page);
  const all = (await texts(page)).filter((t) => !t.off).map((t) => t.text.replace(/\s+/g, " "));
  // the line comes in pieces (the emphasised words are their own): joined
  const line = all.join(" ");
  expect(line).toContain("ни одного пустого сектора");
  expect(line).toContain("проданное видео");
  expect(all.filter((t) => /до 100|за одно вращение|^100$/.test(t)), "no «до 100 за одно вращение»").toEqual([]);
});

test("the cards stand still while the lit object sways", async ({ page }) => {
  await open(page, "lang=ru&intro=1&keys=0");
  await read(page);
  /** the places the card takes over some 10 s of the game's time (the tab's nudge comes every 4 s) */
  const places = async (step: number) => {
    await expect.poll(async () => { const h = await hook(page); return h?.step === step && h.win === 1 && !!h.card; }, { timeout: 30_000 }).toBe(true);
    await settle(page);
    return page.evaluate(() => new Promise<string[]>((done) => {
      const seen = new Set<string>(), t0 = performance.now();
      const look = () => {
        const c = (window as unknown as { __probe: { hook(n: string): { card: { x: number; y: number } } } }).__probe.hook("intro").card;
        seen.add(`${c.x.toFixed(1)},${c.y.toFixed(1)}`);
        if (performance.now() - t0 < 10_000) requestAnimationFrame(look);
        else done([...seen]);
      };
      look();
    }));
  };
  expect(await places(2), "the wheel's card").toHaveLength(1);
  await tap(page, /^Дальше$/);
  expect(await places(3), "the tab's card").toHaveLength(1);
});

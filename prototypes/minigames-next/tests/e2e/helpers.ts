import { expect, type Page } from "@playwright/test";

/** The window sizes every look check runs on (matrix, discount): phones from the smallest to the tallest, a tablet, a
 * phone turned on its side. */
export const SIZES: [number, number][] = [[320, 480], [360, 540], [360, 640], [360, 800], [375, 667], [390, 844], [402, 874], [430, 932], [420, 600], [768, 1024], [844, 390]];

export interface Box { x: number; y: number; w: number; h: number }
export interface TextReport extends Box { text: string; squeeze: number; px: number; off: boolean; over: number; box: Box; layer: number; order: number; scrolled: boolean; seen: Box }

/** Opens the game in demo mode and waits for the first scene. */
export async function open(page: Page, query: string): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // a failed load is reported by its address (the console line alone does not say which); the browser's own
  // favicon request is not ours
  page.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && errors.push(m.text()));
  page.on("response", (r) => r.status() >= 400 && !r.url().endsWith("favicon.ico") && errors.push(`${r.status()} ${r.url()}`));
  await page.goto(`index.html?demo&${query}`);
  await page.waitForFunction(() => document.documentElement.classList.contains("ready") || !!document.body.dataset.error, null, { timeout: 60_000 });
  const err = await page.evaluate(() => document.body.dataset.error ?? "");
  if (err) errors.push(err);
  // the home's parts come in once the loading screen is off the page (until then they wait at their start, unseen)
  if (!err) await page.waitForFunction(() => !document.getElementById("lb-boot"), null, { timeout: 15_000 });
  // the entrance plays ~2.5 s: wait until the texts stop moving (two equal looks 300 ms apart), at most 3.5 s
  await settle(page);
  return errors;
}

/** Waits until the texts on the stage stop moving: two equal looks `gap` ms apart, at most `max` ms. Three frames at least come
 * between the looks: software drawing takes longer over one than the gap on the fast clock, and one frame always equals itself. */
export async function settle(page: Page, gap = 300, max = 3500): Promise<void> {
  const look = () => page.evaluate(() => JSON.stringify((window as unknown as { __probe: { texts(): { text: string; x: number; y: number; w: number }[] } }).__probe.texts().map((t) => [t.text, Math.round(t.x), Math.round(t.y), Math.round(t.w)])));
  const end = Date.now() + max;
  let last = await look();
  while (Date.now() < end) {
    await page.waitForTimeout(gap);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
    const now = await look();
    if (now === last) return;
    last = now;
  }
}

/** Waits until the resting home has made its windows ahead (screens/atRest.ts), once a page: a count of memory or of objects
 * starts after that, or it takes them for a leak. They are made: the gift windows are there, and the atlas has taken nothing new for 3 s. */
export async function rested(page: Page): Promise<void> {
  const made = () => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): { made: boolean } | undefined } }).__probe.hook("prizes")?.made);
  await expect.poll(made, { timeout: 60_000, message: "the gift windows are made ahead" }).toBe(true);
  let fill = -1, since = Date.now();
  await expect.poll(async () => {
    const now = (await probe<{ atlas: { pages: number; fill: number } }>(page, "mem")).atlas, all = now.fill * now.pages;
    if (all !== fill) {
      fill = all;
      since = Date.now();
    }
    return Date.now() - since > 3000;
  }, { timeout: 60_000, message: "the home has made its windows ahead" }).toBe(true);
}

export const texts = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { texts(): TextReport[] } }).__probe.texts());
export const probe = <T>(page: Page, fn: string, ...args: unknown[]) =>
  page.evaluate(([f, a]) => (window as unknown as { __probe: Record<string, (...x: unknown[]) => unknown> }).__probe[f as string](...(a as unknown[])), [fn, args] as const) as Promise<T>;

/** pairs of texts whose letters lie on each other (not a clock's digits: they stand shoulder to shoulder in their cells) */
export function clashes(t: TextReport[]): string[] {
  const out: string[] = [];
  t.forEach((a, i) => t.slice(i + 1).forEach((b) => {
    const w = Math.min(a.box.x + a.box.w, b.box.x + b.box.w) - Math.max(a.box.x, b.box.x), h = Math.min(a.box.y + a.box.h, b.box.y + b.box.h) - Math.max(a.box.y, b.box.y);
    // a label's box is its line height: two lines of one block may share a few px of it
    if (w > 1 && h > 5 && a.text.length + b.text.length > 2 && !a.off && !b.off) out.push(`«${a.text}» on «${b.text}» by ${w.toFixed(0)}×${h.toFixed(0)} px`);
  }));
  return out;
}

/** Goes to the home's night slide (the secret room's door, a swipe from the day wheel) and gives the door's lock on the
 * screen: tapping the door with a key takes the way in. */
export async function nightSpot(page: Page): Promise<{ x: number; y: number }> {
  // the slide is built a moment after the home shows: asked before that, the hook has nothing to move
  await page.waitForFunction(() => {
    const r = (window as unknown as { __probe: { hook(n: string): { doorLock: unknown } | undefined } }).__probe.hook("homeRects");
    return !!r?.doorLock;
  }, null, { timeout: 30_000 });
  await probe(page, "hook", "homeSlideTo", 1);
  await page.waitForFunction(() => {
    const s = (window as unknown as { __probe: { hook(n: string): { p: number; slide: number } | undefined } }).__probe.hook("homeSlide");
    return !!s && s.slide === 1 && s.p === 1;
  }, null, { timeout: 20_000 });
  await page.waitForTimeout(400);
  const r = await probe<{ doorLock: { x: number; y: number } }>(page, "hook", "homeRects");
  return r.doorLock;
}

/** The deck's next card has come up and can be taken (on a busy machine later than a fixed wait) */
export const cardUp = (page: Page) =>
  expect.poll(() => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): { busy: boolean } | undefined } }).__probe.hook("deck")?.busy), { timeout: 10_000 }).toBe(false);

/** Past the chest of five and more videos: it waits for a tap (owner 2026-12-19: only a tap opens it, never the wait),
 * so the hint is tapped while it shows; resolves once the deck's counter («1 / 5») is up. */
export async function throughChest(page: Page, timeout = 40_000): Promise<void> {
  const { MESSAGES } = await import("./langs");
  const hints = new Set(Object.values(MESSAGES).map((m) => m["chest.tapToOpen"].replace(/\s+/g, " ").toLowerCase()));
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const ts = await texts(page);
    if (ts.some((t) => /^\p{Nd}+\s*\/\s*\p{Nd}+$/u.test(t.text.replace(/\s+/g, " ")))) return;
    const hint = ts.find((t) => hints.has(t.text.replace(/\s+/g, " ").toLowerCase()) && !t.off);
    if (hint) await page.mouse.click(hint.x + hint.w / 2, hint.y + hint.h / 2);
    await page.waitForTimeout(250);
  }
  throw new Error("the deck did not come after the chest");
}

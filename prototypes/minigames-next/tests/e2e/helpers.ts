import type { Page } from "@playwright/test";

/** The window sizes every look check runs on (matrix, discount): phones from the smallest to the tallest, a tablet, a
 * phone turned on its side. */
export const SIZES: [number, number][] = [[320, 480], [360, 540], [360, 640], [360, 800], [375, 667], [390, 844], [402, 874], [430, 932], [420, 600], [768, 1024], [844, 390]];

export interface TextReport { text: string; x: number; y: number; w: number; h: number; squeeze: number; px: number; off: boolean; over: number; box: { x: number; y: number; w: number; h: number }; layer: number }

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
  // the entrance plays ~2.5 s: wait until the texts stop moving (two equal looks 300 ms apart), at most 3.5 s
  await settle(page);
  return errors;
}

/** Waits until the texts on the stage stop moving: two equal looks `gap` ms apart, at most `max` ms. */
export async function settle(page: Page, gap = 300, max = 3500): Promise<void> {
  const look = () => page.evaluate(() => JSON.stringify((window as unknown as { __probe: { texts(): { text: string; x: number; y: number; w: number }[] } }).__probe.texts().map((t) => [t.text, Math.round(t.x), Math.round(t.y), Math.round(t.w)])));
  const end = Date.now() + max;
  let last = await look();
  while (Date.now() < end) {
    await page.waitForTimeout(gap);
    const now = await look();
    if (now === last) return;
    last = now;
  }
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

/** Goes to the home's night slide (the secret room's wheel, a swipe from the day's) and gives the middle of its wheel on the
 * screen: tapping it with a key pops the door out and takes the way in. */
export async function nightSpot(page: Page): Promise<{ x: number; y: number }> {
  await probe(page, "hook", "homeSlideTo", 1);
  await page.waitForFunction(() => {
    const s = (window as unknown as { __probe: { hook(n: string): { p: number; slide: number } | undefined } }).__probe.hook("homeSlide");
    return !!s && s.slide === 1 && s.p === 1;
  }, null, { timeout: 20_000 });
  await page.waitForTimeout(400);
  const r = await probe<{ nightHeart: { x: number; y: number } }>(page, "hook", "homeRects");
  return r.nightHeart;
}

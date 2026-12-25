import { expect, type BrowserContext, type Page } from "@playwright/test";
import { homeLook } from "../../src/design/parts/home";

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

/** a part's place on the screen, its scale and how much of it shows there (0: nothing) */
export interface Mark { x: number; y: number; k: number; a: number }
/** where the parts with these labels stand (the first one of each that shows) */
export const marks = (page: Page, labels: string[]) => page.evaluate((labels) => {
  interface Node { label?: string; visible: boolean; alpha: number; parent: Node | null; children: Node[]; toGlobal(p: { x: number; y: number }): { x: number; y: number } }
  const find = (n: Node, label: string): Node | null => {
    if (!n.visible) return null;
    if (n.label === label) return n;
    for (const c of n.children) { const r = find(c, label); if (r) return r; }
    return null;
  };
  const stage = (window as unknown as { __probe: { stage(): Node } }).__probe.stage();
  return Object.fromEntries(labels.map((l) => {
    const n = find(stage, l);
    if (!n) return [l, null];
    const o = n.toGlobal({ x: 0, y: 0 }), e = n.toGlobal({ x: 100, y: 0 });
    let a = 1;
    for (let p: Node | null = n; p; p = p.parent) a *= p.alpha;
    return [l, { x: o.x, y: o.y, k: Math.hypot(e.x - o.x, e.y - o.y) / 100, a }];
  }));
}, labels) as Promise<Record<string, Mark | null>>;
/** The home's main button has come in and stands at its full size. The parts come in one after another, and between two of them the texts
 *  stand still: `settle` takes that for the end. A page slowed there keeps the button unseen, and a tap on it is lost. */
export async function ticketIn(page: Page): Promise<void> {
  let last = 0;
  await expect.poll(async () => {
    const k = (await marks(page, ["ticketBadge"])).ticketBadge?.k ?? 0, stands = k > 0 && k === last;
    last = k;
    return stands;
  }, { timeout: 20_000, intervals: [100], message: "the home's ticket has come in" }).toBe(true);
}
/** the parts bob, the wheel breathes with its spin: so many px and so much of the size */
const PX = 2 * homeLook.games.bob + 2, K = 0.02;
/** what stands otherwise than on another page (one opened in the window as it is now) */
export function moved(now: Record<string, Mark | null>, fresh: Record<string, Mark | null>): string[] {
  return Object.keys(fresh).filter((l) => {
    const a = now[l], b = fresh[l];
    return !a || !b ? a !== b : Math.abs(a.x - b.x) > PX || Math.abs(a.y - b.y) > PX || Math.abs(a.k - b.k) > b.k * K;
  }).map((l) => `${l}: ${JSON.stringify(now[l])}, on a page opened so ${JSON.stringify(fresh[l])}`);
}

/** The game's own clock for a page that is not open yet: software drawing is slower than GSAP allows for a frame, and its clock would fall
 *  behind the page's. `slow` can then stretch every animation of it, so that a check comes in the middle of a short one. */
export const gsapClock = (context: BrowserContext) => context.addInitScript(() => {
  interface G { ticker: { time: number; lagSmoothing(ms: number): void }; globalTimeline: { time(): number; timeScale(k: number): void; startTime(s: number): void } }
  (window as unknown as { __gsapHook: unknown }).__gsapHook = (g: G) => {
    g.ticker.lagSmoothing(0);
    g.ticker.lagSmoothing = () => {};
    // The root's time is the ticker's, from its start on, times its speed. With the start left where it is, another speed throws the
    // root's time back (12 s to 0.4 s) at the next frame, and an animation begun before that frame waits those 12 s: it never plays.
    (window as unknown as { __slow: unknown }).__slow = (k: number) => {
      const root = g.globalTimeline, now = root.time();
      root.timeScale(k);
      root.startTime(g.ticker.time - now / k);
    };
  };
});
/** the animations run at `k` of their speed from now on (1: as always) */
export const slow = (page: Page, k: number) => page.evaluate((k) => (window as unknown as { __slow(k: number): void }).__slow(k), k);

/** what the wheel's scene tells of itself: the spin's camera, the game's (`q`: 0 home … 1 game), whether something of its own still goes on
 *  (`busy`), the angle past a sector's middle */
export interface Show { camSettled: boolean; z: number; q: number; busy: boolean; askew: number; meterVisible: boolean; asked: number; under: number }
export const show = (page: Page) => probe<Show>(page, "hook", "spinShow");
/** the game's camera is on its way: neither at the home nor in the game */
export const onTheWay = async (page: Page, message: string): Promise<void> =>
  void (await expect.poll(async () => ((q) => q > 0.05 && q < 0.95)((await show(page)).q), { timeout: 20_000, intervals: [30], message }).toBe(true));
/** the game's camera has come all the way: 0 to the home, 1 into the game, and what comes after it (the game's wallet, the home's parts) too */
export const camera = async (page: Page, to: 0 | 1): Promise<void> =>
  void (await expect.poll(async () => ((s) => [s.q, s.busy])(await show(page)), { timeout: 30_000, message: to ? "in the game" : "back on the home" }).toEqual([to, false]));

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

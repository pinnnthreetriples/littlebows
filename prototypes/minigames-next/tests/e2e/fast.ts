// Fast clock for the checks of looks and flows: the page's time runs PW_FAST times faster (default 8, 1 = real time),
// and the tests' own waits shrink by the same factor, so every animation, pause and hint ends sooner while the game
// sees exactly the same moments. 8 is the fastest that stays steady (two full runs, 8 workers). Frame times in the
// logs are in the game's milliseconds (K times the real ones); the keyframes and same-look checks keep real time.
import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";

export const K = Number(process.env.PW_FAST ?? 8);

/** Runs in the page before any of its scripts: every clock the game can read is scaled around one start moment. */
function speedUp(k: number): void {
  const real = performance.now.bind(performance);
  const t0 = real();
  const scale = (t: number) => t0 + (t - t0) * k;
  performance.now = () => scale(real());
  const dateNow = Date.now;
  const d0 = dateNow();
  Date.now = () => d0 + (dateNow() - d0) * k;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => cb(scale(t)));
  const st = window.setTimeout.bind(window);
  const si = window.setInterval.bind(window);
  window.setTimeout = ((fn: TimerHandler, ms = 0, ...a: unknown[]) => st(fn, ms / k, ...a)) as typeof setTimeout;
  window.setInterval = ((fn: TimerHandler, ms = 0, ...a: unknown[]) => si(fn, ms / k, ...a)) as typeof setInterval;
  // pointer speeds (swipes, flings) read the event's own stamp
  const stamp = Object.getOwnPropertyDescriptor(Event.prototype, "timeStamp");
  if (stamp?.get) {
    const get = stamp.get;
    Object.defineProperty(Event.prototype, "timeStamp", { get(this: Event) { return scale(get.call(this) as number); } });
  }
}

/** Speeds up a context made by hand (browser.newContext); pages of the `page` fixture get it already. */
export async function fast(ctx: BrowserContext): Promise<void> {
  if (K === 1) return;
  await ctx.addInitScript(speedUp, K);
  ctx.on("page", shrinkWaits);
}

function shrinkWaits(page: Page): void {
  const wait = page.waitForTimeout.bind(page);
  page.waitForTimeout = (ms: number) => wait(ms / K);
}

export const test = base.extend({
  context: async ({ context }, use) => {
    await fast(context);
    await use(context);
  },
});
export { expect };

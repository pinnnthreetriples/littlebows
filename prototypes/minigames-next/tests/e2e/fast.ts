// Fast clock for the checks of looks and flows: the page's time runs PW_FAST times faster (default 8, 1 = real time),
// and the tests' own waits shrink by the same factor, so every animation, pause and hint ends sooner while the game
// sees exactly the same moments. 8 is the fastest that stays steady (two full runs, 8 workers). Frame times in the
// logs are in the game's milliseconds (K times the real ones); the keyframes and same-look checks keep real time.
import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";

export const K = Number(process.env.PW_FAST ?? 8);
/** The share of the canvas's side that is really drawn, for a machine without a graphics card (the night: 0.5, a quarter of the
 *  pixels). The game knows nothing of it: its scale, layout, letters and textures are those of the full size. */
const DRAW = Number(process.env.PW_DRAW ?? 1);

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

/** Runs in the page before any of its scripts: a WebGL canvas says the size it was given and draws on `k` of it. */
function drawLess(k: number): void {
  const make = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, kind: string, ...a: unknown[]) => unknown;
  const done = new WeakSet<HTMLCanvasElement>();
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...a: unknown[]) {
    const gl = make.call(this, kind, ...a) as WebGL2RenderingContext | null;
    if (!gl || !kind.startsWith("webgl") || done.has(this)) return gl;
    done.add(this);
    for (const side of ["width", "height"] as const) {
      const real = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, side)!;
      let said = this[side];
      const set = (v: number) => real.set!.call(this, Math.ceil((said = v) * k));
      Object.defineProperty(this, side, { get: () => said, set });
      set(said);
    }
    // only what goes to the canvas itself is smaller, a texture drawn into keeps its size; the renderer does not say the same
    // viewport twice, so it is said again when the target changes
    let own = true, view: number[] | null = null;
    const fit = (r: number[]) => (own ? r.map((v) => Math.ceil(v * k)) : r) as [number, number, number, number];
    const viewport = gl.viewport.bind(gl), scissor = gl.scissor.bind(gl), bind = gl.bindFramebuffer.bind(gl);
    gl.viewport = (...r) => viewport(...fit((view = r)));
    gl.scissor = (...r) => scissor(...fit(r));
    gl.bindFramebuffer = (target, to) => {
      bind(target, to);
      if (target === gl.READ_FRAMEBUFFER || own === !to) return;
      own = !to;
      if (view) viewport(...fit(view));
    };
    return gl;
  } as typeof HTMLCanvasElement.prototype.getContext;
}
const lessened = new WeakSet<BrowserContext>();
/** Fewer pixels in a context whose clock stays real (dims.spec.ts); `fast` does it by itself, and so does the bot's fake server
 *  (tests/bot/tg.ts): a context that has both gets it once, a second `drawLess` cannot name the canvas's sides again and no game starts. */
export async function less(ctx: BrowserContext): Promise<void> {
  if (DRAW === 1 || lessened.has(ctx)) return;
  lessened.add(ctx);
  await ctx.addInitScript(drawLess, DRAW);
}

/** Speeds up a context made by hand (browser.newContext); pages of the `page` fixture get it already. */
export async function fast(ctx: BrowserContext): Promise<void> {
  await less(ctx);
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

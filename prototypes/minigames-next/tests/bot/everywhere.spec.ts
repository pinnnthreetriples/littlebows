// The game's animations play on every phone (owner 2026-12-22): on the weak quality levels, in a browser that has no WebGL2, and after
// a Telegram that says «deactivated» and never «activated». The quality level may only thin the particles and lower the resolution.
import { test, expect, type Page } from "@playwright/test";
import { errors, go, HASH, home, homeAtRest, installTelegram, json, mockServer, openGame, QUERY, stateBody, withdrawBody } from "./tg";

interface Pic { visible: boolean; alpha: number; x: number; y: number }
interface Node extends Pic { label?: string; children: Node[]; flies?: Pic[]; pBulbs?: Pic[]; lamps?: Pic[]; lit?: { v: number }[]; rays?: Pic & { rotation: number } }

const openAt = (page: Page, q: string) => page.goto(`next/${QUERY}&q=${q}${HASH}`);
/** the home's motes and the portal's bulbs as they are now */
const lights = (page: Page) => page.evaluate(() => {
  const find = (c: Node): Node | undefined => (c.label === "backdrop" ? c : c.children.reduce<Node | undefined>((r, k) => r ?? find(k), undefined));
  const b = find((window as unknown as { __probe: { stage(): Node } }).__probe.stage())!;
  return { motes: b.flies!.map((s) => (s.visible ? [s.x, s.y] : null)), bulbs: b.pBulbs!.slice(0, 5).map((s) => s.alpha) };
});
async function lightsMove(page: Page): Promise<void> {
  const a = await lights(page);
  expect(a.motes, "the motes are on the screen").not.toContain(null);
  await expect.poll(async () => {
    const b = await lights(page);
    return b.motes.every((m, i) => m![0] !== a.motes[i]![0]) && b.bulbs.every((v, i) => v !== a.bulbs[i]);
  }, { timeout: 10_000, message: "every mote drifts, every bulb twinkles" }).toBe(true);
}

for (const q of ["low", "lite"])
  test(`the home's lights move and «ОКНО ОТКРЫТО» has its lamps and rays: ${q}`, async ({ page }) => {
    await installTelegram(page);
    await mockServer(page, stateBody({ keys: 2 }));
    await page.route("**/api/room/enter", (r) => json(r, { withdraw: withdrawBody({ state: "run", left: 21 * 86400 }), opened_now: true }));
    await openAt(page, q);
    await home(page);
    await lightsMove(page);
    await go(page, "room");
    // every lamp of the days has lit and shows it, over the rays
    await expect.poll(() => page.evaluate(() => {
      const find = (c: Node): Node | undefined => (c.label === "windowOpened" ? c : c.children.reduce<Node | undefined>((r, k) => r ?? find(k), undefined));
      const w = find((window as unknown as { __probe: { stage(): Node } }).__probe.stage());
      return w ? { lit: w.lamps!.filter((s, i) => w.lit![i].v === 1 && s.alpha > 0).length, all: w.lamps!.length, rays: w.rays!.alpha > 0 && w.rays!.rotation !== 0 } : null;
    }), { timeout: 30_000, intervals: [100] }).toEqual({ lit: 21, all: 21, rays: true });
  });

test("a browser without WebGL2: the game is drawn, nothing throws, the lights move", async ({ page }) => {
  const thrown = errors(page);
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext as (...a: unknown[]) => unknown;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind === "webgl2" ? null : get.call(this, kind, ...rest);
    } as never;
    delete (globalThis as { WebGL2RenderingContext?: unknown }).WebGL2RenderingContext;
  });
  await installTelegram(page);
  await mockServer(page);
  await openGame(page);
  await home(page);
  await lightsMove(page);
  expect(thrown).toEqual([]);
});

test("«deactivated» with no «activated» after it: the first touch brings the picture back", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  await openGame(page);
  // all that the home makes by itself is made: a new animation wakes GSAP's clock, and the picture moved on (CI 2026-12-24)
  await homeAtRest(page);
  await lightsMove(page);
  await page.evaluate(() => {
    for (const [name, event, fn] of (window as unknown as { __tgCalls: [string, string, () => void][] }).__tgCalls) if (name === "onEvent" && event === "deactivated") fn();
  });
  await page.waitForTimeout(300);
  const a = await lights(page);
  await page.waitForTimeout(700);
  expect(await lights(page), "the background draws nothing").toEqual(a);
  // an empty corner of the screen: no button, so no animation of its own wakes the clock
  await page.mouse.move(2, 400);
  await lightsMove(page);
});

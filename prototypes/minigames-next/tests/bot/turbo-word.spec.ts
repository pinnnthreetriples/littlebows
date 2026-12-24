// «ТУРБО!» on its winged plaque in full screen: it slammed in between Telegram's «Назад» and menu, right under the clock
// (owner 2026-12-24). It stands below them now, and where it stood in a window without a phone's bar over it.
import { test, expect, type Page } from "@playwright/test";
import { allFrames, home, installTelegram, mockServer, openGame, spinOnce, watch } from "./tg";

interface Seen { top: number; middle: number; left: number; right: number }

/** Spins and taps till the turbo, and gives the place of its plaque in every frame it is whole on the screen. */
async function plaque(page: Page): Promise<Seen[]> {
  const w = watch(page);
  await mockServer(page);
  await openGame(page);
  await home(page);
  await page.evaluate(() => {
    interface Node { label?: string; visible: boolean; alpha: number; children?: Node[]; getBounds(): { x: number; y: number; width: number; height: number }; getGlobalPosition(): { y: number } }
    const g = window as unknown as { __probe: { stage(): Node }; __plaque: Seen[] };
    g.__plaque = [];
    const find = (n: Node): Node | undefined => {
      if (n.label === "turboWord") return n;
      for (const c of n.children ?? []) {
        const f = find(c);
        if (f) return f;
      }
      return undefined;
    };
    const look = (): void => {
      const n = find(g.__probe.stage());
      if (n?.visible && n.alpha > 0.95) {
        // the wings and the plate; its word's letters fly in on their own
        const b = n.children!.slice(0, 3).map((c) => c.getBounds());
        g.__plaque.push({ top: Math.min(...b.map((o) => o.y)), middle: n.getGlobalPosition().y, left: Math.min(...b.map((o) => o.x)), right: Math.max(...b.map((o) => o.x + o.width)) });
      }
      requestAnimationFrame(look);
    };
    look();
  });
  await spinOnce(page, () => w.count("/api/play") > 0);
  const seen = () => page.evaluate(() => (window as unknown as { __plaque: Seen[] }).__plaque);
  for (let i = 0; i < 120 && !(await seen()).length; i++) {
    await page.mouse.click(60 + (i % 5) * 60, 300 + (i % 3) * 40);
    await page.waitForTimeout(30);
  }
  await expect.poll(async () => (await seen()).length, { timeout: 10_000, message: "the plaque comes" }).toBeGreaterThan(0);
  await page.waitForTimeout(700);
  return seen();
}

test("in full screen the turbo's plaque stands below Telegram's buttons, whole", async ({ page }) => {
  allFrames(page.context());
  await installTelegram(page, { platform: "ios", fullscreen: { safe: 59, content: 46 } });
  const seen = await plaque(page);
  // (the pictures' boxes: a wing's clear corner may reach a few px higher than the wing in the bounce)
  expect(Math.min(...seen.map((s) => s.top)), JSON.stringify(seen)).toBeGreaterThanOrEqual(59 + 46 - 5);
  expect(Math.min(...seen.map((s) => s.left))).toBeGreaterThanOrEqual(0);
  expect(Math.max(...seen.map((s) => s.right))).toBeLessThanOrEqual(390);
});

test("in a window with nothing over it the turbo's plaque keeps its place over the wheel's crown", async ({ page }) => {
  allFrames(page.context());
  await installTelegram(page);
  const seen = await plaque(page);
  // 0.075 of the screen's 844 px
  expect(seen[0].middle).toBeCloseTo(63.3, 0);
});

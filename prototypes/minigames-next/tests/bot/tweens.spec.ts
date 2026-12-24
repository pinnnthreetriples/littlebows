// No GSAP tween outlives the Pixi objects it moves (core/probePage.ts deadTweens): after the home, the profile, the room and
// back, and a spin with its win window, every tween left running moves something still on the stage. A leftover runs on
// every frame against a destroyed object, and a scene's leftovers pile up with each visit.
import { test, expect, type Page } from "@playwright/test";
import { go, home, homeAtRest, installTelegram, mockServer, openGame, spinOnce, watch } from "./tg";

const dead = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { deadTweens(): string[] } }).__probe.deadTweens());

test("scene changes and a spin leave no tween on a destroyed object", async ({ page }) => {
  test.setTimeout(150_000);
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page);
  await openGame(page);
  // with everything the home makes by itself: its tweens are looked at too
  await homeAtRest(page);
  for (const id of ["profile", "home", "room", "home", "profile", "home"]) {
    await go(page, id);
    // a scene just left may still be finishing its exit: what counts is that nothing stays
    await expect.poll(() => dead(page), { message: `after ${id}`, timeout: 8000 }).toEqual([]);
  }
  await spinOnce(page, () => w.count("/api/play") > 0);
  await page.waitForTimeout(6000);
  await expect.poll(() => dead(page), { message: "after a spin and its win", timeout: 8000 }).toEqual([]);
});

test("the check sees a leak: a looping hint's ring destroyed under its tweens", async ({ page }) => {
  test.setTimeout(90_000);
  await installTelegram(page);
  await mockServer(page);
  await openGame(page);
  await home(page);
  await page.mouse.click(195, 376);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): { hands: boolean } | undefined } }).__probe.hook("spinShow")?.hands), { timeout: 30_000 }).toBe(true);
  await page.evaluate(() => {
    type N = { label?: string; children?: N[]; destroy(): void };
    const find = (c: N): N | undefined => (c.label === "swipeHint" ? c : (c.children ?? []).map(find).find(Boolean));
    const hint = find((window as unknown as { __probe: { stage(): N } }).__probe.stage())!;
    // the hint's ring (its children: the line, the ring, the hand), moved by the hint's looping timeline
    hint.children!.find((c) => c.label !== "trailLine" && !c.children?.length)!.destroy();
  });
  await expect.poll(() => dead(page)).not.toEqual([]);
});

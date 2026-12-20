// No GSAP tween outlives the Pixi objects it moves (core/probe.ts deadTweens): after the home, the profile, the room and
// back, and a spin with its win window, every tween left running moves something still on the stage. A leftover runs on
// every frame against a destroyed object, and a scene's leftovers pile up with each visit.
import { test, expect, type Page } from "@playwright/test";
import { go, home, installTelegram, mockServer, openGame, spinOnce, watch } from "./tg";

const dead = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { deadTweens(): string[] } }).__probe.deadTweens());

test("scene changes and a spin leave no tween on a destroyed object", async ({ page }) => {
  test.setTimeout(150_000);
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page);
  await openGame(page);
  await home(page);
  for (const id of ["profile", "home", "room", "home", "profile", "home"]) {
    await go(page, id);
    await page.waitForTimeout(2500);
    expect(await dead(page), `after ${id}`).toEqual([]);
  }
  await spinOnce(page, () => w.count("/api/play") > 0);
  await page.waitForTimeout(9000);
  expect(await dead(page), "after a spin and its win").toEqual([]);
});

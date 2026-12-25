// The GPU fills no pixel for nothing (src/core/fill.ts, src/ui/pixi/clear.ts, fx/textures.ts `reach`): on the home by day
// and by night, in the wheel game, the profile and the room, no picture of a tenth of the screen or more is drawn at alpha
// 0 (Pixi 8 draws it all the same: a full-screen vignette waiting at alpha 0 was a whole screen of blending every frame),
// and the round halos fill only the box of their light (they used to fill three times what shows).
import { test, expect, type Page } from "@playwright/test";
import { go, homeAtRest, installTelegram, mockServer, openGame, settle, stateBody, texts } from "./tg";

interface Item { path: string; screens: number; alpha: number; tex?: string; box?: number | null }
interface Fill { screens: number; hidden: number; items: Item[] }
const fill = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { fill(n: number): Fill } }).__probe.fill(40));
const hook = (page: Page, name: string, ...a: unknown[]) => page.evaluate(([n, x]) => (window as unknown as { __probe: { hook(n: string, ...a: unknown[]): unknown } }).__probe.hook(n as string, ...(x as unknown[])), [name, a] as const);

/** A tenth of the screen: smaller pictures at alpha 0 (a badge between its tweens) cost little and are not hunted. */
const BIG = 0.1;

async function check(page: Page, scene: string): Promise<void> {
  const f = await fill(page);
  const hidden = f.items.filter((i) => i.alpha < 0.004 && i.screens >= BIG).map((i) => `${i.path} (${i.screens} screens)`);
  expect(hidden, `${scene}: pictures drawn at alpha 0`).toEqual([]);
  // a picture read back: the box round what shows covers (nearly) all of what is drawn
  const loose = f.items.filter((i) => i.screens >= BIG && typeof i.box === "number" && i.box < 0.5).map((i) => `${i.path} ${i.tex} (box ${i.box})`);
  expect(loose, `${scene}: big pictures mostly empty`).toEqual([]);
}

test("no pixel filled for nothing: home by day and by night, the wheel game, the profile, the room", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page, stateBody({ keys: 2 }));
  await openGame(page);
  // with the night slide built and hidden: a big picture of it left drawn is what the look by day is for
  await homeAtRest(page);
  await check(page, "home");
  // the door is built about 1.6 s after the home stands (H.timing.nightAfter): asked for before that, the slide stays where it is
  await expect.poll(async () => ((await hook(page, "homeSlide")) as { locked: boolean } | undefined)?.locked, { timeout: 20_000 }).toBe(false);
  await hook(page, "homeSlideTo", 1);
  await expect.poll(async () => ((await hook(page, "homeSlide")) as { slide: number; p: number } | undefined)?.p, { timeout: 20_000 }).toBe(1);
  await settle(page);
  await check(page, "night");
  await hook(page, "homeSlideTo", 0);
  await expect.poll(async () => ((await hook(page, "homeSlide")) as { slide: number; p: number } | undefined)?.p, { timeout: 20_000 }).toBe(0);
  await settle(page);
  // the wheel itself (the middle of a 390 × 844 screen) enters the game, as tg.ts spinOnce
  await page.mouse.click(195, 376);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "КОСТИ"), { timeout: 15_000 }).toBe(false);
  await settle(page);
  await check(page, "wheel");
  await go(page, "profile");
  await settle(page);
  await check(page, "profile");
  await go(page, "room");
  await settle(page);
  await check(page, "room");
});

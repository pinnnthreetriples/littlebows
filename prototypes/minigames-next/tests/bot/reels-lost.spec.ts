// The reels' own pictures do not come: the page starts over once, then he stays on a home that hears him, and the next try goes in.
import { expect, test } from "@playwright/test";
import { enterAgain, reels, server } from "./reelsPage";
import { home, openGame, settle, tapLabel, toasts } from "./tg";

test("the pictures of the way in fail twice: the home stays and is heard, with no step back; then they come", async ({ page }) => {
  test.setTimeout(240_000);
  let blocked = true;
  await server(page, { tries: 6, stars: 40, keys: 5 });
  await page.route(/assets\/reels\/(?!show-)[^/]*\.webp$/, (r) => (blocked ? r.abort() : r.continue()));
  await openGame(page);
  await home(page);
  await page.evaluate(() => ((window as unknown as { __old: boolean }).__old = true));
  await tapLabel(page, "reels_sq");
  await expect.poll(() => page.evaluate(() => (window as unknown as { __old?: boolean }).__old).catch(() => true), { timeout: 60_000, message: "the page starts over" }).toBeUndefined();
  await home(page);
  await settle(page);
  await tapLabel(page, "reels_sq");
  await expect.poll(async () => (await toasts(page)).length, { timeout: 60_000, message: "he is told" }).toBeGreaterThan(0);
  expect(await reels(page)).toBeUndefined();
  expect(await page.evaluate(() => (window as unknown as { __probe: { depth(): number } }).__probe.depth()), "nothing to step back from").toBe(1);
  blocked = false;
  await settle(page);
  await enterAgain(page);
  expect((await reels(page))!.busy).toBe(false);
});

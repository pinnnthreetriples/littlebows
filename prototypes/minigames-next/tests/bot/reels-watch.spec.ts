// «Барабаны» against the server (reels-live.spec.ts): «Тапай, заводи» comes by itself in every third spin, but not in one after which the gears may
// jump out by the server's word: then it comes in the next one.
import { expect, test } from "@playwright/test";
import { reelsGears, reelsList, reelsSpin } from "./reels";
import { enter, server, until } from "./reelsPage";
import { errors, json, settle, tapLabel } from "./tg";

test("«Барабаны»: the watch leaves its spin to the gears and comes in the next one", async ({ page }) => {
  test.setTimeout(300_000);
  const has = { tries: 8, stars: 100, keys: 1 }, wrong = errors(page), next = [2, 1, 4, 3];
  let spins = 0;
  await server(page, has);
  // he spun once elsewhere: after the third spin here the fourth one is behind him
  await page.route("**/api/reels", (r) => json(r, reelsList({ gears_next: 3 })));
  await page.route("**/api/reels/spin", (r) => {
    has.tries--;
    return json(r, reelsSpin({ gears: reelsGears({ offered: spins === 2, next: next[spins++] }) }, { play_id: 500 + spins, tries: has.tries }));
  });
  await enter(page);
  await settle(page);
  await page.evaluate(() => {
    interface Node { label?: string; visible: boolean; children?: Node[] }
    const w = window as unknown as { __probe: { stage(): Node }; __watch: boolean };
    const find = (n: Node): Node | null => (n.label === "windWatch" ? n : (n.children ?? []).reduce<Node | null>((got, c) => got ?? find(c), null));
    const watch = find(w.__probe.stage())!, look = (): void => {
      w.__watch ||= watch.visible;
      requestAnimationFrame(look);
    };
    w.__watch = false;
    look();
  });
  const came: boolean[] = [];
  for (let n = 1; n <= 4; n++) {
    await page.evaluate(() => void ((window as unknown as { __watch: boolean }).__watch = false));
    await tapLabel(page, "gem", 60_000);
    await expect.poll(() => spins, { timeout: 60_000 }).toBe(n);
    await until(page, (r) => !r.busy, `the reels rest after the spin ${n}`);
    came.push(await page.evaluate(() => (window as unknown as { __watch: boolean }).__watch));
  }
  expect(came).toEqual([false, false, false, true]);
  expect(wrong).toEqual([]);
});

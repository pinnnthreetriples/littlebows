// «Барабаны» against the server (reels-live.spec.ts): «Тапай, заводи» comes by itself in every third spin, but not in one after which the gears may
// jump out by the server's word: then it comes in the next one.
import { expect, type Page, test } from "@playwright/test";
import { reelsGears, reelsList, reelsSpin } from "./reels";
import { enter, server, until } from "./reelsPage";
import { errors, json, settle, tapLabel } from "./tg";

async function observeWatch(page: Page): Promise<() => Promise<boolean>> {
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
  return () => page.evaluate(() => {
    const w = window as unknown as { __watch: boolean }, came = w.__watch;
    w.__watch = false;
    return came;
  });
}

for (const mode of ["demo", "real"] as const) {
  const title = mode === "demo" ? "no watch in demo, even on taps or the third spin" : "taps cannot summon the watch, it comes by itself on the third spin";
  test(`«Барабаны»: ${title}`, async ({ page }) => {
    const has = { tries: mode === "demo" ? 0 : 5, stars: 100, keys: 1 }, wrong = errors(page);
    await server(page, has);
    if (mode === "real") await page.route("**/api/reels/spin", (r) => {
      has.tries--;
      return json(r, reelsSpin({}, { play_id: 510 - has.tries, tries: has.tries }));
    });
    await enter(page);
    await settle(page);
    const appeared = await observeWatch(page);
    const came: boolean[] = [];
    for (let n = 1; n <= 3; n++) {
      await tapLabel(page, "gem");
      await until(page, (r) => r.spinMode === mode, `${mode} spin ${n} starts`);
      if (n === 1) await tapLabel(page, "gem");
      if (n === 2) await page.mouse.click(195, 400);
      await until(page, (r) => !r.busy, `${mode} spin ${n} ends`);
      came.push(await appeared());
    }
    expect(came).toEqual([false, false, mode === "real"]);
    expect(wrong).toEqual([]);
  });
}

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
  const appeared = await observeWatch(page);
  const came: boolean[] = [];
  for (let n = 1; n <= 4; n++) {
    await tapLabel(page, "gem", 60_000);
    await expect.poll(() => spins, { timeout: 60_000 }).toBe(n);
    await until(page, (r) => !r.busy, `the reels rest after the spin ${n}`);
    came.push(await appeared());
  }
  expect(came).toEqual([false, false, false, true]);
  expect(wrong).toEqual([]);
});

// «Барабаны» to a visitor of the website: he is told to play in Telegram before anything of the game is fetched, as at the wheel and the door.
import { expect, test } from "@playwright/test";
import { reels, server } from "./reelsPage";
import { demo } from "./demo";
import { errors, HASH, home, json, settle, stateBody, tapLabel, watch } from "./tg";

test("«Барабаны» on the site: the window «open in Telegram», no list asked, no spin", async ({ page }) => {
  test.setTimeout(300_000);
  const wrong = errors(page), w = watch(page);
  await server(page, { tries: 2, stars: 100, keys: 1 });
  await page.route("**/api/state", (r) => json(r, { ...stateBody({ reels: true, free: false, tries: 2 }), telegram_only: { url: "https://t.me/x?start=play", support_url: "https://t.me/y" } }));
  await page.goto(`${await demo()}${HASH}`);
  await home(page);
  await settle(page);
  await tapLabel(page, "reels_sq");
  await expect.poll(() => page.evaluate(() => {
    interface Node { label?: string; children?: Node[] }
    const has = (n: Node): boolean => n.label === "tgOnly" || (n.children ?? []).some(has);
    return has((window as unknown as { __probe: { stage(): Node } }).__probe.stage());
  }), { timeout: 60_000, message: "he is told" }).toBe(true);
  expect(await reels(page), "the scene is not opened").toBeFalsy();
  expect(w.count("/api/reels") + w.count("/api/reels/spin"), "nothing is asked of the reels").toBe(0);
  expect(wrong).toEqual([]);
});

// «Барабаны»: the owner changes the table of prizes while the player is before the reels, and «КАК ИГРАТЬ» says the new one.
import { expect, test } from "@playwright/test";
import { reelsList } from "./reels";
import { enter, server } from "./reelsPage";
import { json, settle, tapLabel, tapText, texts } from "./tg";

test("«ПРИЗЫ» are as the owner has them now, not as when the player came", async ({ page }) => {
  await server(page, { tries: 6, stars: 100, keys: 1 });
  await enter(page);
  await settle(page);
  await page.route("**/api/reels", (r) => json(r, reelsList({ prizes: [{ kind: "stars", amount: 77, symbol: "s1", length: 3, rows: 1, free: 0.3, bought: 0.3 }] })));
  await tapLabel(page, "help");
  await tapText(page, /^Дальше$/);
  await expect.poll(async () => (await texts(page)).some((t) => /77/.test(t.text)), { timeout: 30_000, message: "the new prize is in the list" }).toBe(true);
});

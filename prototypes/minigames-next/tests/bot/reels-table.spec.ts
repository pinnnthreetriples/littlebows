// A non-empty prize table must not add a second page to the rules.
import { expect, test } from "@playwright/test";
import { reelsList } from "./reels";
import { playReels, server } from "./reelsPage";
import { home, json, openGame, tapLabel, texts } from "./tg";

test("«Играть» dismisses the rules in one tap even with a prize table", async ({ page }) => {
  await server(page, { tries: 6, stars: 100, keys: 1 });
  await page.addInitScript(() => localStorage.setItem("lbReelsIntro.done", "1"));
  await page.route("**/api/reels", (r) => json(r, reelsList({ prizes: [{ kind: "stars", amount: 77, symbol: "s1", length: 3, rows: 1, free: 0.3, bought: 0.3 }] })));
  await openGame(page);
  await home(page);
  await tapLabel(page, "reels_sq");
  await expect.poll(async () => (await texts(page)).map((t) => t.text), { timeout: 60_000 }).toContain("КАК ИГРАТЬ");
  expect((await texts(page)).map((t) => t.text)).not.toContain("Дальше");
  await playReels(page);
  expect((await texts(page)).filter((t) => /^(КАК ИГРАТЬ|ПРИЗЫ)$|77 ★/.test(t.text))).toEqual([]);
});

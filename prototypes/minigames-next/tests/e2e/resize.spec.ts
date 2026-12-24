// The window changes size while the home is still coming in (Telegram's sheet opens, the desktop pane is shown): the
// discount plate and the game cards end where the new window puts them, not where the first one did (owner
// 2026-12-18: the plate and both cards stood over the wheel). Real time: the resize has to land inside the entrance.
import { expect, test, type Page } from "@playwright/test";
import { settle, texts } from "./helpers";
import { homeLook } from "../../src/design/parts/home";

const SMALL = { width: 599, height: 500 }, BIG = { width: 599, height: 889 };
const WORDS = ["СКИДКА", "БАРАБАНЫ", "САПЁР"];
const BOB = 2 * homeLook.games.bob;

async function places(page: Page): Promise<Record<string, number>> {
  const t = await texts(page);
  // capitals only: the ticker's «скидка 50%» is not the plate
  return Object.fromEntries(WORDS.map((w) => [w, Math.round(t.find((x) => x.text.startsWith(w))?.y ?? -1)]));
}

async function ready(page: Page, query: string): Promise<void> {
  await page.goto(`index.html?demo&${query}`);
  await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60_000 });
}

test("a resize during the entrance leaves the home as a fresh load draws it", async ({ page }) => {
  await page.setViewportSize(BIG);
  await ready(page, "q=low&disc=50");
  // the home's parts come in once the loading screen is off the page
  await page.waitForFunction(() => !document.getElementById("lb-boot"), null, { timeout: 15_000 });
  await settle(page);
  const fresh = await places(page);
  expect(Object.values(fresh).every((y) => y > 0), JSON.stringify(fresh)).toBe(true);

  await page.setViewportSize(SMALL);
  await ready(page, "q=low&disc=50");
  // the entrance starts when the loading screen has gone; then the plate and the first card are already rising, the second not yet
  await page.waitForFunction(() => performance.getEntriesByName("lb-entrance").length > 0, null, { timeout: 15_000 });
  await page.waitForTimeout(300);
  await page.setViewportSize(BIG);
  await settle(page);
  const now = await places(page);
  // the cards bob a few px; left behind they stood hundreds of px higher
  for (const w of WORDS) expect(Math.abs(now[w] - fresh[w]), `${w}: ${JSON.stringify({ now, fresh })}`).toBeLessThanOrEqual(BOB);
});

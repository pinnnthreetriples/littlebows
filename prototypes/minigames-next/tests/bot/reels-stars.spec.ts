// The stars on the console of «Барабаны» while no stars are sold (`topup: null`): a tap opens the withdrawal, as on the home and in «Сапёр».
import { expect, test } from "@playwright/test";
import { enter, server } from "./reelsPage";
import { errors, settle, texts } from "./tg";

test("«Барабаны»: the stars open the withdrawal, not a shop the server has closed", async ({ page }) => {
  test.setTimeout(300_000);
  const wrong = errors(page);
  await server(page, { tries: 2, stars: 100, keys: 1 });
  await enter(page);
  await settle(page);
  // the touch zone of the plate is an empty container: it has no bounds of its own to be found by (`tapLabel`)
  // (the words are kept from the very look that found the window: on a slow machine a second tap closes the one the first has opened)
  let said = "";
  await expect(async () => {
    await page.mouse.click(70, 768);
    const seen = await texts(page);
    expect(seen.length, "a window is open").toBeGreaterThan(3);
    said = seen.map((t) => t.text).join(" | ");
  }).toPass({ timeout: 40_000, intervals: [3000] });
  expect(said).not.toContain("ПОПОЛНИТЬ");
  expect(said).toContain("ВЫВОД");
  expect(wrong).toEqual([]);
});

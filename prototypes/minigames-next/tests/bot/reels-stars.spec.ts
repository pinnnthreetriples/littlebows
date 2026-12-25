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
  let said = "";
  await expect(async () => {
    await page.mouse.click(70, 768);
    // the same tap beside an open window closes it: the window has its time to come before another
    await expect.poll(async () => (said = (await texts(page)).map((t) => t.text).join(" | ")), { timeout: 10_000 }).toMatch(/ВЫВОД|ПОПОЛНИТЬ/);
  }).toPass({ timeout: 40_000 });
  expect(said).not.toContain("ПОПОЛНИТЬ");
  expect(wrong).toEqual([]);
});

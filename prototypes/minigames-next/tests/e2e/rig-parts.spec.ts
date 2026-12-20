// The win window shows a prize bigger than the wheel does and bakes that prize's parts at its size ahead of the show
// (games/wheel/rigs.ts fineSteps), by a list of the parts each rig draws. A part the list forgot would be drawn from the
// wheel's smaller one: soft among sharp ones. Every rig's whole show is played and the parts it took are held to its list.
import { test, expect } from "./fast";
import { open, probe } from "./helpers";

test("every part a prize draws is in its rig's list", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "lang=ru");
  expect(await probe<string[]>(page, "hook", "unlistedRigParts")).toEqual([]);
  expect(errors).toEqual([]);
});

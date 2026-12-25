// «СВОЯ СУММА» in «ПОПОЛНИТЬ» (owner 2026-12-19): the number typed with the keyboard is the amount the bot is asked for;
// it stays in the bounds; left empty, the pack picked before is paid. No real payment: the invoice link is a fake one.
import { test, expect, type Page } from "@playwright/test";
import { BILL, INVOICE_URL, TOPUP, home, installTelegram, json, mockServer, openGame, settle, stateBody, tapText, texts, watch } from "./tg";

const PAY = /^ОПЛАТИТЬ$/;

async function openTopup(page: Page): Promise<ReturnType<typeof watch>> {
  const w = watch(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ topup: TOPUP }));
  await page.route("**/api/wallet/topup", (r) => json(r, { url: INVOICE_URL, id: BILL }));
  await openGame(page);
  await home(page);
  await page.evaluate(() => (window as unknown as { __probe: { go(id: string): Promise<void> } }).__probe.go("profile"));
  await tapText(page, /^ПОПОЛНИТЬ$/);
  return w;
}
const shown = async (page: Page, re: RegExp) => (await texts(page)).some((t) => !t.off && re.test(t.text.replace(/\s+/g, " ")));
const typed = async (page: Page, keys: string) => {
  await tapText(page, /^СВОЯ СУММА$/);
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe("INPUT");
  await page.keyboard.type(keys);
  await page.keyboard.press("Enter");
};
const asked = async (page: Page, w: ReturnType<typeof watch>) => {
  await tapText(page, PAY);
  await expect.poll(() => w.count("/api/wallet/topup"), { timeout: 10_000 }).toBe(1);
  return w.of("/api/wallet/topup")[0].body?.stars;
};

test("the typed number is the amount asked for, the bounds are said under it", async ({ page }) => {
  const w = await openTopup(page);
  await typed(page, "120");
  await expect.poll(() => shown(page, /^от 10 до 10 000$/)).toBe(true);
  await expect.poll(() => shown(page, /^120$/)).toBe(true);
  // the violet pill's word is gone under the green one (a pill swapped mid-fade once left it showing)
  await expect.poll(() => shown(page, /^СВОЯ СУММА$/)).toBe(false);
  expect(await asked(page, w)).toBe(120);
});

test("a number over the top stops at it, one under the bottom comes up to it", async ({ page }) => {
  const w = await openTopup(page);
  await typed(page, "99999");
  await expect.poll(() => shown(page, /^10 000$/)).toBe(true);
  await tapText(page, /^10 000$/);
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("5");
  await page.keyboard.press("Enter");
  expect(await asked(page, w)).toBe(10);
});

test("left empty, the pack picked before is paid", async ({ page }) => {
  const w = await openTopup(page);
  await tapText(page, /^250$/);
  await typed(page, "");
  expect(await asked(page, w)).toBe(250);
});

test("a keyboard that makes the whole window shorter: the sheet stands right over it, its button and its title in sight", async ({ page }) => {
  await openTopup(page);
  await tapText(page, /^СВОЯ СУММА$/);
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe("INPUT");
  const at = async (re: RegExp) => (await texts(page)).filter((t) => re.test(t.text.replace(/\s+/g, " "))).sort((a, b) => b.order - a.order)[0].seen;
  const usual = (await at(PAY)).y;
  await page.setViewportSize({ width: 390, height: 544 });
  await expect.poll(async () => { const b = await at(PAY); return b.y + b.h; }, { message: "the button is over the keyboard" }).toBeLessThanOrEqual(544);
  await settle(page);
  expect((await at(/^ПОПОЛНИТЬ$/)).y, "the title is on the screen").toBeGreaterThanOrEqual(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press("Enter");
  await expect.poll(async () => Math.abs((await at(PAY)).y - usual), { message: "back in its place" }).toBeLessThanOrEqual(2);
});

// Pictures for the owner's review of the chests' screen, the pay window and the tutorial's room step (not an assertion run:
// it saves PNGs into PAY_SHOTS (a folder) and checks only that every step could be reached). PAY_SHOTS=<folder> npx playwright test pay-shots
import { test, expect, type Page } from "./fast";
import { open, settle, texts } from "./helpers";

const OUT = process.env.PAY_SHOTS;
const SIZES: [number, number][] = [[390, 844], [320, 480], [390, 423]];
const norm = (s: string) => s.replace(/\s+/g, " ").trim().toUpperCase();
const snap = (page: Page, name: string) => (OUT ? page.screenshot({ path: `${OUT}/${name}.png` }) : Promise.resolve());
async function tapWord(page: Page, word: string): Promise<void> {
  await expect.poll(async () => (await texts(page)).some((t) => norm(t.text) === word && !t.off), { timeout: 20_000, message: word }).toBe(true);
  const b = (await texts(page)).find((t) => norm(t.text) === word && !t.off)!;
  await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
}
async function toTrio(page: Page, query = ""): Promise<void> {
  await open(page, `q=high&lang=ru&trio=1${query}`);
  await page.waitForFunction(() => !!(window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook("trio"), null, { timeout: 30_000 });
  await expect.poll(async () => (await texts(page)).some((t) => !t.off && /^\d+$/.test(t.text.trim())), { timeout: 20_000 }).toBe(true);
  await page.waitForTimeout(2500);
  await settle(page);
}

for (const [w, h] of SIZES) {
  test.describe(`${w}x${h}`, () => {
    test.use({ viewport: { width: w, height: h } });
    for (const [name, word] of [["choose", ""], ["one", ""], ["sell", "ПРОДАТЬ"], ["all", "ОТКРЫТЬ ВСЕ"]] as const)
      test(`chests: ${name}`, async ({ page }) => {
        test.skip(!OUT);
        await toTrio(page, "&keys=0&bal=500");
        if (name === "choose") return snap(page, `trio-${w}x${h}-1-choose`);
        if (word) await tapWord(page, word);
        else {
          const hk = await page.evaluate(() => (window as unknown as { __probe: { hook(n: string): { chests: { x: number; y: number }[] } } }).__probe.hook("trio"));
          await page.mouse.click(hk.chests[1].x, hk.chests[1].y);
        }
        await page.waitForTimeout(4800);
        await snap(page, `trio-${w}x${h}-2-${name}`);
      });
    test("the shop of tries, how to pay, and the shop at the chests with too few tries", async ({ page }) => {
      test.skip(!OUT);
      await open(page, "q=high&lang=ru&bal=40");
      await page.mouse.click(w - 23, 37);
      await expect.poll(async () => (await texts(page)).some((t) => norm(t.text) === "ПОПЫТКИ" && !t.off), { timeout: 20_000 }).toBe(true);
      await page.waitForTimeout(1500);
      await settle(page);
      await snap(page, `pay-${w}x${h}-shop`);
      await tapWord(page, "× 1");
      await page.waitForTimeout(600);
      await settle(page);
      await snap(page, `pay-${w}x${h}-window`);
      await toTrio(page, "&tr=1");
      await tapWord(page, "ОТКРЫТЬ ВСЕ");
      await page.waitForTimeout(1800);
      await settle(page);
      await snap(page, `pay-${w}x${h}-chests-shop`);
    });
  });
}

test.describe("tutorial", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("room step", async ({ page }) => {
    test.skip(!OUT);
    await open(page, "lang=ru&intro=1&keys=0");
    // the welcome's list is read by the arrow in its button's place, point by point
    const a = await page.evaluate(() => {
      const p = (window as unknown as { __probe: { stage(): { getChildByLabel(l: string, deep: boolean): { getGlobalPosition(): { x: number; y: number } } } } }).__probe.stage().getChildByLabel("introArrow", true).getGlobalPosition();
      return { x: p.x, y: p.y };
    });
    for (let i = 0; i < 3; i++) await page.mouse.click(a.x, a.y);
    for (const re of ["ПОЕХАЛИ", "ДАЛЬШЕ"]) await tapWord(page, re);
    await expect.poll(async () => (await texts(page)).some((t) => norm(t.text).startsWith("СЕКРЕТНАЯ"))).toBe(true);
    await page.waitForTimeout(1200);
    await settle(page);
    await snap(page, "intro-room");
  });
});
